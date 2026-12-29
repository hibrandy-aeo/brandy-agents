// Runs inside a page, in a world of its own that the page cannot see. It turns the page into
// text with numbered controls, and finds a control again by its number.
(() => {
  if (globalThis.__brandy) return;

  const MAX_TEXT = 120_000;
  const MAX_VALUE = 2000;
  const elements = new Map();
  const numbers = new WeakMap();
  let count = 0;
  let frames = [];
  let changedAt = Date.now();

  new MutationObserver(() => (changedAt = Date.now())).observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });

  const clean = (text) => (text ?? '').replace(/[\s\u200b\ufeff]+/g, ' ').trim();
  const cut = (text, max) => (text.length > max ? `${text.slice(0, max)}…` : text);
  const lower = (...parts) => parts.filter(Boolean).join(' ').toLowerCase();
  const up = (node) => node.assignedSlot ?? node.parentElement ?? node.getRootNode()?.host ?? null;
  const closest = (el, selector) => {
    for (let at = el; at; at = up(at)) if (at.matches?.(selector)) return at;
    return null;
  };

  /** The names go on from the page before, so that an old name never means something new. */
  const countFrom = (n) => void (count = Math.max(count, n));
  const highest = () => count;

  function numberOf(el) {
    let n = numbers.get(el);
    if (!n) {
      n = ++count;
      numbers.set(el, n);
      elements.set(n, new WeakRef(el));
    }
    return n;
  }
  function find(n) {
    const el = elements.get(n)?.deref();
    if (!el?.isConnected) throw new Error('GONE');
    return el;
  }

  // What a person can see. Text that is hidden from people is left out: it is often a copy for
  // screen readers, and now and then a trick to give an agent orders.
  function seen(el, style = getComputedStyle(el)) {
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
    if (Number(style.opacity) === 0) return false;
    if (style.display === 'contents') return true;
    const box = el.getBoundingClientRect();
    const clipped = style.overflow !== 'visible' || style.clipPath !== 'none' || style.clip !== 'auto';
    if (clipped && (box.width <= 1 || box.height <= 1)) return false;
    return !(style.position === 'absolute' && (box.right + scrollX < 0 || box.bottom + scrollY < 0));
  }
  const shown = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });

  const EDITABLE = '[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]';
  const NO_TEXT = new Set(['button', 'submit', 'reset', 'image', 'checkbox', 'radio', 'file', 'hidden', 'range', 'color']);
  const ROLES = new Set(
    'button link checkbox radio switch tab menuitem menuitemcheckbox menuitemradio option combobox textbox searchbox slider spinbutton treeitem'.split(' ')
  );

  const isBox = (el) =>
    el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && !NO_TEXT.has(el.type)) ||
    (el.isContentEditable && el.matches(EDITABLE));

  function roleOf(el) {
    const role = el.getAttribute('role')?.trim().split(/\s+/)[0];
    if (isBox(el)) return 'text box';
    if (role && ROLES.has(role)) return role;
    if (el instanceof HTMLAnchorElement) return el.href ? 'link' : '';
    if (el instanceof HTMLButtonElement || el.localName === 'summary') return 'button';
    if (el instanceof HTMLSelectElement) return 'choice';
    if (el instanceof HTMLInputElement) {
      if (el.type === 'hidden') return '';
      if (el.type === 'checkbox' || el.type === 'radio') return el.type;
      return el.type === 'file' ? 'file box' : el.type === 'range' || el.type === 'color' ? 'text box' : 'button';
    }
    return '';
  }

  const textOf = (el) => clean(el instanceof HTMLElement ? el.innerText : el.textContent);
  function byIds(el, attribute) {
    const ids = el.getAttribute(attribute)?.split(/\s+/) ?? [];
    return clean(ids.map((id) => el.getRootNode().getElementById?.(id)?.textContent ?? '').join(' '));
  }
  /** What a label says itself, without the choices and buttons in it. */
  function labelText(label) {
    const texts = document.createTreeWalker(label, NodeFilter.SHOW_TEXT, ({ parentElement: at }) =>
      at.closest('select,textarea,button,script,style') || !shown(at) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
    );
    let text = '';
    while (texts.nextNode()) text += `${texts.currentNode.data} `;
    return clean(text);
  }
  function nameOf(el) {
    const given = byIds(el, 'aria-labelledby') || clean(el.getAttribute('aria-label'));
    if (given) return given;
    if (el instanceof HTMLInputElement && ['submit', 'reset', 'button'].includes(el.type)) return clean(el.value) || el.type;
    const labels = clean([...(el.labels ?? [])].map(labelText).join(' '));
    const hints = [labels, el.getAttribute('placeholder'), el.getAttribute('aria-placeholder'), el.getAttribute('data-placeholder')];
    if (isBox(el) || el instanceof HTMLSelectElement || el instanceof HTMLInputElement) {
      const inner = el.querySelector?.('[data-placeholder]')?.getAttribute('data-placeholder');
      return clean([...hints, inner, el.title, byIds(el, 'aria-describedby'), el.getAttribute('name')].find((text) => clean(text)));
    }
    const picture = el.querySelector('img[alt]:not([alt=""]),[aria-label],svg title');
    return clean(
      textOf(el) ||
        el.title ||
        picture?.getAttribute('alt') ||
        picture?.getAttribute('aria-label') ||
        picture?.textContent ||
        el.getAttribute('data-tooltip') ||
        el.getAttribute('data-testid')
    );
  }

  // Passwords, card numbers and one-time codes. Their contents never leave the page.
  function isSecret(el) {
    if (!(el instanceof HTMLInputElement) || !isBox(el)) return false;
    if (el.type === 'password') return true;
    const auto = lower(el.autocomplete);
    if (/\bcc-|one-time-code|current-password|new-password/.test(auto)) return true;
    const words = lower(el.name, el.id, el.placeholder, el.getAttribute('aria-label'), (el.labels?.[0] ? labelText(el.labels[0]) : '').slice(0, 80));
    return /card.?num|cardnumber|credit.?card|\bcvv|\bcvc|security.?code|passw|\botp\b|one.?time|verification.?code|2fa|\biban\b|\bssn\b|social.?security/.test(words);
  }
  function isSearch(el) {
    if (el.type === 'search' || el.getAttribute('role') === 'searchbox' || closest(el, '[role=search],search')) return true;
    return /search|\bfind\b|filter|suche|buscar|recherch|cerca|pesquis|zoek/.test(lower(el.name, el.id, el.placeholder, el.getAttribute('aria-label'), el.getAttribute('data-placeholder')));
  }
  function valueOf(el) {
    if (isSecret(el)) return '';
    if (el instanceof HTMLSelectElement) return clean([...el.selectedOptions].map((option) => option.label).join(', '));
    return cut(el.isContentEditable ? el.innerText.replace(/\u200b|\ufeff/g, '').trim() : (el.value ?? ''), MAX_VALUE);
  }

  function stateOf(el, role) {
    const is = (name) => el.getAttribute(name) === 'true';
    const state = [];
    if (['checkbox', 'radio', 'switch', 'menuitemcheckbox', 'menuitemradio'].includes(role)) state.push(el.checked || is('aria-checked') ? 'on' : 'off');
    else if (is('aria-selected') || is('aria-pressed') || el.getAttribute('aria-current')?.match(/^(true|page|step)$/)) state.push('selected');
    if (el.hasAttribute('aria-expanded')) state.push(is('aria-expanded') ? 'open' : 'closed');
    if (el.disabled || is('aria-disabled')) state.push('not available');
    return state.length ? ` (${state.join(', ')})` : '';
  }

  function line(el, role, links) {
    const name = cut(nameOf(el), role === 'link' || role === 'button' ? 160 : 100);
    const head = `e${numberOf(el)} ${role}`;
    if (role === 'text box') {
      if (isSecret(el)) return `[${head}: ${name} (private: use sign_in, or the user fills this in)]`;
      const value = valueOf(el);
      return `[${head}: ${name || 'no name'}${value ? ` = "${value}"` : ''}${stateOf(el, role)}]`;
    }
    if (role === 'choice') {
      const options = [...el.options].map((option) => clean(option.label)).filter(Boolean);
      const more = options.length > 15 ? `, and ${options.length - 15} more` : '';
      return `[${head}: ${name} = "${valueOf(el)}"${stateOf(el, role)}; choices: ${options.slice(0, 15).join(', ')}${more}]`;
    }
    const address = links && role === 'link' && /^https?:/.test(el.href) ? ` ${el.href}` : '';
    return `[${head}: ${name || 'no name'}${stateOf(el, role)}${address}]`;
  }

  const CONTROL = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=switch],[role=menuitem],[role=tab],[role=option],[contenteditable=""],[contenteditable="true"]';
  const SKIP = new Set(['script', 'style', 'noscript', 'template', 'head', 'link', 'meta', 'svg', 'canvas', 'video', 'audio', 'object', 'embed']);
  const DIALOG = 'dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true]';

  function read({ links = false } = {}) {
    const out = [];
    let row = '';
    let size = 0;
    frames = [];
    const flush = () => {
      const text = row.replace(/ {2,}/g, ' ').trim();
      row = '';
      if (!text || text === '-') return;
      out.push(text);
      size += text.length + 1;
    };
    const dialogs = [...document.querySelectorAll(DIALOG)].filter((el) => shown(el) && !el.parentElement?.closest(DIALOG));

    const children = (node) => {
      for (const child of node.shadowRoot?.childNodes ?? node.childNodes) walk(child);
    };
    function walk(node, top = false) {
      if (size > MAX_TEXT) return;
      if (node.nodeType === Node.TEXT_NODE) {
        const text = node.data.replace(/[\s\u200b\ufeff]+/g, ' ');
        if (text.trim() || (row && !row.endsWith(' '))) row += text;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE || SKIP.has(node.localName)) return;
      const el = node;
      if (el.localName === 'slot') {
        const given = el.assignedNodes({ flatten: true });
        return given.length ? given.forEach((child) => walk(child)) : children(el);
      }
      if (!top && dialogs.includes(el)) return;
      const role = roleOf(el);
      const style = getComputedStyle(el);
      // Boxes to tick and to put files in are often invisible, with something nicer drawn on top.
      const covered = el instanceof HTMLInputElement && ['checkbox', 'radio', 'file'].includes(el.type);
      if (covered ? style.display === 'none' && el.type !== 'file' : !seen(el, style)) return;

      if (el.localName === 'iframe' || el.localName === 'frame') {
        const box = el.getBoundingClientRect();
        if (box.width < 60 || box.height < 30) return;
        flush();
        out.push(`\u0001${frames.push(el) - 1}\u0001`);
        return;
      }
      if (el.localName === 'br') return flush();
      // The box carries the words of its label as its name.
      if (el.localName === 'label' && el.control && roleOf(el.control)) {
        const { control } = el;
        const text = labelText(el);
        if (text && nameOf(control) === text && text.length <= 100 && (holds(el, control) || seen(control))) {
          for (const inner of el.querySelectorAll(`${CONTROL},iframe`)) walk(inner);
          return;
        }
      }
      if (el.localName === 'img') {
        const alt = clean(el.alt);
        if (alt && el.width >= 48) row += ` (picture: ${cut(alt, 120)}) `;
        return;
      }
      if (role) {
        const inside = role === 'text box' || role === 'choice' ? 0 : el.querySelectorAll(CONTROL).length;
        if (inside === 0) {
          row += ` ${line(el, role, links)} `;
          if (role === 'option' || role.startsWith('menuitem')) flush();
          return;
        }
        row += ` [e${numberOf(el)} ${role}${stateOf(el, role)}] `;
      } else if (style.cursor === 'pointer' && !el.querySelector(CONTROL) && el.localName !== 'label' && !closest(el, `${CONTROL},label`)) {
        const parent = up(el);
        const first = !parent || getComputedStyle(parent).cursor !== 'pointer';
        const name = first ? nameOf(el) : '';
        if (name && name.length <= 200) {
          row += ` ${line(el, 'button', links)} `;
          return;
        }
      }

      const block = !/^(inline|contents|ruby)/.test(style.display) && style.display !== 'table-cell' && style.float === 'none';
      const level = el.localName.match(/^h([1-6])$/)?.[1] ?? (el.getAttribute('role') === 'heading' ? (el.getAttribute('aria-level') ?? '2') : '');
      if (block) flush();
      if (level) row = `${'#'.repeat(Math.min(6, Number(level) || 2))} `;
      else if (el.localName === 'li' && !row) row = '- ';
      else if (style.display === 'table-cell' && row.trim()) row += ' | ';
      children(el);
      if (block) flush();
    }

    for (const dialog of dialogs) {
      out.push(`== Open window${nameOf(dialog).length < 80 && nameOf(dialog) ? `: ${nameOf(dialog)}` : ''} ==`);
      walk(dialog, true);
      flush();
      out.push('== Behind it ==');
    }
    if (document.body) walk(document.body);
    flush();
    return out.join('\n');
  }

  /** What the app needs to know about a control to decide if the user must say yes first. */
  function describe(el) {
    const role = roleOf(el) || 'button';
    const area = (() => {
      for (let at = el; at && !at.matches?.('body,main,[role=main]'); at = up(at)) {
        if (at.matches?.('form,[role=form],dialog,[role=dialog]') || draftsIn(at).length) return at;
      }
      return null;
    })();
    const form = closest(el, 'form');
    const boxes = [...document.querySelectorAll('input')].filter((box) => isSecret(box) && shown(box));
    const dialog = closest(el, DIALOG);
    const draft = cut(draftsIn(area ?? el).join('\n'), MAX_VALUE);
    // A cookie notice, and never something that carries a text of its own.
    const words = lower(textOf(dialog ?? el).slice(0, 600));
    const notice = closest(el, '[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i]');
    const consent = !draft && (!!notice || (/cookies/.test(words) && /polic|privacy|consent|partner|tracking|preferences|datenschutz|einwillig|richtlin|confidentialit|privacidad/.test(words)));
    return {
      name: cut(nameOf(el), 200),
      role,
      type: el.getAttribute('type')?.toLowerCase() ?? (el instanceof HTMLButtonElement && form ? 'submit' : ''),
      href: el instanceof HTMLAnchorElement ? el.href : '',
      on: !!el.checked || el.getAttribute('aria-checked') === 'true',
      multiline: el instanceof HTMLTextAreaElement || !!el.isContentEditable,
      secret: isSecret(el),
      search: isBox(el) ? isSearch(el) : !!closest(el, '[role=search],search'),
      form: form ? { method: form.method, search: /search|find/.test(lower(form.action, form.id, form.className, form.name)) } : null,
      login: boxes.some((box) => box.type === 'password' && (!form || form.contains(box))),
      card: boxes.some((box) => /cc-|card|cvv|cvc/.test(lower(box.autocomplete, box.name, box.id, box.placeholder))),
      consent,
      window: dialog ? cut(nameOf(dialog), 80) : '',
      draft,
      page: cut(clean(document.title), 120),
      url: location.href,
    };
  }
  function draftsIn(area) {
    if (!area.querySelectorAll) return [];
    const boxes = [area, ...area.querySelectorAll(`textarea,input,${EDITABLE}`)].filter((box) => isBox(box));
    return boxes
      .filter((box) => !isSecret(box) && !isSearch(box) && !(box.disabled || box.readOnly) && shown(box))
      .map(valueOf)
      .filter(Boolean);
  }

  const active = () => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  };
  const deepest = (x, y) => {
    let el = document.elementFromPoint(x, y);
    for (let inner; (inner = el?.shadowRoot?.elementFromPoint(x, y)) && inner !== el; ) el = inner;
    return el;
  };
  const holds = (outer, inner) => {
    for (let at = inner; at; at = up(at)) if (at === outer) return true;
    return false;
  };

  /** Brings a control into view and says where to press. */
  function point(n) {
    const el = find(n);
    let target = el;
    if (!shown(el) || el.getBoundingClientRect().width < 2) target = el.labels?.[0] ?? closest(el, 'label') ?? el;
    // Scrolling makes some pages load more and move, so only where it is needed.
    const place = freePlace(target, el);
    if (place.x !== undefined) return place;
    target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    return freePlace(target, el);
  }
  function freePlace(target, el) {
    const boxes = [...target.getClientRects()].filter((box) => box.width > 1 && box.height > 1);
    if (!boxes.length) return { hidden: true };
    const places = boxes.flatMap((box) => [0.5, 0.25, 0.75].map((share) => ({ x: box.left + box.width * share, y: box.top + box.height / 2 })));
    const inView = places.filter(({ x, y }) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    for (const place of inView) {
      const hit = deepest(place.x, place.y);
      if (belongs(hit, target) || belongs(hit, el)) return place;
    }
    const cover = inView[0] && deepest(inView[0].x, inView[0].y);
    return { covered: cover ? cut(nameOf(cover) || cover.localName, 80) : 'something else' };
  }

  /**
   * In a tab at the back, Chrome sometimes loses a click, and on a page that moves it can land on
   * something else. That one is stopped here, before the page notices.
   */
  let wanted = null;
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    addEventListener(
      type,
      (event) => {
        if (!wanted || !event.isTrusted) return;
        const hit = event.composedPath()[0];
        if (belongs(hit, wanted)) return void (wanted = null);
        event.stopImmediatePropagation();
        event.preventDefault();
      },
      { capture: true }
    );
  }
  const expectPress = (n) => void (wanted = find(n));
  /** Also true on a page that never waited for one: then the click led there. */
  const pressed = () => !wanted;
  const belongs = (hit, el) => hit && (holds(el, hit) || holds(hit, el) || closest(hit, 'label')?.control === el);
  /** The last way, for when no click comes through at all. */
  const pressDirectly = (n) => {
    wanted = null;
    find(n).click();
  };
  /** The address of a link that opens a new tab. */
  function newTabOf(n) {
    const link = closest(find(n), 'a[href][target]');
    if (!link || /^_(self|parent|top)$/i.test(link.target) || !/^https?:$/.test(link.protocol)) return '';
    return link.href.split('#')[0] === location.href.split('#')[0] ? '' : link.href;
  }

  function setNative(el, value) {
    const proto = el instanceof HTMLSelectElement ? HTMLSelectElement : el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  /** Lists, dates and sliders are set directly. Everything else is typed, key by key or as text. */
  function put(n, text) {
    const el = find(n);
    if (isSecret(el)) return { secret: true };
    if (el.disabled || el.readOnly) return { fixed: true };
    if (el instanceof HTMLSelectElement) {
      const want = clean(text).toLowerCase();
      const options = [...el.options].filter((option) => !option.disabled);
      const match =
        options.find((option) => clean(option.label).toLowerCase() === want || option.value.toLowerCase() === want) ??
        options.find((option) => clean(option.label).toLowerCase().includes(want));
      if (!match) return { choices: options.map((option) => clean(option.label)).slice(0, 60) };
      setNative(el, match.value);
      return { done: true };
    }
    if (el instanceof HTMLInputElement && ['date', 'time', 'datetime-local', 'month', 'week', 'range', 'color'].includes(el.type)) {
      setNative(el, text);
      return el.value ? { done: true } : { format: el.type };
    }
    return isBox(el) ? { type: true, rich: el.isContentEditable } : { notBox: true };
  }
  function selectAll(n) {
    const el = find(n);
    if (!holds(el, active())) el.focus();
    if (!holds(el, active())) return false;
    if (el.isContentEditable) getSelection().selectAllChildren(el);
    else el.select();
    return true;
  }

  function scroll(to) {
    const root = document.scrollingElement ?? document.documentElement;
    const scrolls = (el) => el.scrollHeight > el.clientHeight + 40;
    let el = root;
    if (!scrolls(root) || getComputedStyle(document.body).overflowY === 'hidden') {
      const inner = [...document.querySelectorAll('*')].filter(
        (item) => item.clientHeight > 200 && scrolls(item) && /auto|scroll/.test(getComputedStyle(item).overflowY)
      );
      el = inner.sort((a, b) => b.clientHeight * b.clientWidth - a.clientHeight * a.clientWidth)[0] ?? root;
    }
    const before = el.scrollTop;
    const step = (el === root ? innerHeight : el.clientHeight) * 0.85;
    const top = { down: before + step, up: before - step, top: 0, bottom: el.scrollHeight }[to];
    el.scrollTo({ top, behavior: 'instant' });
    return { moved: Math.abs(el.scrollTop - before) > 2 };
  }

  /** Gives a file to a page the way a person does with its "choose a file" window. */
  function attach(el, { name, type, data }) {
    const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    const list = new DataTransfer();
    if (el.multiple) for (const file of el.files) list.items.add(file);
    list.items.add(new File([bytes], name, { type }));
    el.files = list.files;
    el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  }

  globalThis.__brandy = {
    read,
    countFrom,
    highest,
    point,
    expectPress,
    pressed,
    pressDirectly,
    newTabOf,
    put,
    selectAll,
    scroll,
    describe: (n) => describe(find(n)),
    describeActive: () => {
      const el = active();
      return el && el !== document.body && el.localName !== 'iframe' ? describe(el) : null;
    },
    inFrame: () => active()?.localName === 'iframe',
    isFileBox: (n) => find(n) instanceof HTMLInputElement && find(n).type === 'file',
    attachTo: (n, file) => attach(find(n), file),
    attach,
    frameIndex: (el) => frames.indexOf(el),
    status: () => ({ url: location.href, title: clean(document.title), ready: document.readyState, still: Date.now() - changedAt }),
  };
})();
