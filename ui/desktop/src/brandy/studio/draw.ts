import { BrowserWindow, nativeImage, session, type Session, type WebContents } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sheetOf, type Shot } from './sheet';

export interface Job {
  id: string;
  /** Milliseconds since 1970 after which nobody waits for the result. */
  until: number;
  kind: 'pdf' | 'images' | 'film' | 'design';
  /** `own`: written by a model, so its scripts do not run. */
  pages: { html: string; own?: boolean }[];
  /** Pictures and sounds on this computer that the page shows, as /files/<number>. */
  files: string[];
  width?: number;
  height?: number;
  /** How many slides or scenes stand under each other on the page. */
  count?: number;
  /** Also gives the slides as one PDF. */
  pdf?: boolean;
  paper?: 'A4' | 'Letter';
  footer?: string;
  /** The most pages a document should have. It is printed a little smaller to get there. */
  fit?: number;
  format?: 'png' | 'pdf' | 'mp4';
  /** A web page: drawn in its full length, once as on a phone, and looked over. */
  web?: boolean;
  /** A large logo, which also comes back small enough to be part of the page. */
  logo?: string;
  seconds?: number;
  sound?: string;
  preview?: boolean;
}

export interface Drawn {
  outputs: string[];
  info: Record<string, unknown>;
}

/** Never leaves the computer: the hidden window's own session answers this address. */
const HOST = 'https://studio.invalid';
const PREVIEW_WIDTH = 640;
const FPS = 30;
const DESIGN_FPS = 24;
/** A page is drawn as in a window of this height, so that "full screen" parts keep their size. */
const SCREEN = 800;
const PHONE = { width: 390, height: 844 };
const LONGEST_PAGE = 9000;

const TYPES: Record<string, string> = {
  css: 'text/css',
  js: 'text/javascript',
  woff2: 'font/woff2',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
};
const typeOf = (file: string) => TYPES[path.extname(file).slice(1).toLowerCase()];

/** A request as `protocol.handle` passes it on. */
type Asked = Parameters<Parameters<Session['protocol']['handle']>[1]>[0];

/** Everything the page may load, and where a finished video is put. */
class Stage {
  readonly shots = new Map<string, Buffer>();
  video: Buffer | undefined;

  constructor(
    private readonly job: Job,
    private readonly assets: string
  ) {}

  asset(name: string): string {
    return path.join(this.assets, name);
  }

  async answer(request: Asked): Promise<Response> {
    const { origin, pathname } = new URL(request.url);
    const none = new Response('', { status: 404 });
    if (origin !== HOST) return none;
    const [, kind = '', name = ''] = pathname.split('/');
    if (request.method === 'POST') {
      if (kind !== 'video') return none;
      this.video = Buffer.from(await request.arrayBuffer());
      return new Response('ok');
    }
    if (kind === 'page') {
      const page = this.job.pages[Number(name)];
      if (!page) return none;
      const policy = page.own
        ? "default-src 'self' data:; style-src 'self' data: 'unsafe-inline'; script-src 'none'; frame-src 'none'; object-src 'none'"
        : "default-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-src 'none'; object-src 'none'";
      return new Response(page.html, {
        headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': policy },
      });
    }
    if (kind === 'shots') {
      const shot = this.shots.get(name);
      return shot
        ? new Response(new Uint8Array(shot), { headers: { 'content-type': 'image/png' } })
        : none;
    }
    const file =
      kind === 'studio'
        ? path.join(this.assets, path.normalize(decodeURIComponent(pathname.slice(8))))
        : kind === 'files'
          ? this.job.files[Number(name)]
          : undefined;
    const type = file && typeOf(file);
    if (!type || (kind === 'studio' && !file.startsWith(this.assets + path.sep))) return none;
    try {
      const data = await fs.promises.readFile(file);
      return new Response(new Uint8Array(data), { headers: { 'content-type': type } });
    } catch {
      return none;
    }
  }
}

function closedSession(stage: Stage): Session {
  // Not kept on the disk, and a new one each time, so no job can see another one's files.
  const own = session.fromPartition(`studio-${randomUUID()}`, { cache: false });
  own.protocol.handle('https', (request) => stage.answer(request));
  own.webRequest.onBeforeRequest((details, done) =>
    done({
      cancel: !details.url.startsWith(`${HOST}/`) && !/^(data|blob|devtools):/.test(details.url),
    })
  );
  own.setPermissionRequestHandler((_contents, _permission, done) => done(false));
  return own;
}

