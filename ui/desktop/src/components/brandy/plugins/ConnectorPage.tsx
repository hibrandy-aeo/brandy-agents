import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { errorMessage } from '../../../utils/conversionUtils';
import { useConfig } from '../../ConfigContext';
import { nameToKey } from '../../settings/extensions/utils';
import { connectionLogo, ToolLogo, toolLogo } from '../ToolLogo';
import { ConnectionSheet } from '../tools/ConnectionSheet';
import { ConnectSheet } from '../tools/ConnectSheet';
import {
  askForTools,
  fromTool,
  isConnection,
  toolNamed,
  type Connectable,
  type RemoteTool,
} from '../tools/connect';
import { TOOLS } from '../tools/catalog';
import { Reconnect, useSignedOut } from '../tools/signedOut';
import { Btn, Icon, IconBtn, Problem } from '../ui';
import { Detail, Fact } from './Detail';
import { addressOf, connectorPath, hostOf, promptsFor, siteOfTool, toolOf } from './facts';
import { Tiles } from './PluginsView';

const FIRST_TOOLS = 7;

function Address({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="b-address">
      <code>{text}</code>
      <IconBtn
        icon={copied ? 'check' : 'copy'}
        label={copied ? 'Copied' : 'Copy the address'}
        className="b-sm"
        onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
      />
    </span>
  );
}

