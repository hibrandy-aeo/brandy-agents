import { acpReadDefaults } from '../../../acp/providers';
import type { Brand, Project } from '../../../brandy/api';
import { getInitialWorkingDir } from '../../../utils/workingDir';
import { listAgents } from '../agents';
import { createMainChat } from '../space/chat';
import { sendMail } from '../threads/mail';
import { fromThread } from '../threads/role';
import { loadSessions } from '../threads/sessions';
import {
  brandsReady,
  changeAssistant,
  newId,
  NO_BRAND,
  readAssistant,
  readProjects,
  readSpace,
} from '../workflows/store';
import { providerOf, staysHere } from './buddy';
import { BUDDY } from './role';
import type { HandOff } from './types';

const KEPT = 20;

async function placeWith(id: string): Promise<Brand | Project | undefined> {
  const [{ brands }, projects] = await Promise.all([brandsReady(), readProjects()]);
  return [...brands, ...projects].find((place) => place.id === id);
}

/** Whether the main chat of this place answers on this computer. */
async function leadStaysHere(place: string): Promise<boolean> {
  const lead = (await readSpace()).chats[place];
  if (!lead) return staysHere((await acpReadDefaults()).providerId);
  const now = providerOf(lead);
  if (now) return staysHere(now);
  return staysHere((await loadSessions()).find(({ id }) => id === lead)?.providerId);
}

const messageOf = ({ text, files }: Pick<HandOff, 'text' | 'files'>) =>
  [text, files.length > 0 && `Files:\n${files.map((file) => `- ${file}`).join('\n')}`]
    .filter(Boolean)
    .join('\n\n');

const patch = (id: string, change: Partial<HandOff>) =>
  changeAssistant((all) => ({
    ...all,
    handOffs: all.handOffs.map((one) => (one.id === id ? { ...one, ...change } : one)),
  }));

export async function sendHandOff(id: string): Promise<void> {
  const wanted = (await readAssistant()).handOffs.find((one) => one.id === id);
  if (!wanted) return;
  const msg = fromThread(BUDDY, messageOf(wanted));
  let lead = (await readSpace()).chats[wanted.place];
  if (lead) sendMail(lead, { msg, images: [] });
  else {
    const place = await placeWith(wanted.place);
    lead = await createMainChat({
      brand: wanted.place,
      project: place && 'brand' in place ? place.name : undefined,
      workingDir: place?.dir ?? getInitialWorkingDir(),
      agents: await listAgents(),
      message: { msg, images: [] },
    });
  }
  await patch(id, { state: 'sent', lead });
}

export const dropHandOff = (id: string) =>
  changeAssistant((all) => ({ ...all, handOffs: all.handOffs.filter((one) => one.id !== id) }));

/** Gives true when it went out, and false when the user has to say yes first. */
export async function handOff(
  chat: string,
  wanted: Pick<HandOff, 'text' | 'files' | 'place'>
): Promise<boolean> {
  const one: HandOff = { ...wanted, id: newId('hand'), state: 'ask', at: Date.now() };
  await changeAssistant((all) => ({ ...all, handOffs: [...all.handOffs, one].slice(-KEPT) }));
  const leaves = staysHere(providerOf(chat)) && !(await leadStaysHere(wanted.place || NO_BRAND));
  if (leaves) return false;
  await sendHandOff(one.id);
  return true;
}

/** The main chat has answered what Buddy passed on. */
export async function onLeadFinished(lead: string): Promise<void> {
  const { handOffs } = await readAssistant();
  const open = handOffs.filter((one) => one.lead === lead && one.state === 'sent');
  for (const { id } of open) await patch(id, { state: 'answered' });
}