/** What the sheet for the model shows. More pictures than this get too small to judge. */
const MOST_SHOWN = 10;

class Page {
  constructor(
    private readonly contents: WebContents,
    readonly width: number,
    readonly height: number
  ) {}

  run<T>(code: string): Promise<T> {
    return this.contents.executeJavaScript(code) as Promise<T>;
  }

  /** Runs one of our own scripts in the page, also where the page itself may run none. */
  async load(file: string): Promise<void> {
    await this.run(`${await fs.promises.readFile(file, 'utf8')};0`);
  }

  send<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
    return this.contents.debugger.sendCommand(method, params) as Promise<T>;
  }

  /** Makes the page exactly this big, whatever screen the computer has. */
  async setUp(): Promise<void> {
    this.contents.debugger.attach('1.3');
    await this.resize(this);
  }

  async resize({ width, height }: { width: number; height: number }, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
    });
  }

  async shot(
    { x = 0, y = 0, width = this.width, height = this.height, scale = 1 } = {},
    type: 'png' | 'jpeg' = 'png',
    quality = 95
  ): Promise<Buffer> {
    const { data } = await this.send<{ data: string }>('Page.captureScreenshot', {
      format: type,
      ...(type === 'jpeg' ? { quality } : {}),
      captureBeyondViewport: y > 0 || x > 0 || height > this.height,
      clip: { x, y, width, height, scale },
    });
    return Buffer.from(data, 'base64');
  }
}

const smaller = (png: Buffer): Buffer => {
  const image = nativeImage.createFromBuffer(png);
  const { width } = image.getSize();
  return width > PREVIEW_WIDTH
    ? image.resize({ width: PREVIEW_WIDTH, quality: 'best' }).toPNG()
    : png;
};

const LOGO_WIDTHS = [512, 320, 200];
const LOGO_BYTES = 45_000;

/** The logo in the largest size that still fits into a page, with what is see-through in it. */
function smallLogo(file: string): Buffer | undefined {
  const logo = nativeImage.createFromPath(file);
  if (logo.isEmpty()) return;
  const { width } = logo.getSize();
  return LOGO_WIDTHS.map((most) =>
    (width > most ? logo.resize({ width: most, quality: 'best' }) : logo).toPNG()
  ).find((png) => png.length <= LOGO_BYTES);
}

const inches = (px: number) => px / 96;

