// Looks over a web page that a model wrote, so that nobody needs another program for it. Runs once
// at the width of a computer and once at that of a phone.
(() => {
  const MOST = 4;
  const shown = (el) => {
    const { width, height } = el.getBoundingClientRect();
    return width > 0 && height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  const words = (el) => (el.innerText || el.getAttribute('aria-label') || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const named = (el) => {
    const said = words(el);
    return said ? `"${said}"` : `<${el.tagName.toLowerCase()}${el.id ? ` id="${el.id}"` : el.classList[0] ? ` class="${el.classList[0]}"` : ''}>`;
  };
  const list = (els) => {
    const names = [...new Set(els.map(named))];
    return names.slice(0, MOST).join(', ') + (names.length > MOST ? ` and ${names.length - MOST} more` : '');
  };
  const all = (selector) => [...document.querySelectorAll(selector)];

  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  /** Any way to write a color, as [r, g, b, a]. */
  const colorOf = (css) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = css;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = ([r, g, b, a], [x, y, z]) => [r * a + x * (1 - a), g * a + y * (1 - a), b * a + z * (1 - a), 1];
  const light = (color) => {
    const [r, g, b] = color.slice(0, 3).map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
  /** What is behind a text, or null where a picture or a gradient makes that a guess. */
  const behind = (el) => {
    const layers = [];
    for (let at = el; at; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.backgroundImage !== 'none' || (at !== document.body && ['absolute', 'fixed'].includes(style.position))) return null;
      const color = colorOf(style.backgroundColor);
      if (color[3] > 0) layers.push(color);
      if (color[3] === 1) break;
    }
    return layers.reduceRight((below, layer) => over(layer, below), [255, 255, 255, 1]);
  };
  const faint = () =>
    all('body *').filter((el) => {
      if (el.closest('svg,script,style,[aria-hidden="true"]') || !shown(el)) return false;
      if (![...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim())) return false;
      const back = behind(el);
      if (!back) return false;
      const { color, fontSize, fontWeight } = getComputedStyle(el);
      const size = parseFloat(fontSize);
      const large = size >= 24 || (size >= 18.6 && Number(fontWeight) >= 700);
      return contrast(over(colorOf(color), back), back) < (large ? 3 : 4.5) - 0.05;
    });

  const hidden = () =>
    all('body *').filter((el) => {
      const style = getComputedStyle(el);
      return (style.opacity === '0' || style.visibility === 'hidden') && el.textContent.trim().length > 20 && !el.closest('[aria-hidden="true"],nav,dialog,[hidden]');
    });

  const wide = () => {
    const most = document.documentElement.clientWidth;
    if (document.documentElement.scrollWidth <= most + 1) return [];
    const out = all('body *').filter((el) => shown(el) && el.getBoundingClientRect().right > most + 1);
    return out.filter((el) => !out.some((other) => other !== el && el.contains(other))).slice(0, 20);
  };

  const FIELDS = 'input:not([type=hidden],[type=submit],[type=button],[type=image],[type=reset]),select,textarea';
  window.pageCheck = {
    computer() {
      const found = [];
      const say = (els, text) => els.length && found.push(`${text}: ${list(els)}`);
      if (!document.title.trim()) found.push('The page has no title');
      if (!document.querySelector('meta[name=viewport]')) found.push('The meta tag "viewport" is missing, so phones show the page tiny');
      if (!document.querySelector('meta[name=description]')) found.push('The meta description is missing');
      const heads = all('h1').length;
      if (heads !== 1) found.push(`The page has ${heads} h1 headings instead of one`);
      const scripts = !!document.querySelector('script');
      say(all('a').filter((a) => {
        const to = (a.getAttribute('href') ?? '').trim();
        if (!to || to === '#' || /^javascript:/i.test(to)) return !scripts || !a.id;
        return to.startsWith('#') && to !== '#top' && !document.getElementById(decodeURIComponent(to.slice(1)));
      }), 'Links that lead nowhere');
      if (!scripts) {
        say(all('form').filter((form) => !form.getAttribute('action')), 'Forms that send nothing, because they have no action');
        say(all('button').filter((button) => !button.closest('form') && !button.hasAttribute('popovertarget') && !button.hasAttribute('commandfor')), 'Buttons that do nothing');
      }
      say(all('form').filter((form) => !form.querySelector('button:not([type=button],[type=reset]),input[type=submit],input[type=image]')), 'Forms without a send button');
      say(all(FIELDS).filter((field) => !field.labels?.length && !field.getAttribute('aria-label') && !field.getAttribute('aria-labelledby')), 'Fields without a label');
      if (!scripts) say(all('form').filter((form) => [...form.querySelectorAll(FIELDS)].some((field) => !field.name)), 'Forms with fields that have no name, so their value is not sent');
      say(all('img').filter((img) => !img.hasAttribute('alt')), 'Pictures without alt text');
      say(faint(), 'Text that is hard to read on its background');
      say(hidden(), 'Text that stays invisible until a script runs');
      return found;
    },
    phone() {
      const by = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      return by > 1 ? [`On a phone the page is ${by} px too wide. It sticks out at ${list(wide()) || 'the body'}`] : [];
    },
  };
})();
