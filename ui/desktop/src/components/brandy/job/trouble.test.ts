import { describe, expect, it } from 'vitest';
import type { Message } from '../../../types/message';
import { finalDocument } from './documents';
import { plainReason, smallerModel, troubleOf, wasOvercome } from './trouble';
import { isAnswer } from './unanswered';

const says = (role: Message['role'], text: string): Message => ({
  role,
  content: [{ type: 'text', text }],
  created: 0,
  metadata: { userVisible: true, agentVisible: true },
});
const FULL = says(
  'assistant',
  "Context length exceeded: request (44400 tokens) exceeds the available context size (32768 tokens), try increasing it\n\nThe conversation is too long for the model's context window."
);
const ran = (error: string) =>
  says(
    'assistant',
    `Ran into this error: ${error}.\n\nPlease retry if you think this is a transient or recoverable error.`
  );
const hi = says('user', 'hi');

describe('what went wrong', () => {
  it('reads it out of the words of the engine', () => {
    expect(troubleOf(FULL)).toEqual({
      kind: 'room',
      details:
        'request (44400 tokens) exceeds the available context size (32768 tokens), try increasing it',
    });
    const cases: [string, Message][] = [
      [
        'line',
        says('assistant', 'Network error: timed out\n\nPlease resend your message to try again.'),
      ],
      ['key', ran('Authentication error: Authentication failed for https://api. Status: 401')],
      ['other', ran('Server error: Server error (503) at http://127.0.0.1/v1: Busy')],
      [
        'refused',
        says(
          'assistant',
          'The provider refused this request.\n\nNo.\n\nPlease start a new session to continue — resending this conversation is likely to be refused again.'
        ),
      ],
    ];
    for (const [kind, message] of cases) expect(troubleOf(message)?.kind).toBe(kind);
  });

  it('is not an answer', () => {
    expect(isAnswer(FULL)).toBe(false);
    expect(finalDocument([hi, FULL], 'hi')).toBeUndefined();
    const about = says(
      'assistant',
      'Context length exceeded: this error means that a job is full.'
    );
    expect(troubleOf(about)).toBeNull();
    expect(troubleOf(says('user', FULL.content[0].type === 'text' ? 'x' : ''))).toBeNull();
  });

  it('is told once, after the engine has stopped trying', () => {
    const twice = [hi, FULL, FULL, hi, FULL];
    const told = (busy: boolean) =>
      twice.flatMap((message, index) =>
        troubleOf(message) && !wasOvercome(twice, index, busy) ? [index] : []
      );
    expect(told(false)).toEqual([2, 4]);
    expect(told(true)).toEqual([2]);
  });

  it('uses the words of the service when they are plain', () => {
    expect(
      plainReason(
        'Request failed: Bad request (400): The model did not start. Close other large programs, or choose a smaller model. (Error: ended with 1)'
      )
    ).toBe('The model did not start. Close other large programs, or choose a smaller model.');
    expect(plainReason('Rate limit exceeded: You are over your limit for today')).toBe(
      'You are over your limit for today.'
    );
    expect(
      plainReason(
        'Server error: Server error (503 Service Unavailable) at http://127.0.0.1:1/v1: {"a":1}'
      )
    ).toBeNull();
    expect(plainReason('Server error: ')).toBeNull();
  });

  it('knows what a plan says from the mark or from the code', () => {
    const kind = (details: string) =>
      troubleOf(
        says(
          'assistant',
          `Ran into this error: ${details}.\n\nPlease retry if you think this is a transient or recoverable error.`
        )
      )?.kind;
    expect(kind('Authentication error: Limit reached. (ChatGPT: usage_limit_exceeded)')).toBe(
      'limit'
    );
    expect(kind('Responses API error: {"code":"subscription_sharing_usage_limit_exceeded"}')).toBe(
      'limit'
    );
    expect(kind('Authentication error: Sign in again (ChatGPT: ended)')).toBe('signedOut');
    expect(kind('Authentication error: Wrong key')).toBe('key');
    expect(kind('Execution error: Claude Code is not logged in')).toBe('claudeOut');
    expect(kind('Authentication error: Used up. (Brandy Cloud: allowance_used)')).toBe(
      'cloudUsedUp'
    );
    expect(kind('Authentication error: No plan. (Brandy Cloud: no_plan)')).toBe('cloudNoPlan');
    expect(kind('Server error: Paused. (Brandy Cloud: service_paused)')).toBe('cloud');
    expect(kind('Server error: Something else')).toBe('other');
    const full = 'Bad request (400): Qwen 3.5 9B needs about 8.2 GB. (This computer: no_room';
    expect(kind(`${full})`)).toBe('noRoom');
    expect(kind(`${full}, acme/Two-GGUF:Q4_K_M)`)).toBe('noRoom');
    expect(smallerModel(`${full}, acme/Two-GGUF:Q4_K_M)`)).toBe('acme/Two-GGUF:Q4_K_M');
    expect(smallerModel(`${full})`)).toBeUndefined();
    expect(kind('Server error: Stopped. (This computer: ran_low)')).toBe('ranLow');
  });
});
