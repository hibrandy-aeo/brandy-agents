import { describe, expect, it, vi } from 'vitest';
import type { Ask } from '../../../../brandy/api';
import type { ThreadItem } from '../../threads/useThreads';
import { briefOf } from '../BuddyHost';
import { checkInsOf } from '../checkIns';
import { buddyRole } from '../role';
import type { HandOff } from '../types';
import { listWork } from '../work';

vi.mock('../../threads/useThreads', () => ({ useEveryThread: vi.fn() }));

const thread = (id: string, group: ThreadItem['group'], providerId?: string) =>
  ({
    id,
    title: `Thread ${id}`,
    agent: 'Copywriter',
    group,
    line: 'Wants to run a command',
    placeId: 'acme',
    session: providerId ? { providerId } : undefined,
  }) as unknown as ThreadItem;
const passed = (state: HandOff['state']): HandOff => ({
  id: `hand-${state}`,
  text: 'Write three posts',
  files: [],
  place: 'acme',
  state,
  at: 1,
});
const places = [{ id: 'acme', name: 'Acme' }];
const on = { on: true, handOffs: [] };

describe('check-ins', () => {
  it('says nothing while Buddy is off', () => {
    const off = { on: false, handOffs: [passed('ask')] };
    expect(checkInsOf(off, [thread('1', 'waiting')], [], {}, places, [])).toEqual([]);
  });

  it('puts what needs the user first', () => {
    const all = checkInsOf(
      { on: true, handOffs: [passed('answered'), passed('sent'), passed('ask')] },
      [thread('1', 'review'), thread('2', 'waiting'), thread('3', 'working')],
      [],
      {},
      places,
      []
    );
    expect(all.map(({ id, kind }) => `${id} ${kind}`)).toEqual([
      'hand-ask need',
      '2 need',
      'hand-answered news',
      '1 ready',
    ]);
    expect(briefOf(all)).toBe('2 things need you, 1 is ready for review');
  });

  it('shows a question of a main chat with its brand', () => {
    const ask = { sessionId: 'lead', kind: 'system', source: 'developer', tool: 'shell' } as Ask;
    const [first] = checkInsOf(on, [], [ask], { acme: 'lead' }, places, []);
    expect(first).toMatchObject({ kind: 'need', title: 'Brandy, Acme', place: 'acme' });
  });

  it('speaks about a plan only when it is nearly used up', () => {
    const plan = (used: number) => ({ service: 'Claude', name: '5 hours', used });
    const all = (used: number) => checkInsOf(on, [], [], {}, places, [plan(used)]);
    expect(all(20)).toEqual([]);
    expect(all(97)[0].title).toBe('97% of your Claude plan is used');
  });
});

describe('what Buddy may see', () => {
  const threads = [
    thread('1', 'working', 'local'),
    thread('2', 'waiting', 'anthropic'),
    thread('3', 'working'),
    thread('4', 'resolved', 'anthropic'),
  ];

  it('hides from an online model what ran on this computer', () => {
    const told = listWork({ threads, places }, false);
    expect(told).toContain('Thread 2');
    expect(told).toContain('2 more');
    expect(told).not.toMatch(/Thread [134]/);
  });

  it('shows a model on this computer everything that is open', () => {
    expect(listWork({ threads, places }, true)).toMatch(/Thread 1[^]*Thread 2[^]*Thread 3/);
  });

  it('knows the notes and the brands', () => {
    const role = buddyRole([{ id: 'n', text: 'Likes short answers' }], places as never);
    expect(role).toContain('Likes short answers');
    expect(role).toContain('Acme');
  });
});
