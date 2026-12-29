import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { BrowserTab, SavedLogin } from '../../../brandy/api';
import { toastError, toastSuccess } from '../../../toasts';
import { cn } from '../../../utils';
import { hostOf, LoginSheet } from '../logins/LoginSheet';
import { MoreMenu } from '../menu';
import { threadPath } from '../space/chat';
import { useHere } from '../space/here';
import { Btn, Confirm, Icon, IconBtn } from '../ui';
import { askAbout, PROBLEMS, shortAddress, useBrowser } from './browser';
import { useRoom } from './useRoom';

const api = window.electron.brandy.browser;

const nameOf = ({ title, url }: BrowserTab) => title || shortAddress(url) || 'New tab';

function Tabs({ tabs, front }: { tabs: BrowserTab[]; front: number }) {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    bar.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [front, tabs.length]);
  return (
    <div ref={bar} className="b-br-tabs" role="tablist" aria-label="Browser tabs">
      {tabs.map((tab) => (
        <div key={tab.id} className={cn('b-br-tab', tab.id === front && 'b-on')}>
          <button
            type="button"
            role="tab"
            aria-selected={tab.id === front}
            title={tab.session ? `${nameOf(tab)}. Opened by an agent.` : nameOf(tab)}
            onClick={() => void api.move(tab.id, 'front')}
          >
            <TabMark tab={tab} />
            <span>{nameOf(tab)}</span>
          </button>
          <IconBtn
            icon="x"
            label={`Close ${nameOf(tab)}`}
            className="b-sm"
            onClick={() => void api.move(tab.id, 'close')}
          />
        </div>
      ))}
    </div>
  );
}

function TabMark({ tab }: { tab: BrowserTab }) {
  if (tab.working) return <i className="b-run-dots" aria-label="An agent works here" />;
  if (tab.icon) return <img src={tab.icon} alt="" />;
  return <Icon name={tab.session ? 'agents' : 'globe'} className="b-s" />;
}

function Address({ tab, focus }: { tab: BrowserTab; focus: number }) {
  const [typed, setTyped] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focus > 0 || !tab.url) input.current?.focus();
    // A new address in the same tab must not take the keys away from the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus, tab.id]);

  return (
    <form
      className="b-br-address"
      onSubmit={(event) => {
        event.preventDefault();
        if (typed?.trim()) void api.go(tab.id, typed);
        input.current?.blur();
      }}
    >
      <input
        ref={input}
        aria-label="Address or search"
        placeholder="Search or type an address"
        spellCheck={false}
        autoComplete="off"
        value={typed ?? shortAddress(tab.url)}
        onFocus={(event) => {
          setTyped(tab.url);
          const { target } = event;
          requestAnimationFrame(() => target.select());
        }}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={() => setTyped(null)}
        onKeyDown={(event) => event.key === 'Escape' && event.currentTarget.blur()}
      />
    </form>
  );
}

/** Fills in a saved login on its own site, or saves one for it. */
function KeyMenu({
  tab,
  saving,
  onSave,
}: {
  tab: BrowserTab;
  saving: boolean;
  onSave: () => void;
}) {
  const [logins, setLogins] = useState<SavedLogin[]>([]);
  const look = useCallback(() => void api.logins(tab.id).then(setLogins), [tab.id]);
  useEffect(look, [look, tab.url, saving]);

  const fillIn = async (login: SavedLogin) => {
    const filled = await api.fillIn(tab.id, login.id);
    if (filled === 'password' || filled === 'name') return;
    toastError({
      title: 'Nothing to fill in here',
      msg:
        filled === 'unclear'
          ? 'This page asks for a new password. Fill it in yourself.'
          : 'Open the page of this site where you sign in, then try again.',
    });
  };

  return (
    <MoreMenu
      label="Saved logins"
      onOpen={look}
      button={
        <IconBtn icon="key" label="Saved logins" className={cn(logins.length > 0 && 'b-br-has')} />
      }
      items={[
        ...logins.map((login) => ({
          icon: 'key' as const,
          label: `Fill in ${login.name}`,
          onSelect: () => void fillIn(login),
        })),
        {
          icon: 'plus' as const,
          label: 'Save a login for this site',
          apart: logins.length > 0,
          onSelect: onSave,
        },
      ]}
    />
  );
}

/** Who else is in this tab, and how to change that. */
function AgentLine({ tab }: { tab: BrowserTab }) {
  const navigate = useNavigate();
  const { mainId } = useHere();
  if (!tab.session && !tab.shared) return null;
  const words = tab.working
    ? 'An agent works here now'
    : tab.shared
      ? 'Agents can use this tab'
      : 'Opened by an agent';
  return (
    <p className="b-br-line" role="status">
      <Icon name="agents" className="b-s" />
      {words}
      <span className="b-grow" />
      {tab.session && tab.session !== mainId && (
        <button
          type="button"
          className="b-tlink"
          onClick={() => navigate(threadPath(tab.session!))}
        >
          Go to its chat
        </button>
      )}
      {tab.shared && (
        <button type="button" className="b-tlink" onClick={() => void api.share(tab.id, false)}>
          {tab.session ? 'Stop sharing' : 'Take it back'}
        </button>
      )}
    </p>
  );
}

