import type { NoticeKind } from '../../../utils/settings';
import { Btn, Toggle } from '../ui';
import { Row, Rows } from './rows';
import { useAppSetting } from './useSetting';

const KINDS: { kind: NoticeKind; title: string; help: string }[] = [
  {
    kind: 'needs',
    title: 'An agent needs you',
    help: 'It waits for your OK or for an answer, and stands still until then.',
  },
  { kind: 'done', title: 'A job is done', help: 'The answer in a chat or thread is ready.' },
  {
    kind: 'schedules',
    title: 'A schedule had a problem',
    help: 'It did not start, or stopped on the way.',
  },
  {
    kind: 'reminders',
    title: 'A reminder is due',
    help: 'Something you asked Brandy to remind you of.',
  },
  { kind: 'downloads', title: 'A model is downloaded', help: 'You can use it from then on.' },
];

export function NotificationsSection() {
  const [on, saveOn] = useAppSetting('enableNotifications');
  const [muted, saveMuted] = useAppSetting('mutedNotices');
  const [sound, saveSound] = useAppSetting('noticeSound');
  const off = !on || !muted;

  return (
    <>
      <Rows>
        <Row
          title="Show notifications"
          help="On your desktop, and only while you are in another window."
        >
          <Toggle
            label="Show notifications"
            on={on ?? true}
            disabled={on === null}
            onChange={(next) => void saveOn(next)}
          />
        </Row>
      </Rows>
      <div className={on === false ? 'b-dimmed' : undefined}>
        <Rows title="Tell me when">
          {KINDS.map(({ kind, title, help }) => (
            <Row key={kind} title={title} help={help}>
              <Toggle
                label={title}
                on={!muted?.includes(kind)}
                disabled={off}
                onChange={(next) =>
                  void saveMuted(
                    next ? muted!.filter((one) => one !== kind) : [...(muted ?? []), kind]
                  )
                }
              />
            </Row>
          ))}
        </Rows>
        <Rows title="How">
          <Row title="Play a sound">
            <Toggle
              label="Play a sound"
              on={sound ?? true}
              disabled={off}
              onChange={(next) => void saveSound(next)}
            />
          </Row>
        </Rows>
      </div>
      <Rows title="Not seeing them?">
        <Row
          title="Your computer has its own switch"
          help="Look for Brandy Agents in the list, and check that “Do not disturb” is off."
        >
          <Btn onClick={() => void window.electron.openNotificationsSettings()}>
            Open the computer’s settings
          </Btn>
        </Row>
      </Rows>
    </>
  );
}