export async function drawJob(job: Job, dir: string, assets: string): Promise<Drawn> {
  const stage = new Stage(job, path.resolve(assets));
  const own = closedSession(stage);
  const paper =
    job.paper === 'Letter' ? { width: 816, height: 1056 } : { width: 794, height: 1123 };
  const width = job.width ?? paper.width;
  const height = job.web ? SCREEN : (job.height ?? paper.height);
  const window = new BrowserWindow({
    show: false,
    width: Math.min(width, 1280),
    height: Math.min(height, 720),
    webPreferences: {
      session: own,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      // Drawn into memory, so neither the screen nor other windows on it matter.
      offscreen: true,
      webSecurity: true,
      spellcheck: false,
      // For a drawing that names a font this computer does not have. A web page looks as it will elsewhere.
      ...(job.web ? {} : { defaultFontFamily: { standard: 'Segoe UI' } }),
    },
  });
  const contents = window.webContents;
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
  contents.setAudioMuted(true);
  const page = new Page(contents, width, height);
  const outputs: string[] = [];
  const info: Record<string, unknown> = {};
  const save = async (name: string, data: Buffer) => {
    await fs.promises.writeFile(path.join(dir, name), data);
    outputs.push(name);
  };
  const crashed = new Promise<never>((_resolve, reject) => {
    contents.once('render-process-gone', (_event, { reason }) =>
      reject(new Error(`the drawing window stopped (${reason})`))
    );
    setTimeout(
      () => reject(new Error('it took too long')),
      Math.max(1000, job.until - Date.now())
    ).unref();
  });
  // Whoever loses the race below must not be reported as an error nobody handled.
  crashed.catch(() => {});

  const seen: Shot[] = [];
  const show: Show = (data, size) => {
    if (seen.length >= MOST_SHOWN) return;
    const name = String(seen.length);
    stage.shots.set(name, data);
    seen.push({ name, ...size });
  };
  /** The model gets everything in one picture, with the answer of its tool. */
  const saveSheet = async () => {
    const { html, ...size } = sheetOf(seen);
    await window.loadURL(`${HOST}/page/${job.pages.push({ html }) - 1}`);
    await page.resize(size);
    await page.run(
      `Promise.all(${JSON.stringify(seen.map(({ name }) => `/shots/${name}`))}.map((src) => { const img = new Image(); img.src = src; return img.decode(); })).then(() => 0)`
    );
    await save('look.jpg', await page.shot(size, 'jpeg', 82));
  };

  const work = async (): Promise<Drawn> => {
    await window.loadURL(`${HOST}/page/0`);
    await page.setUp();
    const logo = job.logo && smallLogo(job.logo);
    if (logo) await save('logo.png', logo);
    if (job.kind === 'design') {
      await design(job, page, contents, save, show, info, stage);
    } else {
      const ready = await page.run<{ small: number[]; broken: number }>('window.studioReady');
      info.small = ready.small;
      if (job.kind === 'pdf') {
        let pdf = await print(contents, job, width, height);
        if (pagesOf(pdf) > 1) {
          // A last page with only a few lines on it is avoided when a little less space does it.
          await page.run(`document.body.classList.add('tight')`);
          const tight = await print(contents, job, width, height);
          if (pagesOf(tight) < pagesOf(pdf)) pdf = tight;
          else await page.run(`document.body.classList.remove('tight')`);
        }
        for (const scale of [0.92, 0.85, 0.78]) {
          if (!job.fit || pagesOf(pdf) <= job.fit) break;
          await page.run(`document.body.classList.add('tight')`);
          const small = await print(contents, job, width, height, scale);
          if (pagesOf(small) <= job.fit) pdf = small;
        }
        if (job.fit === 1 && pagesOf(pdf) === 1) {
          // One page with little on it gets larger type, instead of an empty half.
          for (const zoom of ZOOMS) {
            if ((await page.run<number>(FULLNESS)) > 0.92) break;
            await page.run(`document.documentElement.style.zoom = ${zoom}`);
            const large = await print(contents, job, width, height);
            if (pagesOf(large) === 1) {
              pdf = large;
              break;
            }
            await page.run(`document.documentElement.style.zoom = 1`);
          }
          // What is still free goes between the sections and into their pictures.
          for (const below of [76, 96, 116]) {
            await page.run(FILL.replace('BELOW', String(below)));
            const filled = await print(contents, job, width, height);
            if (pagesOf(filled) === 1) {
              pdf = filled;
              break;
            }
            await page.run(`document.querySelector('main').style.minHeight = ''`);
          }
        }
        await save('document.pdf', pdf);
        info.pages = pagesOf(pdf);
        const first = job.preview ? await page.shot() : undefined;
        if (first) await save('preview.png', smaller(first));
        // The model sees the first page. The rest follows the same layout.
        if (first) show(first, { width, height });
      } else if (job.kind === 'images') {
        for (let i = 0; i < (job.count ?? 1); i++) {
          const shot = await page.shot({ y: i * height });
          await save(`slide-${String(i + 1).padStart(3, '0')}.png`, shot);
          show(shot, { width, height });
          if (i === 0 && job.preview) await save('preview.png', smaller(shot));
        }
        if (job.pdf) await save('slides.pdf', await print(contents, job, width, height));
      } else {
        await film(job, page, stage, save, info);
      }
    }
    // The files are done, so a sheet that fails is no reason to make them again.
    if (seen.length) await saveSheet().catch(() => undefined);
    return { outputs, info };
  };

  try {
    return await Promise.race([work(), crashed]);
  } finally {
    if (!window.isDestroyed()) window.destroy();
    own.protocol.unhandle('https');
    void own.clearStorageData();
  }
}

async function print(contents: WebContents, job: Job, width: number, height: number, scale = 1) {
  const document = job.kind === 'pdf';
  return await contents.printToPDF({
    printBackground: true,
    scale,
    preferCSSPageSize: !document,
    pageSize: document ? (job.paper ?? 'A4') : { width: inches(width), height: inches(height) },
    ...(document
      ? {
          // The page's own margins, except at the bottom, where Chromium puts the page number.
          preferCSSPageSize: true,
          displayHeaderFooter: !!job.footer,
          headerTemplate: '<span></span>',
          footerTemplate: job.footer,
        }
      : { margins: { top: 0, bottom: 0, left: 0, right: 0 } }),
  });
}

