import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAcpClient } from '../acpConnection';
import { rememberThinking, setThinking, useThinking } from '../thinking';

vi.mock('../acpConnection', () => ({ getAcpClient: vi.fn() }));

const options = (currentValue: string) => [
  { id: 'model', currentValue: 'x', options: [] },
  {
    id: 'thinking_effort',
    currentValue,
    options: [
      { value: 'low', name: 'low' },
      { value: 'high', name: 'high' },
    ],
  },
];

describe('thinking levels', () => {
  beforeEach(() => vi.clearAllMocks());

  it('follows what the engine says about a chat', () => {
    const { result } = renderHook(() => useThinking('one'));
    expect(result.current).toBeNull();
    act(() => rememberThinking('one', options('low')));
    expect(result.current?.level).toBe('low');
    act(() => rememberThinking('two', options('high')));
    expect(result.current?.level).toBe('low');
    act(() => rememberThinking('one', [{ id: 'model' }]));
    expect(result.current?.levels).toHaveLength(2);
  });

  it('changes the level of one chat', async () => {
    const request = vi.fn().mockResolvedValue({ configOptions: options('high') });
    vi.mocked(getAcpClient).mockResolvedValue({
      connection: { agent: { request } },
    } as unknown as Awaited<ReturnType<typeof getAcpClient>>);
    const { result } = renderHook(() => useThinking('three'));
    await act(() => setThinking('three', 'high'));
    expect(request.mock.calls[0][1]).toEqual({
      sessionId: 'three',
      configId: 'thinking_effort',
      value: 'high',
    });
    expect(result.current?.level).toBe('high');
  });
});
