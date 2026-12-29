import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { SearchOffer } from './SearchOffer';

let config: Record<string, unknown>;
const upsert = vi.fn(async (key: string, value: unknown) => {
  config = { ...config, [key]: value };
});
vi.mock('../../ConfigContext', () => ({ useConfig: () => ({ config, upsert }) }));

const append = vi.fn();
const card = (busy: boolean) => <SearchOffer why="Needs the web." busy={busy} append={append} />;

beforeEach(() => {
  config = {};
  vi.clearAllMocks();
});

it('says where the search words go, and goes on with the job after one press', async () => {
  const { rerender } = render(card(false));
  expect(screen.getByText(/The search words go to You\.com/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
  await waitFor(() => expect(upsert).toHaveBeenCalledWith('BRANDY_WEB_SEARCH', true, false));
  rerender(card(false));
  expect(append).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Web search is on now'));
  rerender(card(false));
  expect(append).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Go on with the job' })).toBeNull();
});

it('lets the agent finish its answer before it goes on', async () => {
  const { rerender } = render(card(true));
  fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
  await waitFor(() => expect(upsert).toHaveBeenCalled());
  rerender(card(true));
  expect(append).not.toHaveBeenCalled();
  rerender(card(false));
  expect(append).toHaveBeenCalledTimes(1);
});

it('can go on when web search was turned on somewhere else', () => {
  config = { BRANDY_WEB_SEARCH: true };
  render(card(false));
  fireEvent.click(screen.getByRole('button', { name: 'Go on with the job' }));
  expect(append).toHaveBeenCalledTimes(1);
});
