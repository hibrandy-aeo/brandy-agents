import type { LiveVoiceAvailabilityResponse_unstable } from '@aaif/goose-acp-client';
import { IconBtn } from './brandy/ui';
import { isLiveVoiceActive, type LiveVoicePhase } from '../liveVoice/useLiveVoice';

interface LiveVoiceButtonProps {
  availability: LiveVoiceAvailabilityResponse_unstable | null;
  composerEmpty: boolean;
  phase: LiveVoicePhase;
  muted: boolean;
  activeInAnotherSession: boolean;
  onStart: () => void;
  onStop: () => void;
  onToggleMute: () => void;
}

const LABELS: Record<LiveVoicePhase, string> = {
  idle: 'Talk with Brandy',
  connecting: 'Connecting. Click to stop',
  live: 'Stop talking',
  stopping: 'Stopping',
  error: 'That did not work. Try talking again',
};

/** A spoken conversation. It only shows where the model can do it. */
export function LiveVoiceButton({
  availability,
  composerEmpty,
  phase,
  muted,
  activeInAnotherSession,
  onStart,
  onStop,
  onToggleMute,
}: LiveVoiceButtonProps) {
  if (activeInAnotherSession) {
    return <IconBtn icon="talk" label="Go back to the chat you are talking in" onClick={onStart} />;
  }
  const active = isLiveVoiceActive(phase);
  if (!active && availability?.status !== 'ready') return null;

  return (
    <>
      {phase === 'live' && (
        <IconBtn
          icon={muted ? 'mute' : 'mic'}
          label={muted ? 'Turn your microphone on' : 'Turn your microphone off'}
          aria-pressed={muted}
          onClick={onToggleMute}
        />
      )}
      <IconBtn
        icon={active ? 'stop' : 'talk'}
        label={active || composerEmpty ? LABELS[phase] : 'Clear the message first to talk instead'}
        className={active ? 'b-hot' : undefined}
        disabled={active ? phase === 'stopping' : !composerEmpty}
        onClick={active ? onStop : onStart}
      />
    </>
  );
}
