import { renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useHere } from '../space/here';
import { useThreads } from './useThreads';

const sessions = ['old-main', 'old', 'new-main', 'new'].map((id) => ({
  id,
  name: id,
  workingDir: '/work',
}));
vi.mock('../space/here', () => ({ useHere: vi.fn() }));
vi.mock('../asks', async (original) => ({ ...(await original<object>()), useAsks: () => [] }));
vi.mock('../workflows/automationRows', () => ({ useAutomationRows: () => ({ results: [] }) }));
vi.mock('./sessions', async (original) => ({
  ...(await original<object>()),
  useSessions: () => ({ items: sessions, error: null }),
}));
vi.mock('../workflows/store', async (original) => ({
  ...(await original<object>()),
  useThreadNotes: () => ({ old: { brand: 'none' }, new: { brand: 'tea' } }),
}));

const seen = (here: object) => {
  vi.mocked(useHere).mockReturnValue(here as ReturnType<typeof useHere>);
  return renderHook(() => useThreads()).result.current.threads.map(({ id }) => id);
};

it('keeps chats that belong to no brand apart from its threads', () => {
  const chats = { tea: 'new-main' };
  const tea = { id: 'tea', dir: '/work/tea' };
  const here = { places: [tea], brand: tea, place: tea, chats };
  expect(seen({ ...here, placeId: 'tea' })).toEqual(['new']);
  expect(seen({ ...here, placeId: 'none' })).toEqual(['old-main', 'old']);
});

it('keeps the threads of a project out of its brand', () => {
  const tea = { id: 'tea', dir: '/work' };
  const spring = { id: 'spring', dir: '/work/spring' };
  const here = { places: [tea, spring], brand: tea, chats: { tea: 'new-main' } };
  sessions.push({ id: 'post', name: 'post', workingDir: '/work/spring' });
  expect(seen({ ...here, place: tea, placeId: 'tea' })).not.toContain('post');
  expect(seen({ ...here, place: spring, placeId: 'spring' })).toEqual(['post']);
});