export function ConnectorPage() {
  const { name = '' } = useParams();
  const navigate = useNavigate();
  const { extensionsList } = useConfig();
  const signedOut = useSignedOut();
  const entry = extensionsList.find(
    (extension) => isConnection(extension) && nameToKey(extension.name) === nameToKey(name)
  );
  const tool = toolNamed(name) ?? (entry && toolOf(entry));
  const [picked, setPicked] = useState<Connectable | null>(null);
  const [managing, setManaging] = useState(false);
  const [tools, setTools] = useState<RemoteTool[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState('');
  const [all, setAll] = useState(false);

  if (!tool && !entry) {
    return (
      <Detail title={name} logo={<ToolLogo name={name} />}>
        <p className="b-dim">This connector is not on the list any more.</p>
      </Detail>
    );
  }

  const title = entry?.name ?? tool!.name;
  const ended = !!entry && signedOut.includes(entry.name);
  const config = entry && addressOf(entry);
  const address = config || tool?.url || '';
  const program = entry?.type === 'stdio' && entry.cmd !== 'brandy-tools';
  const host = program ? '' : hostOf(address);
  const reached = tool?.through ? toolNamed(tool.through) : undefined;
  const words = tool?.words ?? entry?.description ?? '';
  const access = tool?.access ?? 'account';

  const look = async () => {
    if (!entry) return;
    setAsking(true);
    setProblem('');
    try {
      const { enabled: _enabled, configKey: _configKey, ...rest } = entry;
      setTools(await askForTools(rest));
    } catch (e) {
      window.electron.logInfo(`${title}: ${errorMessage(e, 'No answer.')}`);
      setProblem(
        `${title} did not answer. If you signed out there or changed the key, connect it again.`
      );
    }
    setAsking(false);
  };

  const related = tool
    ? TOOLS.filter(
        (other) => other.group === tool.group && other.name !== tool.name && !other.through
      ).slice(0, 4)
    : [];

  return (
    <Detail
      title={title}
      by={tool ? `By ${siteOfTool(reached ?? tool)}` : 'Added by you'}
      logo={<ToolLogo name={title} picture={entry ? connectionLogo(entry) : toolLogo(tool!)} />}
      words={words}
      actions={
        entry ? (
          <>
            {ended && <Reconnect entry={entry} />}
            <Btn icon="settings" onClick={() => setManaging(true)}>
              Manage
            </Btn>
          </>
        ) : (
          <Btn look="primary" onClick={() => setPicked(fromTool(tool!))}>
            Connect
          </Btn>
        )
      }
      aside={
        <>
          <Fact title="Safety and access">
            {program ? (
              <p>
                <Icon name="monitor" />
                Runs a program on this computer
              </p>
            ) : (
              <p>
                <Icon name="globe" />
                {tool?.url.includes('{site}') && !entry
                  ? 'Can send data to the address you enter'
                  : `Can send data to ${reached ? hostOf(reached.url) : host}`}
              </p>
            )}
            <p>
              <Icon name="shield" />
              Your guardrails and permissions apply to all of it
            </p>
          </Fact>
          <Fact title="Sign-in">
            {access === 'open'
              ? 'No account needed'
              : access === 'key'
                ? 'With a key, which stays on this computer'
                : 'On its own page in your browser'}
          </Fact>
          {tool && (
            <Fact title="Kind of work">
              <button
                type="button"
                className="b-tag"
                onClick={() => navigate('/plugins', { state: { query: tool.group } })}
              >
                {tool.group}
              </button>
            </Fact>
          )}
          {tool && (
            <Fact title="More info">
              <ul className="b-outlinks">
                <li>
                  <button
                    type="button"
                    onClick={() => void window.electron.openExternal(`https://${siteOfTool(tool)}`)}
                  >
                    Website
                  </button>
                </li>
                {tool.docs && (
                  <li>
                    <button
                      type="button"
                      onClick={() => void window.electron.openExternal(tool.docs!)}
                    >
                      Documentation
                    </button>
                  </li>
                )}
                {tool.key?.link && (
                  <li>
                    <button
                      type="button"
                      onClick={() => void window.electron.openExternal(tool.key!.link!)}
                    >
                      Where to find the key
                    </button>
                  </li>
                )}
              </ul>
            </Fact>
          )}
        </>
      }
    >
      <section>
        <h2 className="b-h2">Connector</h2>
        <div className="b-part">
          <div className="b-part-h">
            <b>{title}</b>
            <small className={entry?.enabled && !ended ? 'b-is-on' : undefined}>
              {!entry
                ? 'Not connected'
                : ended
                  ? 'Signed out'
                  : entry.enabled
                    ? 'Connected'
                    : 'Turned off'}
            </small>
            {!entry && <Btn onClick={() => setPicked(fromTool(tool!))}>Connect</Btn>}
          </div>
          <dl>
            <div>
              <dt>{program ? 'Command' : 'Address'}</dt>
              <dd>
                <Address text={address} />
              </dd>
            </div>
            <div>
              <dt>Tools</dt>
              <dd>
                {!entry ? (
                  'You see what it can do as soon as it is connected.'
                ) : problem ? (
                  <Problem onRetry={() => void look()}>{problem}</Problem>
                ) : tools ? (
                  <>
                    <ul className="b-toolnames">
                      {(all ? tools : tools.slice(0, FIRST_TOOLS)).map((one) => (
                        <li key={one.name} title={one.words}>
                          {one.name.replace(/[_-]+/g, ' ')}
                        </li>
                      ))}
                    </ul>
                    {tools.length > FIRST_TOOLS && !all && (
                      <button type="button" className="b-link" onClick={() => setAll(true)}>
                        Show all {tools.length}
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    className="b-link"
                    disabled={asking}
                    onClick={() => void look()}
                  >
                    {asking ? `Asking ${title}…` : 'Show what it can do'}
                  </button>
                )}
              </dd>
            </div>
          </dl>
        </div>
      </section>
      <section>
        <h2 className="b-h2">Try it</h2>
        <ul className="b-tries">
          {promptsFor(title, tool?.group).map((prompt) => (
            <li key={prompt}>
              <button
                type="button"
                onClick={() =>
                  entry
                    ? navigate('/pair', { state: { draft: prompt } })
                    : setPicked(fromTool(tool!))
                }
              >
                {prompt}
                <Icon name="right" />
              </button>
            </li>
          ))}
        </ul>
      </section>
      {related.length > 0 && (
        <section>
          <h2 className="b-h2">More for {tool!.group}</h2>
          <Tiles
            tiles={related.map((other) => ({
              key: other.name,
              name: other.name,
              words: other.words,
              by: `Connector, ${other.group}`,
              logo: toolLogo(other),
              open: () => navigate(connectorPath(other.name)),
              add: () => setPicked(fromTool(other)),
            }))}
          />
        </section>
      )}
      {picked && <ConnectSheet key={picked.name} item={picked} onClose={() => setPicked(null)} />}
      {managing && entry && <ConnectionSheet entry={entry} onClose={() => setManaging(false)} />}
    </Detail>
  );
}
