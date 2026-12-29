import type { Brand } from './api';

/** Prompts are templates, so braces in the user's text must not read as template code. */
export const plain = (text: string) => text.replace(/\{(?=[{%#])/g, '{ ');

export const moreFiles = (folders: string[] = []) =>
  folders.length > 0
    ? `Read these folders when they help. Save new files in the working folder.\n\n${folders
        .map((folder) => `- ${folder}`)
        .join('\n')}`
    : '';

/** What agents read about a brand. Empty when the user filled in nothing but a name. */
export function brandText(
  brand: Brand,
  scope = 'All work in this folder is for this brand. Do not ask for what is written here.',
  /** The brand's own folder, for work that happens somewhere else. */
  home?: string
): string {
  const parts: [string, string][] = [
    ['Name', brand.name],
    ['Website', brand.website],
    ['What it does', brand.about],
    ['Who it is for', brand.audience],
    ['How it sounds', brand.voice],
    ['Facts to rely on', brand.facts],
    ['More of its files', moreFiles([...(home ? [home] : []), ...(brand.folders ?? [])])],
  ];
  const filled = parts.filter(([, value]) => value?.trim());
  if (filled.length <= 1 && !brand.website) return '';
  return `# The brand\n\n${scope}\n\n${filled
    .map(([label, value]) => `## ${label}\n\n${value.trim()}`)
    .join('\n\n')}`;
}
