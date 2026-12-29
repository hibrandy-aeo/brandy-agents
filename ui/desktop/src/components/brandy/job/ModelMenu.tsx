import { useCallback, useEffect, useState } from 'react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import type { LocalModelSettings } from '../../../brandy/api';
import type { RecentModel } from '../../../utils/settings';
import { LOCAL_PROVIDER } from '../modelNames';
import { AppEvents } from '../../../constants/events';
import { CHATGPT, manageUsage } from '../models/chatgpt';
import { CLAUDE_CODE, manageClaudeUsage } from '../models/claude';
import { CLOUD, nextDate, openPage, usedLine, useCloud } from '../models/cloud';
import { labelOf } from '../models/labels';
import { onThisComputer, useModelGroups } from '../models/modelList';
import { ModelSheet, type ModelStep } from '../models/ModelSheet';
import { billLine, planOf, useServices } from '../models/services';
import { shortList, type Suggestion } from '../models/shortList';
import { useChangeModel, type Chosen } from '../models/useChangeModel';
import { levelName, useThinkingLevel } from '../models/useThinkingLevel';
import { madeBy, ToolLogo } from '../ToolLogo';
import { Icon } from '../ui';

/** What the chat asks of its model menu, by event. */
export interface ModelWish {
  sessionId: string;
  /** The service to connect, instead of a choice of models. */
  connect?: string;
  /** The model on this computer to go on with. */
  use?: string;
}

const isSame = (one: Chosen, other: Chosen | null) =>
  one.model === other?.model && one.provider === other.provider;

/** Models on this computer either think or don't. There is nothing in between. */
function LocalThinking({ id }: { id: string }) {
  const { models } = window.electron.brandy;
  const [settings, setSettings] = useState<LocalModelSettings | null>(null);
  useEffect(() => {
    void models.settings(id).then(setSettings);
  }, [id, models]);

  const set = (think: boolean) => {
    const next = { ...settings!, think };
    setSettings(next);
    void models.saveSettings(id, next);
  };
  return (
    <Dropdown.CheckboxItem
      className="b-menu-switch"
      checked={settings?.think ?? false}
      disabled={!settings}
      onCheckedChange={set}
      onSelect={(event) => event.preventDefault()}
    >
      <span>
        Thinks before it answers
        <small>Better on hard work, but slower</small>
      </span>
      <span className="b-switch" aria-hidden="true">
        <i />
      </span>
    </Dropdown.CheckboxItem>
  );
}

function Levels({
  sessionId,
  canThink,
  alsoNew,
}: {
  sessionId: string | null;
  canThink: boolean;
  alsoNew: boolean;
}) {
  const { thinking, set } = useThinkingLevel(sessionId, canThink, alsoNew);
  if (!thinking) return null;
  return (
    <Dropdown.Sub>
      <Dropdown.SubTrigger>
        Thinking
        <small>{levelName(thinking)}</small>
        <Icon name="right" className="b-s" />
      </Dropdown.SubTrigger>
      <Dropdown.Portal>
        <Dropdown.SubContent className="b-pop b-menu b-levels" sideOffset={8} collisionPadding={12}>
          <p>
            More thinking gives better answers to hard questions, but takes longer and uses more.
          </p>
          <Dropdown.RadioGroup value={thinking.level} onValueChange={(level) => void set(level)}>
            {thinking.levels.map(({ id, name }) => (
              <Dropdown.RadioItem key={id} value={id}>
                {levelName({ levels: [{ id, name }], level: id })}
                {id === 'medium' && <small>Recommended</small>}
                {id === 'max' && <small>Uses the most</small>}
                <Dropdown.ItemIndicator>
                  <Icon name="check" className="b-s" />
                </Dropdown.ItemIndicator>
              </Dropdown.RadioItem>
            ))}
          </Dropdown.RadioGroup>
        </Dropdown.SubContent>
      </Dropdown.Portal>
    </Dropdown.Sub>
  );
}

function CloudUse({ onConnect }: { onConnect: () => void }) {
  const now = useCloud();
  if (!now) return null;
  const { step, plan, plansPage, accountPage } = now;
  if (step !== 'in') {
    return (
      <Dropdown.Item onSelect={onConnect}>
        <span>
          Not connected
          <small>Connect Brandy Cloud</small>
        </span>
        <Icon name="right" className="b-s" />
      </Dropdown.Item>
    );
  }
  return (
    <Dropdown.Item onSelect={() => openPage(plan ? accountPage : plansPage)}>
      <span>
        {plan ? usedLine(plan) : 'Brandy Cloud needs a plan'}
        <small>{plan ? nextDate(plan) : 'See the plans'}</small>
      </span>
      <Icon name="out" className="b-s" />
    </Dropdown.Item>
  );
}

/** Who pays for the work, in one line. */
function Bill({ provider, onConnect }: { provider: string; onConnect: () => void }) {
  const service = useServices()?.find(({ name }) => name === provider);
  const plan = planOf(provider);
  if (provider === CLOUD) return <CloudUse onConnect={onConnect} />;
  if (provider === CHATGPT || (provider === CLAUDE_CODE && plan)) {
    return (
      <Dropdown.Item onSelect={provider === CHATGPT ? manageUsage : manageClaudeUsage}>
        <span>
          Using {plan ?? 'ChatGPT'} plan
          <small>Manage usage</small>
        </span>
        <Icon name="out" className="b-s" />
      </Dropdown.Item>
    );
  }
  const line =
    provider === LOCAL_PROVIDER
      ? 'Runs on this computer, free'
      : plan
        ? `Included in your ${plan} plan`
        : service && billLine(service);
  return line ? <p>{line}</p> : null;
}

