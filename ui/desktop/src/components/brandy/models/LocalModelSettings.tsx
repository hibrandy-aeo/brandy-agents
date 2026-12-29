import { useEffect, useState } from 'react';
import type { LocalModelSettings as Settings } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import { modelName } from '../modelNames';
import { Btn, Field, Problem, Sheet, Toggle } from '../ui';
import { useComputer } from './computer';

const ROOMS: [number, string][] = [
  [8192, 'Very little, about 10 pages'],
  [16384, 'Little, about 20 pages'],
  [32768, 'Normal, about 40 pages'],
  [65536, 'A lot, about 80 pages'],
  [131072, 'Very much, about 160 pages'],
];

/** How one local model runs. The start values are right for almost everyone. */
export function LocalModelSettings({ id, onClose }: { id: string; onClose: () => void }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState('');
  const card = useComputer()?.card;
  const name = modelName(id);
  const { models } = window.electron.brandy;

  useEffect(() => {
    models.settings(id).then(setSettings, (e) => setError(errorMessage(e)));
  }, [id, models]);

  const save = async (next: Settings) => {
    try {
      await models.saveSettings(id, next);
      onClose();
    } catch (e) {
      setError(errorMessage(e, 'Try again.'));
    }
  };
  const set = (change: Partial<Settings>) => setSettings({ ...settings!, ...change });

  return (
    <Sheet label={`Settings of ${name}`} onClose={onClose}>
      <h2 className="b-h2">{name}</h2>
      <p className="b-sheet-p">
        Leave these as they are unless jobs stop halfway or your computer gets slow.
      </p>
      {error && <Problem>{error}</Problem>}
      {settings && (
        <form
          className="b-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(settings);
          }}
        >
          <Field
            label="How much it can keep in mind"
            help="More needs more memory. With less, long chats lose their start sooner."
          >
            <select
              className="b-input"
              value={settings.context ?? ''}
              onChange={(event) => set({ context: Number(event.target.value) || null })}
            >
              <option value="">What fits this computer</option>
              {ROOMS.map(([tokens, label]) => (
                <option key={tokens} value={tokens}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          {card && (
            <div className="b-setline">
              <span>
                Use the graphics {card.shared ? 'chip' : 'card'} ({card.name})
              </span>
              <Toggle
                label="Use the graphics card"
                on={settings.card ?? !card.shared}
                onChange={(on) => set({ card: on })}
              />
            </div>
          )}
          <div className="b-setline">
            <span>Think before it answers. Better on hard work, but slower.</span>
            <Toggle
              label="Think before it answers"
              on={settings.think}
              onChange={(think) => set({ think })}
            />
          </div>
          <div className="b-act">
            <Btn onClick={() => void save({ context: null, think: false, card: null })}>
              Use the start values
            </Btn>
            <span className="b-grow" />
            <Btn type="submit" look="primary">
              Save
            </Btn>
          </div>
        </form>
      )}
    </Sheet>
  );
}
