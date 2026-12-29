/* global location, ShadowRoot */
/**
 * Runs inside a page, apart from the page's own code. It fills in a saved login, and only when the
 * page is still on the site that the login was saved for.
 */
import type { LoginFill } from '../api';

interface Secret {
  site: string;
  name: string;
  password: string;
}

function inPage({ site, name, password }: Secret): LoginFill {
  if (location.origin !== site) return 'moved';
  const found: HTMLInputElement[] = [];
  const collect = (root: Document | ShadowRoot) => {
    for (const el of root.querySelectorAll('*')) {
      if (el instanceof HTMLInputElement) found.push(el);
      if (el.shadowRoot) collect(el.shadowRoot);
    }
  };
  collect(document);
  const usable = found.filter(
    (el) => !el.disabled && !el.readOnly && el.checkVisibility({ visibilityProperty: true })
  );
  const says = (el: HTMLInputElement) =>
    [el.autocomplete, el.name, el.id, el.placeholder, el.labels?.[0]?.textContent]
      .join(' ')
      .toLowerCase();
  const set = (el: HTMLInputElement, value: string) => {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };

  const passwords = usable.filter((el) => el.type === 'password');
  const current = passwords.filter((el) => el.autocomplete === 'current-password');
  const fitting = current.length > 0 ? current : passwords;
  // Two boxes are for choosing a new password.
  if (fitting.length > 1) return 'unclear';
  const [box] = fitting;
  const texts = usable.filter((el) => ['text', 'email', 'tel'].includes(el.type));

  if (box) {
    if (box.autocomplete === 'new-password') return 'unclear';
    const before = texts.filter(
      (el) =>
        el.form === box.form && el.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING
    );
    const user = before.find((el) => /username|email/.test(el.autocomplete)) ?? before.at(-1);
    if (user && name) set(user, name);
    set(box, password);
    const mine = globalThis as { brandyFilled?: HTMLInputElement[] };
    mine.brandyFilled = [...(mine.brandyFilled ?? []), box];
    return 'password';
  }

  const isSignIn = /log.?in|sign.?in|account|auth/i.test(location.pathname + document.title);
  const user =
    texts.find((el) => el.autocomplete.includes('username')) ??
    texts.find((el) => /user.?name|login|identifier/.test(says(el))) ??
    (isSignIn ? texts.find((el) => el.type === 'email' || /e-?mail/.test(says(el))) : undefined);
  if (!user || !name) return 'none';
  set(user, name);
  return 'name';
}

/** Presses the button of the form that was just filled in. False when Enter has to do it. */
function submit(): boolean {
  let at = document.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  const form = at instanceof HTMLInputElement ? at.form : null;
  const button = form?.querySelector<HTMLElement>(
    'button[type="submit"]:not([disabled]), input[type="submit"]:not([disabled]), button:not([type]):not([disabled])'
  );
  if (!button?.checkVisibility()) return false;
  button.click();
  return true;
}

/** Whether a password that was filled in can be read on the page now. */
function showsIt(): boolean {
  const { brandyFilled = [] } = globalThis as { brandyFilled?: HTMLInputElement[] };
  return brandyFilled.some((el) => el.isConnected && el.type !== 'password' && el.value !== '');
}

export const fillInCode = (secret: Secret) => `(${inPage})(${JSON.stringify(secret)})`;
export const submitCode = `(${submit})()`;
export const showsItCode = `(${showsIt})()`;