function StartPage() {
  return (
    <div className="b-br-start">
      <h2 className="b-h2">A browser beside your chat</h2>
      <p>Sites remember that you signed in, until you clear the browser data.</p>
      <p>
        Agents open tabs of their own here. They ask before they work on a new site, and before they
        sign in with a login you saved.
      </p>
    </div>
  );
}

export function BrowserPanel() {
  const { tabs, front } = useBrowser();
  const tab = tabs.find(({ id }) => id === front);
  return tab ? <Shown key={tab.id} tabs={tabs} tab={tab} /> : null;
}

function Shown({ tabs, tab }: { tabs: BrowserTab[]; tab: BrowserTab }) {
  const room = useRef<HTMLDivElement>(null);
  const [focus, setFocus] = useState(0);
  const [window_, setWindow] = useState<'login' | 'clear' | null>(null);
  const picture = useRoom(room, tab.id, !!tab.url && !tab.problem);
  const problem = tab.problem && PROBLEMS[tab.problem];

  useEffect(
    () =>
      api.onWish((wish) => {
        if (wish.type === 'address') setFocus((times) => times + 1);
        else void askAbout(tab, wish.text);
      }),
    [tab]
  );

  const clear = async () => {
    setWindow(null);
    await api.clear();
    toastSuccess({ title: 'Browser data cleared', msg: 'You are signed out of every site here.' });
  };

  return (
    <>
      {tabs.length > 1 && <Tabs tabs={tabs} front={tab.id} />}
      <div className="b-panel-tools b-br-h">
        <IconBtn
          icon="back"
          label="Back"
          disabled={!tab.back}
          onClick={() => void api.move(tab.id, 'back')}
        />
        <IconBtn
          icon="back"
          label="Forward"
          className="b-br-forward"
          disabled={!tab.forward}
          onClick={() => void api.move(tab.id, 'forward')}
        />
        <IconBtn
          icon={tab.loading ? 'x' : 'refresh'}
          label={tab.loading ? 'Stop' : 'Reload'}
          disabled={!tab.url}
          onClick={() => void api.move(tab.id, tab.loading ? 'stop' : 'reload')}
        />
        <Address tab={tab} focus={focus} />
        {tab.url && (
          <KeyMenu tab={tab} saving={window_ === 'login'} onSave={() => setWindow('login')} />
        )}
        {tab.url && (
          <IconBtn icon="chat" label="Ask about this page" onClick={() => void askAbout(tab)} />
        )}
        <MoreMenu
          label="More for this browser"
          items={[
            { icon: 'plus', label: 'New tab', onSelect: () => void api.open() },
            ...(tab.url
              ? [
                  {
                    icon: 'agents' as const,
                    label: tab.shared ? 'Take this tab back' : 'Let agents use this tab',
                    onSelect: () => void api.share(tab.id, !tab.shared),
                  },
                  {
                    icon: 'out' as const,
                    label: 'Open in your usual browser',
                    onSelect: () => void window.electron.openExternal(tab.url),
                  },
                ]
              : []),
            {
              icon: 'bin',
              label: 'Clear browser data',
              apart: true,
              onSelect: () => setWindow('clear'),
            },
            { icon: 'x', label: 'Close tab', onSelect: () => void api.move(tab.id, 'close') },
          ]}
        />
      </div>
      <AgentLine tab={tab} />
      <div className={cn('b-br-load', tab.loading && 'b-on')} aria-hidden="true" />
      <div ref={room} className="b-br-room" role="group" aria-label={nameOf(tab)}>
        {picture && <img src={picture} alt="" />}
        {!tab.url && <StartPage />}
        {problem && (
          <div className="b-br-start" role="alert">
            <h2 className="b-h2">{problem.title}</h2>
            <p>{problem.text}</p>
            <Btn icon="refresh" onClick={() => void api.move(tab.id, 'reload')}>
              Load it again
            </Btn>
          </div>
        )}
      </div>
      {window_ === 'login' && (
        <LoginSheet
          login={null}
          forSite={new URL(tab.url).origin}
          onSaved={() =>
            toastSuccess({ title: 'Login saved', msg: `It works on ${hostOf(tab.url)} only.` })
          }
          onClose={() => setWindow(null)}
        />
      )}
      {window_ === 'clear' && (
        <Confirm
          title="Clear the browser data?"
          text="You are signed out of every site in this browser. Your saved logins stay."
          action="Clear data"
          onConfirm={() => void clear()}
          onClose={() => setWindow(null)}
        />
      )}
    </>
  );
}
