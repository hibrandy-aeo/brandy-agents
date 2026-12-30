// Runs inside our own slides: makes the text fill each slide and puts the logo where it can be seen.
(() => {
  const SMALL = 0.62;
  const LARGE = document.body.classList.contains('wide') ? 1.55 : 1.28;

  function fits(slide) {
    const box = slide.querySelector('.in');
    const area = box.getBoundingClientRect();
    if (box.scrollWidth > box.clientWidth + 1) return false;
    for (const el of box.querySelectorAll('h1,h2,p,li,.big,.num,.q,.by,.pic,.pill,.vs>div,.bar span,.bar u')) {
      if (el.scrollWidth > el.clientWidth + 1) return false;
      const r = el.getBoundingClientRect();
      if (r.bottom > area.bottom + 1 || r.top < area.top - 1 || r.right > area.right + 1) return false;
    }
    return true;
  }

  /** A long number is only as large as the width allows. The words around it can still grow. */
  function fitNumber(slide) {
    const big = slide.querySelector('.big');
    if (!big) return;
    slide.style.setProperty('--k', 1);
    slide.style.setProperty('--b', 1);
    const words = document.createRange();
    words.selectNodeContents(big);
    slide.style.setProperty('--b', Math.min(LARGE, (0.99 * big.clientWidth) / words.getBoundingClientRect().width));
  }

  function fit(slide) {
    fitNumber(slide);
    let low = 0.3;
    let high = LARGE;
    for (let i = 0; i < 11; i++) {
      const k = (low + high) / 2;
      slide.style.setProperty('--k', k);
      if (fits(slide)) low = k;
      else high = k;
    }
    slide.style.setProperty('--k', low);
    return low;
  }

  const channel = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const light = (r, g, b) => 0.2126 * channel(r / 255) + 0.7152 * channel(g / 255) + 0.0722 * channel(b / 255);

  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

  /** Puts a plate behind a logo that would be hard to see where it stands. */
  function placeLogo(img) {
    if (img.naturalWidth < img.naturalHeight * 1.4) img.classList.add('sign');
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 48;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 96, 48);
    const { data } = x.getImageData(0, 0, 96, 48);
    const seen = [];
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 127) seen.push(light(data[i], data[i + 1], data[i + 2]));
    // A picture that fills its box, such as an app icon, needs nothing behind it.
    if (seen.length > 96 * 48 * 0.86) return img.classList.add('solid');
    const lost = (back) => seen.filter((own) => ratio(own, back) < 3).length / Math.max(1, seen.length);
    const slide = img.closest('.s');
    const [r, g, b] = getComputedStyle(slide).backgroundColor.match(/\d+/g).map(Number);
    if (!slide.classList.contains('has-photo') && lost(light(r, g, b)) < 0.12) return;
    img.classList.add('tile', ...(lost(1) > lost(0.003) ? ['dark'] : []));
  }

  /** Filling the slide may cost the edges of a picture, but not what it shows. */
  function fitPicture(slide) {
    const img = slide.querySelector('.photo:not(.back)');
    if (!img) return;
    const [own, room] = [img.naturalWidth / img.naturalHeight, slide.clientWidth / slide.clientHeight];
    if (Math.min(own / room, room / own) < 0.7) slide.classList.add('whole');
    else slide.querySelector('.back').remove();
  }

  /** A tall scene keeps its empty top for the words of a post. In a document only the part with the drawing shows, all of it. */
  function showScene(img) {
    if (img.naturalHeight < img.naturalWidth * 1.1) return;
    img.style.objectPosition = '50% 100%';
    const box = img.parentElement;
    if (!box.matches('.card>p,.side>p,.hero>p') || !document.body.classList.contains('one')) return;
    Object.assign(img.style, { inset: 'auto 0 0', height: '175%', objectFit: 'contain', borderRadius: 0 });
    const c = document.createElement('canvas');
    c.width = 40;
    c.height = 50;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 40, 50);
    box.style.background = `rgb(${[...x.getImageData(4, 4, 1, 1).data].slice(0, 3)})`;
    box.style.overflow = 'hidden';
    if (!box.matches('.hero>p')) box.style.borderRadius = '3mm';
  }

  window.studioReady = (async () => {
    // Fonts load only once something uses them, so ask for all of them now.
    await Promise.all((document.querySelector('.in') ? ['16px Gloock', '500 16px Figtree', 'italic 500 16px Figtree'] : ['16px Gloock', '16px Text', '700 16px Text', 'italic 16px Text']).map((font) => document.fonts.load(font, 'Aa')));
    await document.fonts.ready;
    const broken = [];
    await Promise.all([...document.images].map((img) => img.decode().catch(() => broken.push(img))));
    broken.forEach((img) => img.remove());
    document.querySelectorAll('.logo').forEach(placeLogo);
    document.querySelectorAll('main img,.hero img,.pic,.art').forEach(showScene);
    document.querySelectorAll('.s-photo').forEach(fitPicture);
    const slides = [...document.querySelectorAll('.s')].filter((slide) => slide.querySelector('.in'));
    const sizes = slides.map(fit);
    return { small: sizes.flatMap((k, i) => (k < SMALL ? [i + 1] : [])), broken: broken.length };
  })();
})();
