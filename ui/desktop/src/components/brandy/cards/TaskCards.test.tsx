import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AutomationRow } from '../workflows/automationRows';
import type { Automation } from '../workflows/types';
import { TaskCards } from './TaskCards';

const now = vi.hoisted(() => ({ automations: [] as Automation[], paused: false }));
vi.mock('../workflows/store', async (original) => ({
  ...(await original<object>()),
  useStoresReady: () => true,
  useAutomations: () => now.automations,
}));
vi.mock('../workflows/automationRows', async (original) => ({
  ...(await original<object>()),
  useAutomationRows: () => ({
    rows: now.automations.map((automation) => ({
      automation,
      job: { id: automation.id, paused: now.paused },
    })) as AutomationRow[],
  }),
}));

const show = () =>
  render(
    <MemoryRouter>
      <TaskCards tasks={[{ id: 'ideas', title: 'Ideas', when: 'Mondays at 9', agent: '' }]} />
    </MemoryRouter>
  );

describe('TaskCards', () => {
  beforeEach(() => {
    now.paused = false;
    now.automations = [
      {
        id: 'ideas',
        name: 'Friday ideas',
        trigger: 'schedule',
        cron: '0 0 16 * * FRI',
        readOnly: false,
        inputs: {},
        createdAt: '',
      },
    ];
  });

  it('shows a schedule as it is now, not as it was made', () => {
    show();
    expect(screen.getByRole('button', { name: /Friday ideas.*Fridays at 4/ })).toBeEnabled();
  });

  it('says when it is paused', () => {
    now.paused = true;
    show();
    expect(screen.getByText('Paused')).toBeInTheDocument();
  });

  it('says when it is deleted', () => {
    now.automations = [];
    show();
    expect(screen.getByRole('button', { name: /Ideas.*Deleted/ })).toBeDisabled();
  });
});