function Choices({
  sessionId,
  alsoNew,
  current,
  onPick,
  onMore,
  onConnect,
}: {
  sessionId: string | null;
  alsoNew: boolean;
  current: Chosen | null;
  onPick: (pick: Suggestion) => void;
  onMore: () => void;
  onConnect: () => void;
}) {
  const groups = useModelGroups();
  const [recent, setRecent] = useState<RecentModel[]>([]);
  useEffect(() => {
    void window.electron.getSetting('recentModels').then((saved) => setRecent(saved ?? []));
  }, []);
  const picks = shortList(groups, current, recent);
  const mine = picks.find((pick) => isSame(pick, current));

  return (
    <Dropdown.Content
      className="b-pop b-menu b-models"
      side="top"
      align="end"
      sideOffset={8}
      collisionPadding={12}
      onKeyDown={(event) => {
        const pick = /^[1-9]$/.test(event.key) && picks[Number(event.key) - 1];
        if (!pick) return;
        event.preventDefault();
        onPick(pick);
      }}
    >
      {picks.map((pick, index) => (
        <Dropdown.Item
          key={`${pick.provider}/${pick.model}`}
          aria-current={isSame(pick, current) || undefined}
          onSelect={() => onPick(pick)}
        >
          <span>
            {pick.label}
            {pick.service && <small>{pick.service}</small>}
          </span>
          {isSame(pick, current) ? <Icon name="check" /> : <kbd>{index + 1}</kbd>}
        </Dropdown.Item>
      ))}
      {picks.length > 0 && <Dropdown.Separator />}
      {current?.provider === LOCAL_PROVIDER ? (
        <LocalThinking id={current.model} />
      ) : (
        <Levels sessionId={sessionId} canThink={!!mine?.reasoning} alsoNew={alsoNew} />
      )}
      <Dropdown.Item onSelect={onMore}>
        More models
        <Icon name="right" className="b-s" />
      </Dropdown.Item>
      {current && (
        <>
          <Dropdown.Separator />
          <Bill provider={current.provider} onConnect={onConnect} />
        </>
      )}
    </Dropdown.Content>
  );
}

/** Which model answers in this chat and how hard it thinks, at the message box. */
export function ModelMenu({
  sessionId,
  alsoNew = false,
  current,
  busy,
  onChanged,
}: {
  sessionId: string | null;
  /** The main chat also sets what new threads start with. */
  alsoNew?: boolean;
  current: Chosen | null;
  /** While it answers, the model stays. */
  busy: boolean;
  onChanged: (chosen: Chosen) => void;
}) {
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState<ModelStep | null>(null);
  const services = useServices();
  const change = useChangeModel(sessionId, alsoNew);
  const { thinking } = useThinkingLevel(sessionId, false, alsoNew);
  const label = current && labelOf(current.provider, current.model);
  const level =
    thinking && !['off', 'default'].includes(thinking.level) ? levelName(thinking) : null;

  const connect = useCallback(
    (name: string) => {
      const service = services?.find((one) => one.name === name);
      setSheet(service ? { at: 'service', service } : { at: 'services' });
    },
    [services]
  );

  const pick = useCallback(
    async (choice: Suggestion) => {
      setOpen(false);
      if (isSame(choice, current)) return;
      if (await change(choice, choice.service ?? choice.provider, current)) {
        onChanged({ model: choice.model, provider: choice.provider });
      }
    },
    [change, current, onChanged]
  );

  useEffect(() => {
    const onAsked = (event: Event) => {
      const { detail } = event as CustomEvent<ModelWish>;
      if (detail.sessionId !== sessionId) return;
      if (detail.connect) connect(detail.connect);
      else if (detail.use) void pick(onThisComputer(detail.use));
      else setSheet({ at: 'choose' });
    };
    window.addEventListener(AppEvents.CHOOSE_MODEL, onAsked);
    return () => window.removeEventListener(AppEvents.CHOOSE_MODEL, onAsked);
  }, [sessionId, connect, pick]);

  return (
    <>
      <Dropdown.Root open={open} onOpenChange={setOpen}>
        <Dropdown.Trigger asChild>
          <button
            type="button"
            className="b-chip b-model"
            disabled={busy}
            title={busy ? 'You can change the model when the answer is done' : undefined}
            aria-label={label ? `Model: ${label}${level ? `, ${level} thinking` : ''}` : undefined}
          >
            {current && label && (
              <ToolLogo name={label} picture={madeBy(current.model, current.provider)} />
            )}
            <span>{label ?? 'Choose a model'}</span>
            {level && <small>{level}</small>}
            <Icon name="down" className="b-s" />
          </button>
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Choices
            sessionId={sessionId}
            alsoNew={alsoNew}
            current={current}
            onPick={(choice) => void pick(choice)}
            // The menu gives focus back to its button first, which a sheet has to come after.
            onMore={() => setTimeout(() => setSheet({ at: 'choose' }))}
            onConnect={() => setTimeout(() => connect(current!.provider))}
          />
        </Dropdown.Portal>
      </Dropdown.Root>
      {sheet && (
        <ModelSheet
          sessionId={sessionId}
          alsoNew={alsoNew}
          current={current}
          start={sheet}
          onChanged={onChanged}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
}
