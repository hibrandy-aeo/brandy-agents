import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isAnyBusy } from '../threads/status';
import { isRunning } from '../workflows/store';
import { closeOffer, countAnswer, useOffer } from './bonus';
import { BonusForm } from './BonusForm';
import { addPack } from './pack';

vi.mock('../threads/status', () => ({ isAnyBusy: vi.fn() }));
vi.mock('../workflows/store', () => ({ isRunning: vi.fn() }));
vi.mock('./pack', () => ({ IN_THE_PACK: '6 more workflows', addPack: vi.fn() }));
const { mailingList } = window.electron.brandy;

describe('the offer after a few answers', () => {
  const finish = () =>
    act(async () => {
      void countAnswer('a');
      await vi.advanceTimersByTimeAsync(6000);
    });

  beforeEach(() => {
    localStorage.clear();
    closeOffer();
    vi.useFakeTimers();
    vi.mocked(isAnyBusy).mockReturnValue(false);
    vi.mocked(isRunning).mockResolvedValue(false);
  });
  afterEach(() => vi.useRealTimers());

  it('comes once, and never in the middle of a job', async () => {
    const { result } = renderHook(useOffer);
    await finish();
    await finish();
    expect(result.current).toBe(false);

    vi.mocked(isRunning).mockResolvedValue(true);
    await finish();
    vi.mocked(isRunning).mockResolvedValue(false);
    vi.mocked(isAnyBusy).mockReturnValue(true);
    await finish();
    expect(result.current).toBe(false);

    vi.mocked(isAnyBusy).mockReturnValue(false);
    await finish();
    expect(result.current).toBe(true);

    act(closeOffer);
    await finish();
    expect(result.current).toBe(false);
  });

  it('leaves people alone who have the pack', async () => {
    vi.mocked(mailingList.email).mockResolvedValue('me@example.com');
    const { result } = renderHook(useOffer);
    for (let i = 0; i < 4; i++) await finish();
    expect(result.current).toBe(false);
    vi.mocked(mailingList.email).mockResolvedValue('');
  });
});

describe('the form', () => {
  const fill = () => {
    const onDone = vi.fn();
    render(<BonusForm onDone={onDone} />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'me@example.com' } });
    return onDone;
  };
  const send = () => fireEvent.click(screen.getByRole('button', { name: 'Get the bonus pack' }));

  it('takes no address without a yes to emails', async () => {
    const onDone = fill();
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    send();
    expect(await screen.findByText(/Tick the box/)).toBeInTheDocument();
    expect(mailingList.join).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox'));
    send();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mailingList.join).toHaveBeenCalledWith('me@example.com');
    expect(addPack).toHaveBeenCalledOnce();
  });

  it('adds nothing for a wrong address', async () => {
    vi.mocked(addPack).mockClear();
    vi.mocked(mailingList.join).mockRejectedValueOnce(new Error('Enter an email address.'));
    const onDone = fill();
    fireEvent.click(screen.getByRole('checkbox'));
    send();
    expect(await screen.findByText('Enter an email address.')).toBeInTheDocument();
    expect(addPack).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });
});
