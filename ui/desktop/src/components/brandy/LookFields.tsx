import { useEffect, useRef, useState, type ComponentRef } from 'react';
import type { Brand, Look, ShownLook } from '../../brandy/api';
import { errorMessage } from '../../utils/conversionUtils';
import { Btn, Problem } from './ui';
import { useKept } from './kept';
import { lookKey } from './look';
import '../../styles/brandy-look.css';

/** What Brandy's own files look like, until the user has a brand of their own. */
const BRANDY = { color: '#7157ff', accent: '#ff6a2b' };
const SAVE_AFTER_MS = 350;
const SAVED = 'Saved. New files use it.';
const FACES = [
  { value: 'serif', label: 'Classic' },
  { value: 'sans', label: 'Modern' },
] as const;

type Picture = ComponentRef<'img'>;

const light = (rgb: number[]) => {
  const [r, g, b] = rgb.map((part) =>
    part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const lightOf = (hex: string) => light([1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)));
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** White wherever it can be read, as in the files themselves. */
const textOn = (hex: string) => (contrast(lightOf(hex), 1) >= 3 ? '#ffffff' : '#0a0a0a');

/** The plate that a file puts behind a logo which would be hard to see on this color. */
function plateFor(image: Picture, behind: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 24;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) return '';
  pen.drawImage(image, 0, 0, 48, 24);
  const { data } = pen.getImageData(0, 0, 48, 24);
  const seen: number[] = [];
  for (let at = 0; at < data.length; at += 4)
    if (data[at + 3] > 127) seen.push(light([data[at], data[at + 1], data[at + 2]]));
  const lost = (back: number) => seen.filter((own) => contrast(own, back) < 3).length;
  if (seen.length > 48 * 24 * 0.86 || lost(lightOf(behind)) < seen.length / 4) return '';
  return lost(1) > lost(0.003) ? '#0a0a0a' : '#ffffff';
}

function Color({
  label,
  value,
  fallback,
  onChange,
}: {
  label: string;
  value: string;
  fallback: string;
  onChange: (value: string) => void;
}) {
  const [typed, setTyped] = useState(value);
  useEffect(() => setTyped(value), [value]);
  const take = (text: string) => {
    setTyped(text);
    const hex = `#${text.trim().replace(/^#/, '').toLowerCase()}`;
    if (/^#[0-9a-f]{6}$/.test(hex)) onChange(hex);
  };
  return (
    <label className="b-color">
      <span>{label}</span>
      <span className="b-color-row">
        <input
          type="color"
          aria-label={`Pick the ${label.toLowerCase()}`}
          value={value || fallback}
          onChange={(e) => take(e.target.value)}
        />
        <input
          className="b-input"
          value={typed}
          placeholder={fallback}
          spellCheck={false}
          maxLength={7}
          onChange={(e) => take(e.target.value)}
          onBlur={() => setTyped(value)}
        />
      </span>
    </label>
  );
}

/** The colors, logo and headlines of everything agents make for this brand. Saves by itself. */
export function LookFields({ brand }: { brand: Pick<Brand, 'id' | 'name' | 'website'> }) {
  const [look, setLook] = useKept<ShownLook | null>(lookKey(brand.id), null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [plate, setPlate] = useState('');
  const logo = useRef<Picture>(null);
  const api = window.electron.brandy.look;
  const color = look?.color || BRANDY.color;

  useEffect(() => {
    let gone = false;
    void api.get(brand.id).then((found) => !gone && setLook(found));
    return () => {
      gone = true;
    };
  }, [api, brand.id, setLook]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const waiting = useRef<Partial<Look>>({});
  const save = () => {
    const patch = waiting.current;
    waiting.current = {};
    if (Object.keys(patch).length === 0) return;
    void run(() => api.set(brand.id, patch), SAVED);
  };
  const saveNow = useRef(save);
  saveNow.current = save;
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      saveNow.current();
    },
    []
  );
  useEffect(() => {
    if (logo.current?.complete) setPlate(plateFor(logo.current, color));
  }, [color, look?.picture]);
  if (!look) return null;

  async function run(work: () => Promise<ShownLook | null>, done: string) {
    setProblem('');
    setNote('');
    try {
      const next = await work();
      if (!next) return;
      setLook({ ...next, ...waiting.current });
      setNote(done);
    } catch (e) {
      setProblem(errorMessage(e, 'That did not work. Try again.'));
    }
  }
  // A color picker sends a value for every small move, so it shows at once and saves a bit later.
  const change = (patch: Partial<Look>) => {
    setLook((before) => before && { ...before, ...patch });
    waiting.current = { ...waiting.current, ...patch };
    clearTimeout(timer.current);
    timer.current = setTimeout(save, SAVE_AFTER_MS);
  };
  const read = async () => {
    setBusy(true);
    await run(
      () => api.fromSite(brand.id, brand.website),
      'Read from your website and saved. Change what is off.'
    );
    setBusy(false);
  };

  const accent = look.accent || (look.color ? '' : BRANDY.accent);
  const text = textOn(color);
  return (
    <section className="b-look" aria-label="Look of your files">
      <div className="b-look-form">
        <div>
          <h2 className="b-h2">Look of your files</h2>
          <p className="b-note">
            Documents, posts and videos that agents make use these colors and this logo.
          </p>
        </div>
        <div className="b-look-colors">
          <Color
            label="Main color"
            value={look.color}
            fallback={BRANDY.color}
            onChange={(value) => change({ color: value })}
          />
          <Color
            label="Second color"
            value={look.accent}
            fallback={BRANDY.accent}
            onChange={(value) => change({ accent: value })}
          />
        </div>
        <div className="b-fieldset">
          <span>Logo</span>
          <span className="b-look-logo">
            {look.picture && <img src={look.picture} alt="Your logo" />}
            <Btn onClick={() => void run(() => api.chooseLogo(brand.id), SAVED)}>
              {look.picture ? 'Change' : 'Choose a picture'}
            </Btn>
            {look.picture && (
              <Btn className="b-quiet" onClick={() => change({ logo: '' })}>
                Remove
              </Btn>
            )}
          </span>
        </div>
        <div className="b-fieldset">
          <span id="b-look-face">Headlines</span>
          <span className="b-seg" role="radiogroup" aria-labelledby="b-look-face">
            {FACES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={look.headline === value}
                onClick={() => change({ headline: value })}
              >
                {label}
              </button>
            ))}
          </span>
        </div>
        {brand.website && (
          <Btn disabled={busy} onClick={() => void read()}>
            {busy ? 'Reading your website…' : 'Read colors and logo from my website'}
          </Btn>
        )}
        <div aria-live="polite">
          {note && <p className="b-note">{note}</p>}
          {problem && <Problem>{problem}</Problem>}
        </div>
      </div>
      <div className="b-look-post" style={{ background: color, color: text }} aria-hidden="true">
        <svg viewBox="0 0 200 250" preserveAspectRatio="none">
          <path d="M-20 214C60 176 130 246 220 204" stroke={accent || text} />
        </svg>
        <span className="b-look-who">
          {look.picture ? (
            <img
              src={look.picture}
              alt=""
              ref={logo}
              onLoad={() => setPlate(plateFor(logo.current!, color))}
              style={plate ? { background: plate, padding: '4px 7px', borderRadius: 4 } : undefined}
            />
          ) : (
            brand.name || 'Your brand'
          )}
        </span>
        <strong className={look.headline === 'sans' ? 'b-sans' : undefined}>
          This is how your posts will look
        </strong>
      </div>
    </section>
  );
}
