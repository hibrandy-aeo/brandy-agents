import { live } from '../live';

export type PanelTab =
  | 'threads'
  | 'context'
  | 'scheduled'
  | 'reminders'
  | 'browser'
  | `view:${string}`
  | `term:${string}`;

interface PanelState {
  open: boolean;
  /** Shown in a narrow window, where the chat and the panel take turns. Not remembered. */
  peek: boolean;
  /** It fills the whole room, and the main chat waits behind it. */
  wide: boolean;
  width: number;
  tab: PanelTab;
}

const KEY = 'brandy_panel';
const FIRST: PanelState = { open: true, peek: false, wide: false, width: 440, tab: 'threads' };
export const PANEL_MIN = 340;
/** What stays for the main chat beside it. */
export const CHAT_MIN = 380;

function read(): PanelState {
  try {
    return { ...FIRST, ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), peek: false };
  } catch {
    return FIRST;
  }
}

const panel = live<PanelState>(read(), () => () => {});

export const usePanel = panel.useValue;

export function setPanel(change: Partial<PanelState>): void {
  const next = { ...panel.get(), ...change };
  panel.set(next);
  localStorage.setItem(KEY, JSON.stringify(next));
}

export const showPanel = () => setPanel({ open: true, peek: true });
export const showTab = (tab: PanelTab) => setPanel({ open: true, peek: true, tab });

/** Set by the workspace, which knows how much room there is. */
let narrow = false;
export const setNarrow = (now: boolean) => {
  narrow = now;
};

export const hidePanel = () =>
  setPanel(narrow ? { peek: false } : { open: false, peek: false, wide: false });