/** Counts pages from the PDF itself: every page object says so. */
const pagesOf = (pdf: Buffer): number =>
  Math.max(1, (pdf.toString('latin1').match(/\/Type\s*\/Page(?![a-zA-Z])/g) ?? []).length);

type Save = (name: string, data: Buffer) => Promise<void>;
type Show = (data: Buffer, size: { width: number; height: number }) => void;

/** Takes each scene apart into layers, then lets the page move them and write the video. */
async function film(job: Job, page: Page, stage: Stage, save: Save, info: Record<string, unknown>) {
  for (const file of ['mp4-muxer.js', 'movie.js', 'film.js']) await page.load(stage.asset(file));
  await page.send('Emulation.setDefaultBackgroundColorOverride', {
    color: { r: 0, g: 0, b: 0, a: 0 },
  });
  const plan = await page.run<number[]>(`window.film.plan(${job.seconds ?? 0})`);
  for (const [scene, layers] of plan.entries()) {
    for (let layer = 0; layer < layers; layer++) {
      await page.run(`window.film.show(${scene}, ${layer})`);
      stage.shots.set(`${scene}-${layer}`, await page.shot());
    }
  }
  const result = await page.run<{ seconds: number; sound: boolean; soundProblem?: string }>(
    `window.film.make(${JSON.stringify({ fps: FPS, sound: job.sound ?? '' })})`
  );
  Object.assign(info, result);
  if (!stage.video) throw new Error('no video came out');
  await save('film.mp4', stage.video);
  if (job.preview) {
    const poster = await page.run<string>('window.film.poster()');
    await save('preview.png', smaller(Buffer.from(poster.split(',')[1], 'base64')));
  }
}

/**
 * The page with the largest empty stretch below or between its parts, if that is more than a
 * quarter of its height. What is above the first part is left out, so a centered quote is fine.
 */
const EMPTY = `(() => {
  const pages = [...document.querySelectorAll('.page')].filter((el) => !el.parentElement.closest('.page'));
  const found = (pages.length ? pages : [document.documentElement]).map((el, i) => {
    const box = el.getBoundingClientRect();
    const height = pages.length ? box.height : innerHeight;
    const parts = [];
    const add = (r) => { if (r.width > 4 && r.height > 4 && r.height < height * 0.85) parts.push([Math.max(0, r.top - box.top), Math.min(height, r.bottom - box.top)]); };
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node; (node = walk.nextNode()); ) {
      if (!node.data.trim() || node.parentElement.closest('style,script,svg')) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      add(range.getBoundingClientRect());
    }
    for (const drawn of el.querySelectorAll('img,canvas,svg text,svg path,svg rect,svg circle,svg line')) add(drawn.getBoundingClientRect());
    parts.sort((a, b) => a[0] - b[0]);
    if (!parts.length) return { page: i + 1, percent: 0 };
    let end = parts[0][0];
    let most = 0;
    for (const [top, bottom] of [...parts, [height, height]]) { most = Math.max(most, top - end); end = Math.max(end, bottom); }
    return { page: i + 1, percent: most > parts[0][0] * 1.6 ? Math.round((100 * most) / height) : 0 };
  });
  const worst = found.sort((a, b) => b.percent - a.percent)[0];
  return worst && worst.percent > 25 ? worst : null;
})()`;

/** How much of a one-page document is used, from 0 to 1. The page number stands in the rest. */
const FULLNESS = `document.querySelector('main').getBoundingClientRect().bottom / (innerHeight - 72)`;
/** Under a zoom, a style says less than what the page measures, and the print is a little longer. */
const FILL = `(() => {
  const main = document.querySelector('main');
  const zoom = Number(document.documentElement.style.zoom) || 1;
  main.style.minHeight = Math.floor((innerHeight - BELOW - main.getBoundingClientRect().top) / zoom) + 'px';
})()`;
const ZOOMS = [1.36, 1.28, 1.2, 1.12, 1.06];

const READY = `(async () => {
  for (const img of document.images) img.loading = 'eager';
  await document.fonts.ready;
  await Promise.all([...document.images].map((img) => img.decode().catch(() => img.remove())));
})()`;

