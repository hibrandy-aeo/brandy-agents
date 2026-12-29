import { useState } from 'react';
import { addSessionExtension } from '../../../acp/session-extensions';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { nameToKey } from '../../settings/extensions/utils';
import { useHere } from '../space/here';
import { ChromeSheet } from '../tools/ChromeSheet';
import { CHROME, useChrome } from '../tools/chrome';
import { fromTool, toolNamed } from '../tools/connect';
import { ConnectSheet } from '../tools/ConnectSheet';
import { ToolLogo, toolLogo } from '../ToolLogo';
import { Btn, Icon } from '../ui';
import type { Offer } from './cards';

const listed = (names: string[]) => names.join(' and ');

/** What would help with this job and is not connected yet, with the button to connect it. */
export function OfferCard({
  offer,
  sessionId,
  busy,
  append,
}: {
  offer: Offer;
  sessionId: string;
  busy: boolean;
  append?: (text: string) => void;
}) {
  const { extensionsList } = useConfig();
  const chrome = useChrome();
  const { mainId } = useHere();
  const [connecting, setConnecting] = useState<string | null>(null);
  const [told, setTold] = useState(false);

  const entryOf = (name: string) =>
    extensionsList.find((entry) => entry.enabled && nameToKey(entry.name) === nameToKey(name));
  const isOn = (name: string) =>
    !!entryOf(name) && (nameToKey(name) !== CHROME || !!chrome?.browsers.length);

  const services = offer.services.flatMap((name) => {
    if (nameToKey(name) === CHROME) {
      const words = 'Agents work in your own Chrome, where you are signed in.';
      return [{ name, words, cost: false, picture: undefined }];
    }
    const tool = toolNamed(name);
    return tool
      ? [{ name, words: tool.words, cost: tool.access !== 'open', picture: toolLogo(tool) }]
      : [];
  });
  const ready = services.filter(({ name }) => isOn(name)).map(({ name }) => name);

  const goOn = async () => {
    setTold(true);
    try {
      // The main chat hands work on, and each new thread gets everything that is connected.
      if (sessionId !== mainId) {
        for (const name of ready) await addSessionExtension(sessionId, entryOf(name)!);
      }
      append?.(`${listed(ready)} is connected now. Go on with the job and use it.`);
    } catch (e) {
      setTold(false);
      toastError({
        title: 'Could not go on',
        msg: errorMessage(e, 'Start a new thread. It has the connection from the start.'),
      });
    }
  };

  if (services.length === 0) return null;
  const tool = connecting && nameToKey(connecting) !== CHROME ? toolNamed(connecting) : undefined;
  return (
    <section className="b-offer" aria-label="Can be connected">
      <p>{offer.why}</p>
      <ul>
        {services.map(({ name, words, cost, picture }) => (
          <li key={name}>
            <ToolLogo name={name} picture={picture} />
            <span className="b-thread-t">
              <b>{name}</b>
              <small>
                {words}
                {cost && ' You need an account there, which may cost money.'}
              </small>
            </span>
            {isOn(name) ? (
              <span className="b-is-on">
                <Icon name="check" className="b-s" />
                Connected
              </span>
            ) : (
              <Btn onClick={() => setConnecting(name)} aria-label={`Connect ${name}`}>
                Connect
              </Btn>
            )}
          </li>
        ))}
      </ul>
      {ready.length > 0 && append && !told && (
        <Btn look="primary" disabled={busy} onClick={() => void goOn()}>
          Go on with {listed(ready)}
        </Btn>
      )}
      {connecting && nameToKey(connecting) === CHROME && (
        <ChromeSheet onClose={() => setConnecting(null)} />
      )}
      {tool && <ConnectSheet item={fromTool(tool)} onClose={() => setConnecting(null)} />}
    </section>
  );
}
