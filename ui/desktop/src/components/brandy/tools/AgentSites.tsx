import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { Icon, Toggle } from '../ui';
import { changeChrome, useChrome } from './chrome';

const api = () => window.electron.brandy.chrome;

const change = (what: () => Promise<void>) =>
  void changeChrome(what).catch((e) =>
    toastError({ title: 'Could not change this', msg: errorMessage(e, 'Try again.') })
  );

/** The websites where agents may work, in the Browser tab and in Chrome alike. */
export function AgentSites() {
  const state = useChrome();
  if (!state) return null;
  return (
    <>
      <ul className="b-setrows">
        <li>
          <div>
            <b>Ask before a new site</b>
            <p>Sending, publishing, buying and deleting follow your guardrails either way.</p>
          </div>
          <Toggle
            label="Ask before a new site"
            on={state.askFirst}
            onChange={(on) => change(() => api().askFirst(on))}
          />
        </li>
      </ul>
      {state.askFirst && state.sites.length > 0 && (
        <>
          <h3 className="b-h3">Sites you allowed</h3>
          <ul className="b-words b-cr-sites">
            {state.sites.map((site) => (
              <li key={site}>
                {site}
                <button
                  type="button"
                  aria-label={`Ask again for ${site}`}
                  title="Ask again"
                  onClick={() => change(() => api().forgetSite(site))}
                >
                  <Icon name="x" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
