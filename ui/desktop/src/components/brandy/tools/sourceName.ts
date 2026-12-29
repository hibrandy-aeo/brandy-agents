import type { ExtensionConfig } from '../../../types/extensions';
import { nameToKey } from '../../settings/extensions/utils';
import { TOOLS } from './catalog';

let connected = new Map<string, string>();

export function learnNames(extensions: ExtensionConfig[]): void {
  connected = new Map(extensions.map(({ name }) => [nameToKey(name), name]));
}

const OURS: Record<string, string> = { chrome: 'Browser' };

const spaced = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/^./, (first) => first.toUpperCase());

/** The engine calls a tool "teatill". This gives back the "Tea till" that the user knows. */
export const sourceName = (source: string): string =>
  OURS[source] ??
  connected.get(nameToKey(source)) ??
  TOOLS.find((tool) => nameToKey(tool.name) === nameToKey(source))?.name ??
  spaced(source);
