import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { acpChatSessionController } from '../../../acp/chatSessionController';
import { acpChatSessionStore } from '../../../acp/chatSessionStore';
import { resolveAcpElicitationRequest } from '../../../acp/elicitationRequests';
import { formatAcpError } from '../../../acp/errors';
import { giveRole } from '../../../acp/notes';
import { resolveAcpPermissionRequest } from '../../../acp/permissionRequests';
import { acpReadDefaults } from '../../../acp/providers';
import type { OutsideWork } from '../../../brandy/api';
import { brandText } from '../../../brandy/brandText';
import { projectText } from '../../../brandy/projects';
import { nameChatAfterMessage } from '../../../sessions';
import { getAnyToolConfirmationData } from '../../../types/message';
import { useConfig } from '../../ConfigContext';
import { agentLook, listAgents } from '../agents';
import { answerAsk, useAsks } from '../asks';
import { labelOf } from '../models/labels';
import { useModelGroups, type ModelGroup, type Pick } from '../models/modelList';
import { useChangeModel } from '../models/useChangeModel';
import { ACCESS_LEVELS, isAccessLevel, setSessionAccess } from '../permissions';
import { createThread, keepOpen } from '../space/chat';
import { sendMail } from '../threads/mail';
import { loadSessions } from '../threads/sessions';
import { isAnyBusy, isWorking } from '../threads/status';
import {
  brandsReady,
  currentBrand,
  NO_BRAND,
  readProjects,
  readThreadNotes,
} from '../workflows/store';
import { placeOf, type WorkPlace } from './place';
import { asksOf, lookAgain, setAsks, unwatch, unwatchAll, watch } from './watch';

const MOST_CHATS = 40;

const readBrands = async () => {
  const store = await brandsReady();
  return {
    brands: store.brands,
    current: currentBrand(store),
    projects: await readProjects(),
  };
};

const HERE = `The user talks to you from a terminal or a code editor, in the folder that you work in. Its files are theirs: read what the job needs, and change only what they ask for. Keep answers short and in simple Markdown.`;

async function tellRole(chat: string, { brand, project, knowsIt }: WorkPlace): Promise<void> {
  const look = brand && (await window.electron.brandy.look.get(brand.id).catch(() => undefined));
  const scope = 'This work is for it. Do not ask for what is written here.';
  const facts = knowsIt
    ? ''
    : project
      ? projectText(project, brand, scope, look)
      : brand && brandText(brand, scope, brand.dir, look);
  await giveRole(chat, [HERE, facts].filter(Boolean).join('\n\n'));
}

type Answer = 'yes' | 'always' | 'no';

async function answerOk(chat: string, ask: string, answer: Answer): Promise<void> {
  const [kind, id] = [ask.slice(0, ask.indexOf(':')), ask.slice(ask.indexOf(':') + 1)];
  if (kind === 'guard') {
    const found = asksOf(chat).find((one) => one.id === id);
    if (found) await answerAsk(found, answer !== 'no');
    return;
  }
  const messages = acpChatSessionStore.getSnapshot(chat)?.messages ?? [];
  const step = messages.map(getAnyToolConfirmationData).findLast((data) => data?.id === id);
  const word = { yes: 'allow_once', always: 'always_allow', no: 'deny_once' } as const;
  resolveAcpPermissionRequest(chat, id, step?.generation, word[answer]);
}

/** The models are only looked up when a terminal asks, because the services take a while. */
function ModelsReader({ onRead }: { onRead: (groups: ModelGroup[]) => void }) {
  const groups = useModelGroups();
  const ready = groups.length > 0 && groups.every(({ loading }) => !loading);
  const tell = useEffectEvent(() => onRead(groups));
  useEffect(() => {
    if (ready) return tell();
    const timer = window.setTimeout(tell, 15_000);
    return () => window.clearTimeout(timer);
  }, [ready]);
  return null;
}

