import { suggestText } from '../space/ask';
import { Face, Icon } from '../ui';
import type { IconName } from '../marks';
import { BUDDY } from './role';

const STARTERS: { icon: IconName; label: string; text: string }[] = [
  {
    icon: 'bell',
    label: 'What needs me now?',
    text: 'What needs me now, and what should I do first?',
  },
  { icon: 'calendar', label: 'Plan my day', text: 'Help me plan my day. I have to get done: ' },
  { icon: 'check', label: 'Help me decide', text: 'Help me decide between ' },
  { icon: 'agents', label: 'Pass a job to Brandy', text: 'Pass this to Brandy: ' },
];

function hello(): string {
  const hour = new Date().getHours();
  if (hour < 5) return 'Still up?';
  if (hour < 12) return 'Good morning.';
  return hour < 18 ? 'Good afternoon.' : 'Good evening.';
}

/** Before the first message to Buddy. */
export function BuddyStart() {
  return (
    <div className="b-greet b-buddy-greet">
      <header>
        <Face agent={BUDDY} className="b-lg" />
        <h1 className="b-h1">{hello()} What’s on your mind?</h1>
      </header>
      <div className="b-starters">
        {STARTERS.map(({ icon, label, text }) => (
          <button key={label} type="button" onClick={() => suggestText(text)}>
            <Icon name={icon} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
