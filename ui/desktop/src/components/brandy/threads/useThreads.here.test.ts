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

it('keeps the threads and the main chat from before the first brand', () => {
  const chats = { none: 'old-main', tea: 'new-main' };
  const tea = { id: 'tea', dir: '/work/tea' };
  const here = { places: [tea], brand: tea, place: tea, placeId: 'tea' };
  expect(seen({ ...here, chats })).toEqual(['old-main', 'old', 'new']);
  expect(seen({ places: [], placeId: 'none', chats })).not.toContain('old-main');
});

it('keeps the threads of a project out of its brand', () => {
  const tea = { id: 'tea', dir: '/work' };
  const spring = { id: 'spring', dir: '/work/spring' };
  const here = { places: [tea, spring], brand: tea, chats: { tea: 'new-main' } };
  sessions.push({ id: 'post', name: 'post', workingDir: '/work/spring' });
  expect(seen({ ...here, place: tea, placeId: 'tea' })).not.toContain('post');
  expect(seen({ ...here, place: spring, placeId: 'spring' })).toEqual(['post']);
});
