// Runs inside our own slides and turns them into a video. Every scene is taken apart into
// pictures of its words, rows and bars; a canvas then moves those pictures, and the browser's own
// encoder writes the frames.
(() => {
  const PUSH = 0.6;
  const READ = 3.6; // words per second
  const LIMITS = [2.2, 6.5];
  const SHORTEST = 1.2;

  const clamp = (v, low = 0, high = 1) => Math.min(high, Math.max(low, v));
  const out = (t) => 1 - (1 - clamp(t)) ** 3;
  const swing = (t) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);
  const back = (t) => 1 + 2.4 * (clamp(t) - 1) ** 3 + 1.4 * (clamp(t) - 1) ** 2;

  const slides = [...document.querySelectorAll('.s')];
  const { width: W, height: H } = slides[0].getBoundingClientRect();
  const unit = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u'));
  let scenes = [];

  /** Gives every word of a heading its own element, without changing how the lines break. */
  function splitWords(heading) {
    const texts = [];
    const walk = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) texts.push(walk.currentNode);
    for (const node of texts) {
      const parts = node.textContent.split(/(\s+)/).filter(Boolean);
      node.replaceWith(
        ...parts.map((part) => {
          if (/^\s+$/.test(part)) return part;
          const word = document.createElement('span');
          word.className = 'w';
          word.textContent = part;
          return word;
        })
      );
    }
    return [...heading.querySelectorAll('.w')];
  }

  const touch = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  /** "1,200" and "4.5%" count up. A year, "24/7" and words do not. */
  function counter(text) {
    const found = /\d[\d.,]*/.exec(text);
    if (!found || /\d\s*[/:-]\s*\d/.test(text) || /^(19|20)\d\d$/.test(found[0])) return null;
    const plain = found[0].replace(/[.,]$/, '');
    const decimals = /[.,](\d{1,2})$/.exec(plain)?.[1].length ?? 0;
    const value = Number(decimals ? `${plain.slice(0, -decimals - 1).replace(/[.,]/g, '')}.${plain.slice(-decimals)}` : plain.replace(/[.,]/g, ''));
    const thousands = /[.,]\d{3}/.exec(plain)?.[0][0] ?? '';
    const point = decimals ? plain.at(-decimals - 1) : '';
    const [before, after] = [text.slice(0, found.index), text.slice(found.index + plain.length)];
    return (part) => {
      const [whole, rest] = (value * part).toFixed(decimals).split('.');
      return before + (thousands ? whole.replace(/\B(?=(\d{3})+$)/g, thousands) : whole) + (rest ? point + rest : '') + after;
    };
  }

  function baseline(el) {
    const mark = document.createElement('span');
    mark.style.cssText = 'display:inline-block;width:0;height:0';
    el.append(mark);
    const y = mark.getBoundingClientRect().bottom;
    mark.remove();
    return y;
  }

  function readScene(slide, index) {
    const at = slide.getBoundingClientRect();
    const parts = [];
    const passes = [];
    let when = index === 0 ? 0.15 : 0.32;
    const add = (el, type, more = {}) => {
      const r = el.getBoundingClientRect();
      const pad = type === 'word' ? parseFloat(getComputedStyle(el).fontSize) * 0.16 : type === 'still' ? unit * 2 : 2;
      const box = { x: Math.floor(r.x - at.x - pad), y: Math.floor(r.y - at.y - pad), w: Math.ceil(r.width + 2 * pad), h: Math.ceil(r.height + 2 * pad) };
      const part = { el, type, box, when, ...more };
      parts.push(part);
      return part;
    };
    const photograph = (part) => {
      let pass = passes.findIndex((others) => !others.some((other) => touch(other.box, part.box)));
      if (pass < 0) pass = passes.push([]) - 1;
      passes[pass].push(part);
      part.pass = pass + 1;
    };
    for (const el of slide.querySelectorAll('[data-in]')) {
      const kind = el.dataset.in;
      const style = getComputedStyle(el);
      if (kind === 'draw') {
        const path = el.querySelector('path');
        add(el, 'ribbon', { points: /[ML](-?[\d.]+ -?[\d.]+ C[^L]+)/.exec(path.getAttribute('d'))[1].match(/-?[\d.]+/g).map(Number), color: getComputedStyle(path).stroke, thick: Number(path.getAttribute('stroke-width')) });
      } else if (kind === 'words') {
        const words = splitWords(el);
        const step = Math.min(0.065, 0.9 / words.length);
        words.forEach((word) => {
          photograph(add(word, 'word'));
          when += step;
        });
        when += 0.12;
      } else if (kind === 'grow') {
        const { x, y, w, h } = add(el, 'bar', { color: style.backgroundColor, round: parseFloat(style.borderRadius) || 0, when: when - 0.06 }).box;
        Object.assign(parts.at(-1).box, { x: x + 2, y: y + 2, w: w - 4, h: h - 4 });
        when += 0.1;
      } else if (kind === 'count' && counter(el.textContent)) {
        const start = el.getBoundingClientRect().x - at.x;
        add(el, 'count', { text: counter(el.textContent), start, line: baseline(el) - at.y, font: `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, color: style.color, letters: style.letterSpacing, words: style.wordSpacing });
        when += 0.35;
      } else {
        const type = { zoom: el.classList.contains('photo') ? 'photo' : 'rise', still: 'still', pop: 'pop', count: 'pop' }[kind] ?? 'rise';
        photograph(add(el, type));
        when += { photo: 0, still: 0, pop: 0.08 }[type] ?? 0.13;
      }
    }
    const words = (slide.querySelector('.in')?.textContent.match(/\S+/g) ?? []).length;
    const seconds = clamp(when + 0.4 + words / READ, LIMITS[0], LIMITS[1]) + (index === slides.length - 1 ? 0.9 : 0);
    return { slide, index, parts, passes, seconds, least: Math.max(SHORTEST, when + 0.5) };
  }

  /** Gives every scene its share of the length the user wants, but always time for its words to come in. */
  function keepTo(wanted) {
    const total = (key) => scenes.reduce((sum, scene) => sum + scene[key], 0);
    const [now, least] = [total('seconds'), total('least')];
    const spare = clamp((wanted - least) / (now - least));
    for (const scene of scenes) scene.seconds = wanted > now ? (scene.seconds * wanted) / now : scene.least + (scene.seconds - scene.least) * spare;
  }

  /** How many pictures each scene needs: one of its background, one for every layer. */
  function plan(wanted) {
    document.head.append(Object.assign(document.createElement('style'), {
      textContent: '.shot .s{display:none}.shot .s.now{display:block}.shot .now [data-in],.shot .now [data-in] *{visibility:hidden!important}.layer .now{background:transparent!important}.layer .now *{visibility:hidden!important}.shot .now .see,.shot .now .see *{visibility:visible!important}',
    }));
    scenes = slides.map(readScene);
    if (wanted) keepTo(wanted);
    let start = 0;
    for (const scene of scenes) {
      scene.start = start;
      start += scene.seconds;
    }
    return scenes.map((scene) => scene.passes.length + 1);
  }

  async function show(index, layer) {
    const { slide, passes } = scenes[index];
    document.body.classList.add('shot');
    document.body.classList.toggle('layer', layer > 0);
    document.querySelectorAll('.now,.see').forEach((el) => el.classList.remove('now', 'see'));
    slide.classList.add('now');
    if (layer > 0) passes[layer - 1].forEach(({ el }) => el.classList.add('see'));
    // The picture is taken from the next frame that is drawn.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }

  async function load(scene) {
    scene.shots ??= Promise.all(
      [0, ...scene.passes.map((_, i) => i + 1)].map(async (layer) => createImageBitmap(await (await fetch(`/shots/${scene.index}-${layer}`)).blob()))
    ).then((shots) => (scene.ready = shots));
    await scene.shots;
  }
  function drop(scene) {
    scene.ready?.forEach((shot) => shot.close());
    scene.ready = scene.shots = undefined;
  }

  const sway = (i, time) => Math.sin(time * 0.9 + i * 1.7) * unit * 0.9;

  function drawPart(ctx, scene, part, local, time) {
    const { box, type } = part;
    const t = local - part.when;
    if (type === 'ribbon') {
      const p = part.points;
      const a = sway(scene.index, time);
      const b = sway(scene.index + 1, time);
      ctx.beginPath();
      // It runs on past the edges, so that no corner of its end shows.
      const more = part.thick;
      if (scene.index) ctx.moveTo(p[0] - more, p[1] + a - (more * (p[3] - p[1])) / (p[2] - p[0]));
      ctx.lineTo(p[0], p[1] + a);
      ctx.bezierCurveTo(p[2], p[3] + a, p[4], p[5] + b, p[6], p[7] + b);
      ctx.lineTo(p[6] + more, p[7] + b + (more * (p[7] - p[5])) / (p[6] - p[4]));
      ctx.strokeStyle = part.color;
      ctx.lineWidth = part.thick;
      const length = Math.hypot(W, H) * 1.3;
      // Only the first scene draws it: from there on it runs through all of them.
      ctx.setLineDash(scene.index === 0 ? [length * out(local / 1.1), length] : []);
      ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    if (type === 'photo' || type === 'still') {
      const shot = scene.ready[part.pass];
      const scale = 1.02 + 0.07 * (local / scene.seconds);
      if (type === 'photo') ctx.drawImage(shot, (W - W * scale) / 2, (H - H * scale) / 2, W * scale, H * scale);
      else ctx.drawImage(shot, box.x, box.y, box.w, box.h, box.x, box.y, box.w, box.h);
      return;
    }
    if (t <= 0) return;
    if (type === 'bar') {
      const w = Math.max(part.round * 2, box.w * (1 - 2 ** (-9 * clamp(t / 0.95))) * 1.002);
      ctx.beginPath();
      ctx.roundRect(box.x, box.y, Math.min(w, box.w), box.h, part.round);
      ctx.fillStyle = part.color;
      ctx.fill();
      return;
    }
    if (type === 'count') {
      ctx.globalAlpha = clamp(t / 0.18);
      ctx.font = part.font;
      ctx.letterSpacing = part.letters;
      ctx.wordSpacing = part.words;
      ctx.fillStyle = part.color;
      ctx.fillText(part.text(1 - 2 ** (-8 * clamp(t / 1.1)) + (t >= 1.1 ? 2 ** -8 : 0)), part.start, part.line);
      ctx.globalAlpha = 1;
      return;
    }
    const long = { word: 0.5, rise: 0.55, pop: 0.5 }[type];
    const p = clamp(t / long);
    const shot = scene.ready[part.pass];
    ctx.save();
    ctx.globalAlpha = clamp(p * 1.8);
    if (type === 'pop') {
      const s = 0.4 + 0.6 * back(p);
      ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
      ctx.scale(s, s);
      ctx.drawImage(shot, box.x, box.y, box.w, box.h, -box.w / 2, -box.h / 2, box.w, box.h);
    } else {
      const from = type === 'word' ? Math.min(box.h * 0.32, unit * 5) : unit * 4;
      if (type === 'word' && p < 0.7) ctx.filter = `blur(${((0.7 - p) * unit * 1.1).toFixed(1)}px)`;
      ctx.drawImage(shot, box.x, box.y, box.w, box.h, box.x, box.y + from * (1 - out(p)), box.w, box.h);
    }
    ctx.restore();
  }

  function drawScene(ctx, scene, local, time, shift) {
    ctx.save();
    ctx.translate(Math.round(shift), 0);
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.clip();
    ctx.drawImage(scene.ready[0], 0, 0);
    for (const part of scene.parts) drawPart(ctx, scene, part, local, time);
    ctx.restore();
  }

  function drawFrame(ctx, time) {
    const index = Math.max(0, scenes.findLastIndex((scene) => time >= scene.start));
    const scene = scenes[index];
    const local = time - scene.start;
    const p = index === 0 ? 1 : swing(clamp(local / PUSH));
    if (p < 1) drawScene(ctx, scenes[index - 1], scenes[index - 1].seconds + local, time, -W * p);
    drawScene(ctx, scene, local, time, W * (1 - p));
  }

  /** The user's own sound, cut to the length of the video, with a soft end. */
  async function readSound(address, seconds) {
    const rate = 48_000;
    const config = { codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: 2, bitrate: 160_000 };
    if (!(await AudioEncoder.isConfigSupported(config).catch(() => ({}))).supported) return { problem: 'The sound was left out, because this computer cannot write AAC sound. The user can add it in the app they post from.' };
    const context = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
    let sound;
    try {
      sound = await context.decodeAudioData(await (await fetch(address)).arrayBuffer());
    } catch {
      return { problem: 'The sound file could not be read, so the video has no sound. MP3, WAV and M4A work.' };
    }
    const source = new AudioBufferSourceNode(context, { buffer: sound, loop: sound.duration < seconds });
    const gain = new GainNode(context, { gain: 0.9 });
    gain.gain.setValueAtTime(0.9, Math.max(0, seconds - 1.2));
    gain.gain.linearRampToValueAtTime(0, seconds);
    source.connect(gain).connect(context.destination);
    source.start();
    return { config, rate, buffer: await context.startRendering() };
  }

  function encodeSound({ config, rate, buffer }, muxer) {
    const encoder = new AudioEncoder({ output: (chunk, meta) => muxer.addAudioChunk(chunk, meta), error: () => {} });
    encoder.configure(config);
    const size = 4800;
    for (let at = 0; at < buffer.length; at += size) {
      const frames = Math.min(size, buffer.length - at);
      const data = new Float32Array(frames * 2);
      for (const channel of [0, 1]) data.set(buffer.getChannelData(channel).subarray(at, at + frames), channel * frames);
      encoder.encode(new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: frames, numberOfChannels: 2, timestamp: (at / rate) * 1e6, data }));
    }
    return encoder.flush();
  }

  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const context = () => {
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.imageSmoothingQuality = 'high';
    return ctx;
  };
  let poster = '';

  async function make({ fps, sound }) {
    const seconds = scenes.at(-1).start + scenes.at(-1).seconds;
    const audio = sound ? await readSound(sound, seconds) : undefined;
    const movie = await window.movie({ width: W, height: H, fps, audio: audio?.buffer && { codec: 'aac', numberOfChannels: 2, sampleRate: audio.rate } });
    const ctx = context();
    const frames = Math.round(seconds * fps);
    const show = Math.floor(Math.min(scenes[0].seconds - 0.2, 2.6) * fps);
    for (let i = 0; i < frames; i++) {
      const time = i / fps;
      const index = Math.max(0, scenes.findLastIndex((scene) => time >= scene.start));
      await load(scenes[index]);
      if (index > 1) drop(scenes[index - 2]);
      if (index > 0) await load(scenes[index - 1]);
      drawFrame(ctx, time);
      if (i === show) poster = canvas.toDataURL('image/png');
      await movie.add(canvas, i);
    }
    if (audio?.buffer) await encodeSound(audio, movie.muxer);
    await movie.finish();
    return { seconds: Math.round(seconds), sound: !!audio?.buffer, ...(audio?.problem ? { soundProblem: audio.problem } : {}) };
  }

  window.film = { plan, show, make, poster: () => poster };
})();