/** Does what people ask for in a terminal or in VS Code. Their chats are chats of this app. */
export function OutsideHost() {
  const { extensionsList } = useConfig();
  const asks = useAsks();
  const [reading, setReading] = useState(false);
  const readers = useRef<((groups: ModelGroup[]) => void)[]>([]);
  const [change, setChange] = useState<{
    chat: string;
    pick: Pick;
    service: string;
    done: (worked: boolean) => void;
  } | null>(null);

  useEffect(() => setAsks(asks), [asks]);

  const models = () =>
    new Promise<ModelGroup[]>((resolve) => {
      readers.current.push(resolve);
      setReading(true);
    });

  const open = async (client: number, chat: string) => {
    await acpChatSessionController.loadSession(chat);
    keepOpen(chat);
    watch(client, chat);
  };

  const actions: Record<string, (args: Record<string, never>, client: number) => unknown> = {
    busy: () => isAnyBusy(),

    /** What a terminal shows before the first message. */
    hello: async ({ dir, brand }: { dir: string; brand?: string }) => {
      const store = await readBrands();
      const { providerId, modelId } = await acpReadDefaults();
      const place = placeOf(dir ?? '', brand ?? '', store);
      return {
        brand: place.brand?.name ?? '',
        project: place.project?.name ?? '',
        brands: store.brands.map(({ name }) => name),
        model: providerId && modelId ? labelOf(providerId, modelId) : '',
        agents: (await listAgents()).map((agent) => ({
          name: agent.name,
          about: agentLook(agent).short,
        })),
        access: ACCESS_LEVELS,
      };
    },

    chats: async () => {
      const [sessions, notes, { brands, projects }] = await Promise.all([
        loadSessions(),
        readThreadNotes(),
        readBrands(),
      ]);
      return sessions
        .filter(({ id }) => !notes[id]?.assistant)
        .map((session) => {
          const note = notes[session.id];
          return {
            id: session.id,
            name: session.name,
            dir: session.workingDir,
            at: session.lastMessageAt ?? session.updatedAt,
            agent: note?.agent ?? '',
            brand: [...projects, ...brands].find(({ id }) => id === note?.brand)?.name ?? '',
            working: isWorking(session.id),
          };
        })
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
        .slice(0, MOST_CHATS);
    },

    open: async ({ chat }: { chat: string }, client: number) => open(client, chat),

    start: async (
      args: { dir: string; text: string; brand?: string; agent?: string },
      client: number
    ) => {
      const { dir, text } = args;
      const agents = await listAgents();
      const wanted = args.agent?.toLowerCase();
      const agent = agents.find(({ name }) => name.toLowerCase() === wanted) ?? null;
      if (wanted && !agent) {
        const names = agents.map(({ name }) => name).join(', ');
        throw new Error(`There is no agent "${args.agent}". You have: ${names}.`);
      }
      const place = placeOf(dir, args.brand ?? '', await readBrands());
      const chat = await createThread({
        brand: place.project?.id ?? place.brand?.id ?? NO_BRAND,
        workingDir: dir,
        agent,
        extensions: extensionsList,
      });
      const session = acpChatSessionStore.getSnapshot(chat)?.session;
      if (session) await nameChatAfterMessage(session, text);
      await tellRole(chat, place);
      sendMail(chat, { msg: text, images: [] });
      watch(client, chat);
      return { chat };
    },

    say: ({ chat, text }: { chat: string; text: string }) => {
      sendMail(chat, { msg: text, images: [] });
      lookAgain(chat);
    },
    stop: ({ chat }: { chat: string }) => acpChatSessionController.stop(chat),
    unwatch: ({ chat }: { chat: string }, client: number) => unwatch(client, chat),

    answer: async ({ chat, ask, answer }: { chat: string; ask: string; answer: Answer }) => {
      if (!['yes', 'always', 'no'].includes(answer)) throw new Error('This is not an answer.');
      await answerOk(chat, ask, answer);
    },
    reply: ({ chat, ask, reply }: { chat: string; ask: string; reply: never }) => {
      if (!resolveAcpElicitationRequest(chat, ask.replace(/^question:/, ''), reply ?? null)) {
        throw new Error('This question is over. Ask the agent to try again.');
      }
    },

    models: async () =>
      (await models())
        .filter((group) => group.models.length > 0)
        .map(({ name, models: picks }) => ({
          name,
          models: picks.map(({ provider, model, label, about }) => ({
            provider,
            model,
            label,
            about,
          })),
        })),
    model: async (args: { chat: string; provider: string; model: string }) => {
      for (const { name, models: picks } of await models()) {
        const pick = picks.find(
          ({ provider, model }) => provider === args.provider && model === args.model
        );
        if (!pick) continue;
        const worked = await new Promise<boolean>((done) =>
          setChange({ chat: args.chat, pick, service: name, done })
        );
        setChange(null);
        if (!worked) throw new Error('The model did not change.');
        return;
      }
      throw new Error('This model is not there any more.');
    },
    access: async ({ chat, level }: { chat: string; level: string }) => {
      if (!isAccessLevel(level)) throw new Error('There is no such level.');
      await setSessionAccess(chat, level);
    },
  } as never;

  const work = useEffectEvent(async ({ id, client, action, args }: OutsideWork) => {
    const { answer } = window.electron.brandy.outside;
    try {
      const run = Object.hasOwn(actions, action) ? actions[action] : null;
      if (!run) throw new Error('This app is older than the terminal part. Update it.');
      await answer(id, { result: await run(args as never, client) });
    } catch (error) {
      await answer(id, { error: formatAcpError(error) || 'That did not work.' });
    }
  });

  useEffect(() => {
    const { onWork, onLeft, ready } = window.electron.brandy.outside;
    const stops = [onWork((one) => void work(one)), onLeft(unwatchAll)];
    void ready();
    return () => stops.forEach((stop) => stop());
  }, []);

  return (
    <>
      {reading && (
        <ModelsReader
          onRead={(groups) => {
            setReading(false);
            readers.current.splice(0).forEach((give) => give(groups));
          }}
        />
      )}
      {change && <ModelChanger key={change.chat} {...change} />}
    </>
  );
}

function ModelChanger({
  chat,
  pick,
  service,
  done,
}: {
  chat: string;
  pick: Pick;
  service: string;
  done: (worked: boolean) => void;
}) {
  const changeModel = useChangeModel(chat);
  const change = useEffectEvent(() => {
    changeModel(pick, service, null).then(done, () => done(false));
  });
  useEffect(() => change(), []);
  return null;
}
