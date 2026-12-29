import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { LiveVoiceButton } from './LiveVoiceButton';

const baseProps: ComponentProps<typeof LiveVoiceButton> = {
  availability: { status: 'ready', message: '' },
  composerEmpty: true,
  phase: 'idle',
  muted: false,
  activeInAnotherSession: false,
  onStart: vi.fn(),
  onStop: vi.fn(),
  onToggleMute: vi.fn(),
};
const show = (props: Partial<typeof baseProps> = {}) =>
  render(<LiveVoiceButton {...baseProps} {...props} />);
const button = (name: string) => screen.getByRole('button', { name });

describe('LiveVoiceButton', () => {
  it.each(['idle', 'error'] as const)('stays away while the model cannot do it (%s)', (phase) => {
    show({ availability: { status: 'unavailable', message: 'Live voice is disabled' }, phase });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('starts from an empty message box only', () => {
    const onStart = vi.fn();
    const { rerender } = show({ onStart });
    fireEvent.click(button('Talk with Brandy'));
    expect(onStart).toHaveBeenCalledOnce();

    rerender(<LiveVoiceButton {...baseProps} composerEmpty={false} />);
    expect(button('Clear the message first to talk instead')).toBeDisabled();
  });

  it('goes back to the job where someone is talking', () => {
    const onStart = vi.fn();
    show({ availability: null, composerEmpty: false, activeInAnotherSession: true, onStart });
    fireEvent.click(button('Go back to the chat you are talking in'));
    expect(onStart).toHaveBeenCalledOnce();
  });

  it('can be stopped while connecting and live, also while availability refreshes', () => {
    const onStop = vi.fn();
    const { rerender } = show({ availability: null, onStop, phase: 'connecting' });
    fireEvent.click(button('Connecting. Click to stop'));
    rerender(<LiveVoiceButton {...baseProps} availability={null} onStop={onStop} phase="live" />);
    fireEvent.click(button('Stop talking'));
    expect(onStop).toHaveBeenCalledTimes(2);

    rerender(<LiveVoiceButton {...baseProps} availability={null} phase="stopping" />);
    expect(button('Stopping')).toBeDisabled();
  });

  it('mutes the microphone while live', () => {
    const onToggleMute = vi.fn();
    const live = { availability: null, phase: 'live', onToggleMute } as const;
    const { rerender } = show(live);
    fireEvent.click(button('Turn your microphone off'));
    expect(onToggleMute).toHaveBeenCalledOnce();
    rerender(<LiveVoiceButton {...baseProps} {...live} muted />);
    expect(button('Turn your microphone on')).toBeInTheDocument();
  });
});
