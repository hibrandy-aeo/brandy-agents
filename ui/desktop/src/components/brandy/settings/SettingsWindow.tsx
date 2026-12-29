import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate, type Location } from 'react-router';
import { useFeatures } from '../../../contexts/FeaturesContext';
import {
  findSections,
  SETTINGS_SECTIONS,
  settingsSection,
  type SettingsSectionId,
} from '../../settings/sections';
import GuardrailsView from '../GuardrailsView';
import { Instructions } from '../Instructions';
import MemoryView from '../MemoryView';
import { LocalModels } from '../models/LocalModels';
import { ModelSheet } from '../models/ModelSheet';
import { BuiltInTab } from '../tools/BuiltInTab';
import { closeSheets, Icon, IconBtn, Page, Sheet } from '../ui';
import { useAccount } from '../account/account';
import { AccountSection } from './AccountSection';
import { AdvancedSection } from './AdvancedSection';
import { AppearanceSection } from './AppearanceSection';
import { BackupSection } from './BackupSection';
import type { Behind } from './behind';
import { CloudSection, Soon } from './CloudSection';
import { DesktopSection } from './DesktopSection';
import { EnvironmentsSection } from './EnvironmentsSection';
import { GeneralSection } from './GeneralSection';
import { KeyboardSection } from './KeyboardSection';
import { ModelSection } from './ModelSection';
import { NotificationsSection } from './NotificationsSection';
import { SecuritySection } from './SecuritySection';
import { UpdatesSection } from './UpdatesSection';
import { UsageSection } from '../usage/UsageSection';
import { VoiceSection } from './VoiceSection';

const ABOUT: Partial<Record<SettingsSectionId, string>> = {
  models: 'New chats start with this model. You can change it in every chat.',
  local: 'Free to use, and nothing you write leaves this computer.',
  instructions: 'About you and how you like your work. Every agent follows them in every chat.',
  cloud: 'Strong AI models for computers that are too small for them.',
  environments: 'Where your agents work, and the folders they may use without asking.',
  usage: 'What your agents used and made. Counted on this computer, and shown only to you.',
  keyboard: 'Click the keys to change them.',
  backup: 'All of it is on this computer. Take a copy, or delete it.',
  advanced: 'You can leave all of this as it is.',
};

/** Settings over whatever the user was looking at, which is still there on the way back. */
export function SettingsWindow({ location, behind }: { location: Location; behind: Behind }) {
  const navigate = useNavigate();
  const { localInference } = useFeatures();
  const [connecting, setConnecting] = useState(false);
  const [words, setWords] = useState('');
  const account = useAccount();
  const leaving = useRef(false);

  // A sheet with a link to the settings would stay on top of them.
  useLayoutEffect(closeSheets, []);

  const close = () => {
    // The way back takes a moment, and a second one would go too far.
    if (leaving.current || !window.location.hash.startsWith('#/settings')) return;
    leaving.current = true;
    const steps = behind.index - (window.history.state?.idx ?? 0);
    void (steps < 0 ? navigate(steps) : navigate(behind.location, { replace: true }));
  };

  const asked =
    new URLSearchParams(location.search).get('section') ??
    (location.state as { section?: string } | null)?.section;
  const isHere = (id: SettingsSectionId) => id !== 'local' || localInference;
  const wanted = settingsSection(asked);
  const current = SETTINGS_SECTIONS.find(({ id }) => id === wanted && isHere(id))!;
  const groups = findSections(words)
    .map((group) => group.filter(({ id }) => isHere(id)))
    .filter((group) => group.length > 0);
  const show = (id: SettingsSectionId) => {
    setConnecting(false);
    void navigate(`/settings?section=${id}`, { replace: true });
  };

  const content: Record<Exclude<SettingsSectionId, 'memory' | 'guardrails'>, ReactNode> = {
    general: <GeneralSection />,
    account: <AccountSection />,
    security: <SecuritySection />,
    appearance: <AppearanceSection />,
    notifications: <NotificationsSection />,
    instructions: <Instructions />,
    capabilities: <BuiltInTab />,
    cloud: <CloudSection />,
    usage: <UsageSection />,
    environments: <EnvironmentsSection />,
    desktop: <DesktopSection />,
    models: <ModelSection />,
    local: <LocalModels />,
    voice: <VoiceSection onConnect={() => setConnecting(true)} />,
    keyboard: <KeyboardSection />,
    backup: <BackupSection />,
    updates: <UpdatesSection />,
    advanced: <AdvancedSection />,
  };

  return (
    <Sheet label="Settings" size="window" onClose={close}>
      <header className="b-window-h">
        <h2>Settings</h2>
        <IconBtn icon="x" label="Close the settings" onClick={close} />
      </header>
      <div className="b-settings">
        <nav aria-label="Settings">
          <label className="b-searchbox">
            <Icon name="search" />
            <input
              data-first
              type="search"
              value={words}
              placeholder="Search"
              aria-label="Search the settings"
              onChange={(event) => setWords(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && groups.length > 0) show(groups[0][0].id);
              }}
            />
          </label>
          {groups.map((group) => (
            <ul key={group[0].id}>
              {group.map(({ id, label, icon, soon }) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-current={id === current.id ? 'page' : undefined}
                    onClick={() => show(id)}
                  >
                    <Icon name={icon} className="b-s" />
                    {label}
                    {(soon || (id === 'account' && account?.step === 'out' && !account.open)) && (
                      <Soon short />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          ))}
          {groups.length === 0 && <p className="b-dim">No setting is called that.</p>}
        </nav>
        {current.id === 'memory' && <MemoryView />}
        {current.id === 'guardrails' && <GuardrailsView />}
        {current.id !== 'memory' && current.id !== 'guardrails' && (
          <Page
            key={current.id}
            title={current.label}
            description={ABOUT[current.id]}
            className={current.id === 'local' ? 'b-models' : undefined}
          >
            {content[current.id]}
          </Page>
        )}
      </div>
      {connecting && (
        <ModelSheet
          start={{ at: 'services' }}
          current={null}
          onClose={() => setConnecting(false)}
        />
      )}
    </Sheet>
  );
}
