import { useState } from 'react';
import { useTheme } from '../../../contexts/ThemeContext';
import type { Appearance } from '../../../utils/settings';
import { changeAppearance, useAppearance } from '../appearance';
import { CodeView } from '../code/CodeView';
import { Choice, Toggle } from '../ui';
import { Row, Rows } from './rows';

const SAMPLE = `<!-- A button for the landing page -->
<a class="button" href="/shop">
  Order for tomorrow
</a>
<script>
  const total = 3 * 4.5;
</script>`;

const TEXT_SIZES = [13, 14, 15, 16, 17, 18, 20, 22];
const CODE_SIZES = [12, 13, 14, 15, 16, 18];
const ZOOMS = [80, 90, 100, 110, 125, 150];

/** One of a list, for more than a handful of choices. */
function Pick<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <select
      className="b-input"
      aria-label={label}
      value={value}
      onChange={(event) =>
        onChange(options.find((option) => String(option.value) === event.target.value)!.value)
      }
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

const inPixels = (sizes: number[]) => sizes.map((value) => ({ value, label: `${value} px` }));

function CodeFont({ value }: { value: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    if (draft !== null) void changeAppearance({ codeFont: draft.trim() });
    setDraft(null);
  };
  return (
    <input
      className="b-input b-short"
      aria-label="Font for code"
      placeholder="Cascadia Mono"
      maxLength={60}
      value={draft ?? value}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => event.key === 'Enter' && save()}
    />
  );
}

export function AppearanceSection() {
  const { userThemePreference, setUserThemePreference } = useTheme();
  const now = useAppearance();
  const set = (change: Partial<Appearance>) => void changeAppearance(change);

  return (
    <>
      <Rows>
        <Row title="Theme">
          <Choice
            label="Theme"
            value={userThemePreference}
            options={[
              { value: 'system', label: 'Like the computer', icon: 'monitor' },
              { value: 'light', label: 'Light', icon: 'sun' },
              { value: 'dark', label: 'Dark', icon: 'moon' },
            ]}
            onChange={setUserThemePreference}
          />
        </Row>
        <Row title="Contrast" help="More makes grey text and lines stand out.">
          <Choice
            label="Contrast"
            value={now.contrast}
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'more', label: 'More' },
            ]}
            onChange={(contrast) => set({ contrast })}
          />
        </Row>
        <Row title="Font of the app">
          <Pick
            label="Font of the app"
            value={now.font}
            options={[
              { value: 'brandy', label: 'Figtree' },
              { value: 'system', label: 'Font of the computer' },
              { value: 'clear', label: 'Verdana, easy to read' },
            ]}
            onChange={(font) => set({ font })}
          />
        </Row>
        <Row title="Size of everything">
          <Pick
            label="Size of everything"
            value={now.zoom}
            options={ZOOMS.map((value) => ({ value, label: `${value}%` }))}
            onChange={(zoom) => set({ zoom })}
          />
        </Row>
        <Row title="Motion" help="Less leaves out what slides and fades.">
          <Choice
            label="Motion"
            value={now.motion}
            options={[
              { value: 'system', label: 'Like the computer' },
              { value: 'less', label: 'Less' },
            ]}
            onChange={(motion) => set({ motion })}
          />
        </Row>
      </Rows>
      <Rows title="Chats">
        <Row title="Font of the answers">
          <Pick
            label="Font of the answers"
            value={now.answerFont}
            options={[
              { value: 'same', label: 'Same as the app' },
              { value: 'serif', label: 'Georgia, like a book' },
              { value: 'clear', label: 'Verdana, easy to read' },
              { value: 'mono', label: 'Font for code' },
            ]}
            onChange={(answerFont) => set({ answerFont })}
          />
        </Row>
        <Row title="Text size">
          <Pick
            label="Text size"
            value={now.textSize}
            options={inPixels(TEXT_SIZES)}
            onChange={(textSize) => set({ textSize })}
          />
        </Row>
        <Row title="Width of a chat">
          <Choice
            label="Width of a chat"
            value={now.width}
            options={[
              { value: 'narrow', label: 'Narrow' },
              { value: 'normal', label: 'Normal' },
              { value: 'wide', label: 'Wide' },
            ]}
            onChange={(width) => set({ width })}
          />
        </Row>
        <Row title="Go to the end when I send" help="Off keeps the page where you were reading.">
          <Toggle
            label="Go to the end when I send"
            on={now.jumpToEnd}
            onChange={(jumpToEnd) => set({ jumpToEnd })}
          />
        </Row>
      </Rows>
      <Rows title="Code">
        <Row title="Colors">
          <Choice
            label="Colors of code"
            value={now.codeTheme}
            options={[
              { value: 'brandy', label: 'Brandy' },
              { value: 'classic', label: 'Classic' },
              { value: 'quiet', label: 'Quiet' },
            ]}
            onChange={(codeTheme) => set({ codeTheme })}
          />
        </Row>
        <Row title="Font" help="The name of a font on this computer.">
          <CodeFont value={now.codeFont} />
        </Row>
        <Row title="Size">
          <Pick
            label="Size of code"
            value={now.codeSize}
            options={inPixels(CODE_SIZES)}
            onChange={(codeSize) => set({ codeSize })}
          />
        </Row>
        <Row title="Break long lines">
          <Toggle
            label="Break long lines"
            on={now.codeWraps}
            onChange={(codeWraps) => set({ codeWraps })}
          />
        </Row>
      </Rows>
      <CodeView code={SAMPLE} language="html" />
    </>
  );
}
