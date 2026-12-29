import { describe, expect, it } from 'vitest';
import type { Message } from '../../../types/message';
import { fromLead } from '../threads/role';
import { lastAnswer } from './retry';

const says = (
  id: string,
  role: 'user' | 'assistant',
  text: string,
  userVisible = true
): Message => ({
  id,
  role,
  created: 0,
  content: [{ type: 'text', text }],
  metadata: { userVisible, agentVisible: true },
});

describe('lastAnswer', () => {
  it('pairs the last answer with the last thing the user wrote', () => {
    const answer = lastAnswer([
      says('1', 'user', 'Name three teas'),
      says('2', 'assistant', 'Assam, Darjeeling, Ceylon'),
      says('3', 'user', 'hidden note', false),
      says('4', 'assistant', 'Done'),
    ]);
    expect(answer).toMatchObject({ id: '4', ask: { id: '1' } });
  });

  it('has nothing to repeat when Brandy gave the job', () => {
    const answer = lastAnswer([
      says('1', 'user', fromLead('Write the plan')),
      says('2', 'assistant', 'Here it is'),
    ]);
    expect(answer).toEqual({ id: '2', ask: undefined });
  });

  it('waits for an answer', () => {
    expect(lastAnswer([says('1', 'user', 'Hello')])).toBeNull();
    expect(lastAnswer([])).toBeNull();
  });
});
