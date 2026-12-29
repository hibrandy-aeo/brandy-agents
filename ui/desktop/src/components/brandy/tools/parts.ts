import { CHROME } from './chrome';
import { WEB_SEARCH } from './webSearch';

export const SEARCH = 'search';
export const DESKTOP = 'desktopcontrol';

/** What the app brings along that people may want to turn off, by the engine's key. */
export const PARTS: { key: string; name: string; words: string }[] = [
  {
    key: SEARCH,
    name: WEB_SEARCH,
    words:
      'ChatGPT and Claude plans use their own search. Other models use You.com, free and without an account. Your search words go there, and its terms count.',
  },
  {
    key: CHROME,
    name: 'Chrome',
    words: 'Agents work in your Chrome in their own tabs, on the sites where you are signed in.',
  },
  {
    key: DESKTOP,
    name: 'Desktop control',
    words:
      'Agents see your screen and click and type in your apps. Needs a model that can see images.',
  },
  {
    key: 'computercontroller',
    name: 'Office files and web pages',
    words:
      'Changes Word and Excel files that are there already, and saves web pages. Reading files works without it.',
  },
  {
    key: 'summon',
    name: 'Teamwork',
    words: 'Inside a thread, an agent hands parts of its job to the others.',
  },
  { key: 'autovisualiser', name: 'Charts', words: 'Turns numbers into charts inside a chat.' },
  { key: 'apps', name: 'Small apps', words: 'Builds calculators, trackers and dashboards.' },
];
