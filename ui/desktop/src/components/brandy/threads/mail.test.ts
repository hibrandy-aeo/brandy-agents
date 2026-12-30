import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppEvents } from '../../../constants/events';
import { hasMail, sendMail, useMail } from './mail';

const letter = (msg: string) => ({ msg, images: [] });

describe('mail between chats', () => {
  it('opens the chat it goes to and waits until that chat has nothing to do', () => {
    const opened = vi.fn();
    window.addEventListener(AppEvents.ADD_ACTIVE_SESSION, opened);
    sendMail('a', letter('one'));
    sendMail('a', letter('two'));
    expect(opened).toHaveBeenCalledTimes(2);

    const submit = vi.fn();
    const { rerender } = renderHook(({ ready }) => useMail('a', ready, submit), {
      initialProps: { ready: false },
    });
    expect(submit).not.toHaveBeenCalled();
    expect(hasMail('a')).toBe(true);

    submit.mockImplementationOnce(() => rerender({ ready: false }));
    act(() => rerender({ ready: true }));
    expect(submit.mock.calls[0]).toEqual([letter('one')]);
    act(() => rerender({ ready: true }));
    expect(submit.mock.lastCall).toEqual([letter('two')]);
    expect(hasMail('a')).toBe(false);
  });

  it('drops the mail of a chat that is deleted, as the next one can get its id', () => {
    sendMail('d', letter('old'));
    window.dispatchEvent(
      new CustomEvent(AppEvents.SESSION_DELETED, { detail: { sessionId: 'd' } })
    );
    expect(hasMail('d')).toBe(false);
  });

  it('leaves the mail of other chats alone', () => {
    const submit = vi.fn();
    sendMail('b', letter('for b'));
    renderHook(() => useMail('c', true, submit));
    expect(submit).not.toHaveBeenCalled();
    expect(hasMail('b')).toBe(true);
  });
});
