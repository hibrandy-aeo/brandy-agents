import type { PlanKind, PlanProblem, PlanStates } from '../../../brandy/api';
import type { ProviderDetails } from '../../../types/providers';
import { live } from '../live';

/** The engine knows other programs by these names. Ours take their place, see brandy/plan-agent. */
export const GEMINI_PLAN = 'pi-acp';
export const GROK_PLAN = 'codex-acp';

interface PlanWords {
  kind: PlanKind;
  /** The plan, as in "your Gemini plan". */
  name: string;
  maker: string;
  program: string;
  size: string;
  /** What the maker does with the work, as its own terms say. */
  privacy: string;
  usage: string;
}

export const PLAN_PROGRAMS: Record<string, PlanWords> = {
  [GEMINI_PLAN]: {
    kind: 'gemini',
    name: 'Gemini',
    maker: 'Google',
    program: 'Antigravity',
    size: 'about 320 MB',
    privacy:
      'Google may use what you do through Antigravity to improve its products. You can turn that off in the settings of your Google account there.',
    usage: 'https://antigravity.google/',
  },
  [GROK_PLAN]: {
    kind: 'grok',
    name: 'Grok',
    maker: 'xAI',
    program: 'Grok Build',
    size: 'about 60 MB',
    privacy: 'xAI’s own terms and privacy settings apply to this account.',
    usage: 'https://grok.com/',
  },
};

const states = live<PlanStates | null>(null, (set) => {
  void window.electron.brandy.plans.states().then(set);
  return window.electron.brandy.plans.onChange(set);
});

export const usePlans = states.useValue;

export const asPlan = (service: ProviderDetails, now: PlanStates): ProviderDetails => ({
  ...service,
  is_configured: service.is_configured && now[PLAN_PROGRAMS[service.name].kind].step === 'in',
});

export const planProblem = (problem: PlanProblem, { program, maker }: PlanWords): string =>
  ({
    'not-here': `${maker} has no ${program} for this kind of computer yet.`,
    'not-downloaded': `${program} could not be downloaded. Check the internet connection and the free space on your main drive, then try again.`,
    'wrong-program': `What came from ${maker} is not the program this app was made for, so it was deleted. Update Brandy Agents, then try again.`,
    'not-signed-in': 'The sign-in wasn’t finished. Try again when you’re ready.',
    'too-late': 'The sign-in page was open for too long. Try again.',
  })[problem];
