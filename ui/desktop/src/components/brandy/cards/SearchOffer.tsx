import { useCallback, useEffect, useState } from 'react';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import {
  WEB_SEARCH,
  WEB_SEARCH_ALLOWED,
  WEB_SEARCH_RULES,
  WEB_SEARCH_TERMS,
} from '../tools/webSearch';
import { Btn, Icon } from '../ui';

const Page = ({ url, children }: { url: string; children: string }) => (
  <button type="button" className="b-link" onClick={() => void window.electron.openExternal(url)}>
    {children}
  </button>
);

/** Asks once, before the first search word goes to the service that answers it. */
export function SearchOffer({
  why,
  busy,
  append,
}: {
  why: string;
  busy: boolean;
  append?: (text: string) => void;
}) {
  const { config, upsert } = useConfig();
  const [told, setTold] = useState(false);
  const [pressed, setPressed] = useState(false);
  const on = config[WEB_SEARCH_ALLOWED] === true;

  const goOn = useCallback(() => {
    setTold(true);
    append?.('Web search is on now. Go on with the job and use it.');
  }, [append]);

  useEffect(() => {
    if (!pressed || !on || busy) return;
    setPressed(false);
    goOn();
  }, [pressed, on, busy, goOn]);

  const turnOn = async () => {
    setPressed(true);
    try {
      await upsert(WEB_SEARCH_ALLOWED, true, false);
    } catch (e) {
      setPressed(false);
      toastError({ title: 'Web search is still off', msg: errorMessage(e, 'Try again.') });
    }
  };

  return (
    <section className="b-offer" aria-label="Can be turned on">
      <p>{why}</p>
      <ul>
        <li>
          <span className="b-mono" aria-hidden="true">
            <Icon name="search" />
          </span>
          <span className="b-thread-t">
            <b>{WEB_SEARCH}</b>
            <small>Free and without an account</small>
          </span>
          {on ? (
            <span className="b-is-on">
              <Icon name="check" className="b-s" />
              On
            </span>
          ) : (
            <Btn look="primary" disabled={pressed} onClick={() => void turnOn()}>
              Turn on
            </Btn>
          )}
        </li>
      </ul>
      <small>
        The search words go to You.com, which may use them to improve its service, so keep private
        and client details out. By turning it on you accept its{' '}
        <Page url={WEB_SEARCH_TERMS}>terms</Page> and{' '}
        <Page url={WEB_SEARCH_RULES}>rules of use</Page>.
      </small>
      {on && append && !told && !pressed && (
        <Btn look="primary" disabled={busy} onClick={goOn}>
          Go on with the job
        </Btn>
      )}
    </section>
  );
}
