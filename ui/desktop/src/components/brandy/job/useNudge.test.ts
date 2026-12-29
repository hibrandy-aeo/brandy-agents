import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChatState } from '../../../types/chatState';
import type { Message, MessageContent } from '../../../types/message';
import { endsUnanswered, mayNudge, NUDGE } from './unanswered';
import { useNudge } from './useNudge';

const message = (role: Message['role'], ...content: MessageContent[]): Message => ({
  role,
  content,
  created: 0,
  metadata: { userVisible: true, agentVisible: true },
});
const says = (text: string): MessageContent => ({ type: 'text', text });
const thinks: MessageContent = { type: 'thinking', thinking: 'I will use a skill.', signature: '' };

const asked = message('user', says('Write two posts'));
const onlyThought = message('assistant', thinks);

describe('endsUnanswered', () => {
  it('sees a job that ends in a thought', () => {
    expect(endsUnanswered([asked, onlyThought])).toBe(true);
  });

  it('sees through the words of the engine after it gave up', () => {
    const gaveUp = says(
      'The model finished thinking but did not produce an answer. Please resend your message to continue.'
    );
    expect(endsUnanswered([asked, message('assistant', gaveUp)])).toBe(true);
  });

  it('leaves answers, tool calls and full contexts alone', () => {
    const call: MessageContent = { type: 'toolRequest', id: '1', toolCall: {} };
    const full = message('assistant', thinks);
    full.metadata.outputTokenLimitReached = true;
    expect(endsUnanswered([asked, message('assistant', thinks, says('Here they are'))])).toBe(
      false
    );
    expect(endsUnanswered([asked, message('assistant', thinks, call)])).toBe(false);
    expect(endsUnanswered([asked, full])).toBe(false);
    expect(endsUnanswered([asked])).toBe(false);
  });
});

describe('useNudge', () => {
  const setup = (messages: Message[], from = ChatState.Streaming) => {
    const submit = vi.fn();
    const stop = vi.fn();
    const hook = renderHook(
      ({ chatState }) => useNudge({ messages, chatState, canNudge: true, submit, stop }),
      { initialProps: { chatState: from } }
    );
    return { submit, stop, ...hook };
  };

  it('asks the agent to go on when its job ends in a thought', () => {
    const { submit, rerender } = setup([asked, onlyThought]);
    rerender({ chatState: ChatState.Idle });
    expect(submit).toHaveBeenCalledExactlyOnceWith(NUDGE);
  });

  it('asks only once for each request', () => {
    const messages = [asked, onlyThought, message('user', says(NUDGE)), onlyThought];
    expect(mayNudge(messages)).toBe(false);
    const { submit, rerender, result } = setup(messages);
    rerender({ chatState: ChatState.Idle });
    expect(submit).not.toHaveBeenCalled();
    expect(result.current.unanswered).toBe(true);
  });

  it('does nothing after the user stopped the job', () => {
    const { submit, stop, rerender, result } = setup([asked, onlyThought]);
    result.current.stop();
    rerender({ chatState: ChatState.Idle });
    expect(stop).toHaveBeenCalledOnce();
    expect(submit).not.toHaveBeenCalled();
  });

  it('does nothing when an old job is opened', () => {
    const { submit, rerender } = setup([asked, onlyThought], ChatState.LoadingConversation);
    rerender({ chatState: ChatState.Idle });
    expect(submit).not.toHaveBeenCalled();
  });
});
