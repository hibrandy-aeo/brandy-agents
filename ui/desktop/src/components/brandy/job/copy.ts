/* global ClipboardItem */

export function cleanHtml(element: HTMLElement): string {
  const copy = element.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('button').forEach((button) => button.remove());
  return copy.innerHTML;
}

/** Copies with headings, lists and tables, so it pastes well into a document or an email. */
export async function copyRich(text: string, element?: HTMLElement | null): Promise<void> {
  if (element) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([cleanHtml(element)], { type: 'text/html' }),
        }),
      ]);
      return;
    } catch {
      // Some systems only take plain text.
    }
  }
  await navigator.clipboard.writeText(text);
}
