import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstalledPlugin } from '../../../brandy/api';
import { PluginPage } from './PluginPage';

const config = vi.hoisted(() => ({
  extensionsList: [{ name: 'Tea Shop', enabled: true }],
  read: vi.fn(async () => ({ 'tea-kit': { enabled: true }, other: { enabled: true } })),
  upsert: vi.fn(async () => {}),
}));
vi.mock('../../ConfigContext', () => ({ useConfig: () => config }));
vi.mock('../tools/ConnectSheet', () => ({
  ConnectSheet: ({ item }: { item: { name: string } }) => <p>Connecting {item.name}</p>,
}));

const kit: InstalledPlugin = {
  name: 'tea-kit',
  description: 'All about tea',
  version: '1.0.0',
  source: 'https://github.com/jo/tea-kit',
  author: 'Jo',
  homepage: '',
  skills: [{ name: 'steep', description: 'How to steep' }],
  commands: [],
  agents: [],
  servers: [
    { name: 'Tea Shop', type: 'http', url: 'https://shop.example.com/mcp' },
    { name: 'Tea News', type: 'http', url: 'https://news.example.com/mcp' },
    { name: 'Kettle', type: 'program', command: 'npx', args: ['kettle'] },
  ],
  hasHooks: true,
  own: false,
  addedAt: '2026-12-01T10:00:00.000Z',
};
const remove = vi.fn(async () => {});

beforeEach(() => {
  vi.clearAllMocks();
  window.electron.brandy.plugins = {
    ...window.electron.brandy.plugins,
    list: async () => [kit],
    remove,
  };
  render(
    <MemoryRouter initialEntries={['/plugins/plugin/tea-kit']}>
      <Routes>
        <Route path="/plugins/plugin/:name" element={<PluginPage />} />
        <Route path="/plugins" element={<p>All plugins</p>} />
      </Routes>
    </MemoryRouter>
  );
});

describe('the page of a plugin', () => {
  it('offers what it brings and is not connected yet', async () => {
    await screen.findByText('Tea Shop');
    const [news] = screen.getAllByRole('button', { name: 'Connect' });
    await userEvent.click(news);
    expect(screen.getByText('Connecting Tea News')).toBeInTheDocument();
  });

  it('says what it can reach and what was left out', async () => {
    expect(
      await screen.findByText(/shop\.example\.com and news\.example\.com, once connected/)
    ).toBeInTheDocument();
    expect(screen.getByText(/Kettle runs a program on this computer/)).toBeInTheDocument();
    expect(screen.getByText(/They were left out/)).toBeInTheDocument();
  });

  it('leaves nothing in the settings of the engine when it goes', async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'More for tea-kit' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Remove' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove plugin' }));
    await waitFor(() =>
      expect(config.upsert).toHaveBeenCalledWith('plugins', { other: { enabled: true } }, false)
    );
    expect(remove).toHaveBeenCalledWith('tea-kit');
    expect(await screen.findByText('All plugins')).toBeInTheDocument();
  });
});
