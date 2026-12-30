import { useState } from 'react';
import { AppEvents } from '../../../constants/events';
import type { ShowThinking } from '../../../utils/settings';
import { openGuide } from '../guide';
import { HELP, writeToUs } from '../mail';
import { Btn, Choice, Toggle } from '../ui';
import { saveYourName, useYourName } from '../you';
import { Row, Rows } from './rows';
import { useAppSetting } from './useSetting';

function YourName() {
  const name = useYourName();
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="b-input b-short"
      aria-label="Your name"
      value={draft ?? name}
      maxLength={40}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft !== null) void saveYourName(draft.trim());
        setDraft(null);
      }}
    />
  );
}

export function GeneralSection() {
  const [cost, saveCost] = useAppSetting('showPricing');
  const [thinking, saveThinking] = useAppSetting('showThinking');

  return (
    <>
      <Rows>
        <Row title="Your name" help="Only for the greeting. It stays on this computer.">
          <YourName />
        </Row>
        <Row title="Show what the model was thinking" help="Above its answers, when it shares it.">
          <Choice
            label="Show what the model was thinking"
            value={thinking ?? 'collapsed'}
            options={
              [
                { value: 'always', label: 'Open' },
                { value: 'collapsed', label: 'Folded' },
                { value: 'never', label: 'Hidden' },
              ] satisfies { value: ShowThinking; label: string }[]
            }
            onChange={(value) =>
              void saveThinking(value).then(() =>
                window.dispatchEvent(new CustomEvent(AppEvents.SHOW_THINKING_CHANGED))
              )
            }
          />
        </Row>
        <Row
          title="Show what a chat costs"
          help="Behind the ring under the message box, for services that bill you."
        >
          <Toggle
            label="Show what a chat costs"
            on={cost ?? true}
            disabled={cost === null}
            onChange={(on) =>
              void saveCost(on).then(() =>
                window.dispatchEvent(new CustomEvent('showPricingChanged'))
              )
            }
          />
        </Row>
      </Rows>
      <Rows title="Help">
        <Row title="Guide" help="How to use Brandy Agents, step by step. Opens in your browser.">
          <Btn icon="book" onClick={openGuide}>
            Open the guide
          </Btn>
        </Row>
        <Row title="Something is wrong, or missing" help={`Write to ${HELP}. A person answers.`}>
          <Btn onClick={() => writeToUs()}>Report a problem</Btn>
          <Btn onClick={() => writeToUs('An idea')}>Send an idea</Btn>
        </Row>
        <Row
          title={`Version ${window.electron.getVersion()}`}
          help={
            <>
              Built on{' '}
              <button
                type="button"
                className="b-link"
                onClick={() =>
                  void window.electron.openExternal('https://github.com/aaif-goose/goose')
                }
              >
                Goose
              </button>
              , an open source project under the Apache 2.0 license.
            </>
          }
        >
          <Btn onClick={() => void window.electron.brandy.openOwnFolder('licenses')}>Licenses</Btn>
        </Row>
        <Row title="Your privacy" help="What stays on this computer, what goes out, and to whom.">
          <Btn onClick={() => void window.electron.brandy.openPrivacyNote()}>Privacy note</Btn>
        </Row>
      </Rows>
    </>
  );
}