/** A web page a model wrote, in full length on a computer and on a phone, with what is wrong with it. */
async function webPage(
  page: Page,
  save: Save,
  show: Show,
  info: Record<string, unknown>,
  stage: Stage
) {
  await page.run(READY);
  await page.load(stage.asset('page-check.js'));
  const longest = () =>
    page.run<number>(`Math.min(${LONGEST_PAGE}, document.documentElement.scrollHeight)`);
  const found = await page.run<string[]>('window.pageCheck.computer()');
  const size = { width: page.width, height: Math.max(SCREEN, await longest()) };
  const shot = await page.shot(size);
  await save('computer.png', shot);
  show(shot, size);
  await save('preview.png', smaller(await page.shot()));
  await page.resize(PHONE, true);
  await page.run('new Promise((done) => setTimeout(done, 300))');
  found.push(...(await page.run<string[]>('window.pageCheck.phone()')));
  const small = { width: PHONE.width, height: await longest() };
  const phone = await page.shot(small);
  await save('phone.png', phone);
  show(phone, small);
  info.found = found;
}

/** A page a model wrote: each <section class="page"> is one picture, or the whole canvas is. */
async function design(
  job: Job,
  page: Page,
  contents: WebContents,
  save: Save,
  show: Show,
  info: Record<string, unknown>,
  stage: Stage
) {
  if (job.web) return await webPage(page, save, show, info, stage);
  const { width = 1080, height = 1350 } = job;
  await page.run(READY);
  await page.run(`(() => {
    document.documentElement.style.margin = document.body.style.margin = 0;
  })()`);
  const boxes = await page.run<{ x: number; y: number; width: number; height: number }[]>(`(() => {
    const pages = [...document.querySelectorAll('.page')].filter((el) => !el.parentElement.closest('.page'));
    return pages.map((el) => { const r = el.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; });
  })()`);
  const over = await page.run<number>(`(() => {
    const pages = [...document.querySelectorAll('.page')];
    const all = pages.length ? pages : [document.documentElement];
    const tall = ${job.format === 'pdf'} && !pages.length;
    return Math.round(Math.max(document.documentElement.scrollWidth - ${width}, ...all.map((el) => Math.max(el.scrollWidth - ${width}, tall ? 0 : el.scrollHeight - ${height}))));
  })()`);
  if (over > 2) info.cut = over;

  if (job.format === 'mp4') {
    for (const file of ['mp4-muxer.js', 'movie.js', 'record.js'])
      await page.load(stage.asset(file));
    const seconds = job.seconds ?? 8;
    const frames = Math.round(seconds * DESIGN_FPS);
    await page.run(`window.record.start(${JSON.stringify({ width, height, fps: DESIGN_FPS })})`);
    for (let i = 0; i < frames; i++) {
      await page.run(`window.record.seek(${(i * 1000) / DESIGN_FPS})`);
      const shot = await page.shot({}, 'jpeg');
      if (i === Math.floor(frames / 2))
        await save('preview.png', smaller(nativeImage.createFromBuffer(shot).toPNG()));
      await page.run(`window.record.add('${shot.toString('base64')}', ${i})`);
    }
    await page.run('window.record.finish()');
    if (!stage.video) throw new Error('no video came out');
    await save('design.mp4', stage.video);
    info.seconds = seconds;
    return;
  }
  if (job.format === 'pdf') {
    await page.run(
      `(() => { const s = document.createElement('style'); s.textContent = '@page{size:${width}px ${height}px;margin:0}.page{break-after:page}.page:last-child{break-after:auto}'; document.head.append(s); })()`
    );
    const pdf = await contents.printToPDF({
      printBackground: true,
      preferCSSPageSize: true,
      pageSize: { width: inches(width), height: inches(height) },
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    });
    await save('design.pdf', pdf);
    info.pages = pagesOf(pdf);
    await save('preview.png', smaller(await page.shot()));
    return;
  }
  const gap = await page.run<{ page: number; percent: number } | null>(EMPTY);
  if (gap) info.gap = gap;
  const areas = boxes.length ? boxes : [{ x: 0, y: 0, width, height }];
  for (const [i, area] of areas.entries()) {
    const shot = await page.shot(area);
    await save(`design-${String(i + 1).padStart(3, '0')}.png`, shot);
    show(shot, { width: area.width, height: area.height });
    if (i === 0) await save('preview.png', smaller(shot));
  }
}
