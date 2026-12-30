import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import type { Computer } from '../../../brandy/api';
import { ChatState } from '../../../types/chatState';
import { LiveLine } from './LiveLine';

const web = vi.hoisted(() => ({ search: (_search: object) => {} }));
vi.hoisted(() =>
  Object.assign(window.electron, {
    platform: 'win32',
    brandy: { onWebSearch: (listener: typeof web.search) => ((web.search = listener), () => {}) },
  })
);

const GB = 2 ** 30;
const pc: Computer = {
  memory: 15.6 * GB,
  processor: 'AMD Ryzen 5 7500F',
  card: { id: 'Vulkan0', name: 'RTX 3050', memory: 8 * GB, free: 7.3 * GB, shared: false },
  canRun: true,
};
const local = vi.hoisted(() => ({ model: '', offCard: false, doing: 'reading' }));
const tryCard = vi.hoisted(() => vi.fn());
vi.mock('../models/computer', () => ({
  useComputer: () => pc,
  useLocalLive: () => ({ session: 'job', share: 0.1, ...local }),
  tryCard,
}));

afterEach(() => vi.useRealTimers());

it.each([
  ['prism-ml/Ternary-Bonsai-2.5-27B-GGUF:Q2_0', true],
  ['ornith-ai/Ornith-1.5-9B-GGUF:Q4_K_M', false],
])('points to a much faster model while %s reads: %s', (model, told) => {
  vi.useFakeTimers();
  local.model = model;
  render(<LiveLine sessionId="job" messages={[]} chatState={ChatState.Thinking} />, {
    wrapper: MemoryRouter,
  });
  expect(screen.queryByText('Change model')).toBeNull();
  act(() => void vi.advanceTimersByTime(20_000));
  expect(screen.queryByText('Change model') !== null).toBe(told);
  expect(/Ornith 1.5 9B would be about \d times faster/.test(document.body.textContent!)).toBe(
    told
  );
});

it('leaves out the model on this computer once the chat uses an online one', () => {
  render(<LiveLine sessionId="job" messages={[]} chatState={ChatState.Thinking} online />, {
    wrapper: MemoryRouter,
  });
  expect(screen.getByText('Thinking')).toBeInTheDocument();
});

it('says when the graphics card is not used, and tries it again', () => {
  vi.useFakeTimers();
  Object.assign(local, { model: 'prism-ml/Ternary-Bonsai-2.5-27B-GGUF:Q2_0', offCard: true });
  render(<LiveLine sessionId="job" messages={[]} chatState={ChatState.Thinking} />, {
    wrapper: MemoryRouter,
  });
  act(() => void vi.advanceTimersByTime(20_000));
  expect(document.body.textContent).toContain('it runs on the processor');
  expect(screen.queryByText('Change model')).toBeNull();
  screen.getByText('Try the graphics card again').click();
  expect(tryCard).toHaveBeenCalledWith(local.model);
  local.offCard = false;
});

it('explains a long wait while the model is read from the disk', () => {
  vi.useFakeTimers();
  Object.assign(local, { model: 'ornith-ai/Ornith-1.5-9B-GGUF:Q4_K_M', doing: 'waking' });
  render(<LiveLine sessionId="job" messages={[]} chatState={ChatState.Thinking} />, {
    wrapper: MemoryRouter,
  });
  act(() => void vi.advanceTimersByTime(20_000));
  expect(document.body.textContent).not.toContain('SSD');
  act(() => void vi.advanceTimersByTime(25_000));
  expect(document.body.textContent).toContain('from an SSD only seconds');
  local.doing = 'reading';
});

it('says what ChatGPT looks up in this job, and in no other', () => {
  render(<LiveLine sessionId="online" messages={[]} chatState={ChatState.Thinking} />, {
    wrapper: MemoryRouter,
  });
  const search = { id: '1', words: 'spring sale ideas', page: '', done: false };
  act(() => web.search({ ...search, session: 'another' }));
  expect(screen.queryByText(/Searching/)).toBeNull();
  act(() => web.search({ ...search, session: 'online' }));
  expect(screen.getByText('Searching the web for “spring sale ideas”')).toBeTruthy();
  act(() => web.search({ ...search, session: 'online', page: 'https://www.example.com/a' }));
  expect(screen.getByText('Reading example.com')).toBeTruthy();
  act(() => web.search({ ...search, session: 'online', done: true }));
  expect(screen.queryByText(/Reading|Searching/)).toBeNull();
});
