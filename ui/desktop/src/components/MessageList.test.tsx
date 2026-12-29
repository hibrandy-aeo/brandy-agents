import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { IpcRendererEvent } from 'electron';
import type { ImageData, InferenceMetadata, Message, MessageContent } from '../types/message';
import { IntlTestWrapper } from '../i18n/test-utils';
import MessageList from './MessageList';

const renderCounts = vi.hoisted(() => new Map<string, number>());
const messageUpdateCallbacks = vi.hoisted(
  () =>
    new Map<
      string,
      | ((
          messageId: string,
          newContent: string,
          editType: 'fork' | 'edit',
          retainedImages: ImageData[]
        ) => void)
      | undefined
    >()
);

vi.mock('./GooseMessage', () => ({
  default: ({ message, inWork }: { message: Message; inWork: boolean }) => {
    const id = message.id ?? 'missing-id';
    renderCounts.set(id, (renderCounts.get(id) ?? 0) + 1);
    return <div data-in-work={inWork}>{id}</div>;
  },
}));

vi.mock('./UserMessage', () => ({
  default: ({
    message,
    onMessageUpdate,
  }: {
    message: Message;
    onMessageUpdate?: (
      messageId: string,
      newContent: string,
      editType: 'fork' | 'edit',
      retainedImages: ImageData[]
    ) => void;
  }) => {
    const id = message.id ?? 'missing-id';
    renderCounts.set(id, (renderCounts.get(id) ?? 0) + 1);
    messageUpdateCallbacks.set(id, onMessageUpdate);
    return <div>{id}</div>;
  },
}));

const visibleMetadata: Message['metadata'] = { agentVisible: true, userVisible: true };
const append = vi.fn();
const isUserMessage = (message: Message) => message.role === 'user';

function message(id: string, role: Message['role'], content: MessageContent[]): Message {
  return { id, role, created: 1, content, metadata: visibleMetadata };
}

function cloneMessages(messages: Message[]): Message[] {
  return messages.map((item) => ({
    ...item,
    content: item.content.map((content) => ({ ...content })),
    metadata: { ...item.metadata },
  }));
}

function toolRequest(id: string, name = 'test_tool'): MessageContent {
  return {
    type: 'toolRequest',
    id,
    toolCall: {
      status: 'success',
      value: { name, arguments: {} },
    },
  };
}

function toolResponse(id: string, isError = false): MessageContent {
  return {
    type: 'toolResponse',
    id,
    toolResult: {
      status: 'success',
      value: { content: [{ type: 'text', text: 'complete' }], isError },
    },
  };
}

function renderList(messages: Message[]) {
  return render(
    <MessageList
      messages={messages}
      sessionId="test-session"
      append={append}
      isUserMessage={isUserMessage}
    />,
    { wrapper: IntlTestWrapper }
  );
}

beforeEach(() => {
  vi.mocked(window.electron.on).mockClear();
});

describe('MessageList render isolation', () => {
  beforeEach(() => {
    renderCounts.clear();
    messageUpdateCallbacks.clear();
    append.mockClear();
  });

  it('does not rerender historical rows from cloned equivalent messages', () => {
    const messages = [
      message('assistant-1', 'assistant', [{ type: 'text', text: 'First' }]),
      message('user-1', 'user', [{ type: 'text', text: 'Continue' }]),
      message('assistant-2', 'assistant', [{ type: 'text', text: 'Streaming' }]),
    ];
    const { rerender } = renderList(messages);

    rerender(
      <MessageList
        messages={cloneMessages(messages)}
        sessionId="test-session"
        append={append}
        isUserMessage={isUserMessage}
      />
    );

    expect(renderCounts).toEqual(
      new Map([
        ['assistant-1', 1],
        ['user-1', 1],
        ['assistant-2', 1],
      ])
    );

    const updatedMessages = cloneMessages(messages);
    updatedMessages[2].content = [{ type: 'text', text: 'Streaming update' }];
    rerender(
      <MessageList
        messages={updatedMessages}
        sessionId="test-session"
        append={append}
        isUserMessage={isUserMessage}
      />
    );

    expect(renderCounts).toEqual(
      new Map([
        ['assistant-1', 1],
        ['user-1', 1],
        ['assistant-2', 2],
      ])
    );
  });

  it('rerenders the matching request row when a tool response arrives', () => {
    const messages = [
      message('tool-request', 'assistant', [toolRequest('tool-1')]),
      message('unrelated', 'assistant', [{ type: 'text', text: 'Unrelated' }]),
      message('tool-response', 'user', []),
    ];
    const { rerender } = renderList(messages);
    const updatedMessages = cloneMessages(messages);
    updatedMessages[2].content = [toolResponse('tool-1')];

    rerender(
      <MessageList
        messages={updatedMessages}
        sessionId="test-session"
        append={append}
        isUserMessage={isUserMessage}
      />
    );

    expect(renderCounts.get('tool-request')).toBe(2);
    expect(renderCounts.get('unrelated')).toBe(1);
  });

  it('preserves the message update callback', () => {
    const onMessageUpdate = vi.fn();
    render(
      <MessageList
        messages={[message('user-1', 'user', [{ type: 'text', text: 'Original' }])]}
        sessionId="test-session"
        append={append}
        isUserMessage={isUserMessage}
        onMessageUpdate={onMessageUpdate}
      />,
      { wrapper: IntlTestWrapper }
    );
    const retainedImages: ImageData[] = [{ data: 'image', mimeType: 'image/png' }];

    messageUpdateCallbacks.get('user-1')?.('user-1', 'Updated', 'fork', retainedImages);

    expect(onMessageUpdate).toHaveBeenCalledWith('user-1', 'Updated', 'fork', retainedImages);
  });
});

describe('MessageList model change disclosure', () => {
  function assistantWithModel(id: string, inference: InferenceMetadata): Message {
    return {
      ...message(id, 'assistant', [{ type: 'text', text: id }]),
      metadata: { ...visibleMetadata, inference },
    };
  }

  it('names the requested models when the provider did not confirm them', () => {
    renderList([
      assistantWithModel('assistant-1', { provider: 'test', requestedModel: 'model-a' }),
      message('user-1', 'user', [{ type: 'text', text: 'Switch model' }]),
      assistantWithModel('assistant-2', { provider: 'test', requestedModel: 'model-b' }),
    ]);

    expect(screen.getByText('The model changed from model-a to model-b.')).toBeInTheDocument();
  });

  it('names the resolved model when there is one', () => {
    renderList([
      assistantWithModel('assistant-1', {
        provider: 'test',
        requestedModel: 'model-a',
        resolvedModel: 'model-a-2026-01-01',
      }),
      message('user-1', 'user', [{ type: 'text', text: 'Switch model' }]),
      assistantWithModel('assistant-2', { provider: 'test', requestedModel: 'model-b' }),
    ]);

    expect(
      screen.getByText('The model changed from model-a-2026-01-01 to model-b.')
    ).toBeInTheDocument();
  });

  it('does not report a change when only the resolved model is missing', () => {
    renderList([
      assistantWithModel('assistant-1', {
        provider: 'test',
        requestedModel: 'model-a',
        resolvedModel: 'model-a-2026-01-01',
      }),
      message('user-1', 'user', [{ type: 'text', text: 'Continue' }]),
      assistantWithModel('assistant-2', { provider: 'test', requestedModel: 'model-a' }),
      message('user-2', 'user', [{ type: 'text', text: 'Continue' }]),
      assistantWithModel('assistant-3', {
        provider: 'test',
        requestedModel: 'model-a',
        resolvedModel: 'model-a-2026-01-01',
      }),
    ]);

    expect(screen.queryByText(/The model changed/)).toBeNull();
  });

  it('compares a resolved model with the last resolved one after a reply without one', () => {
    renderList([
      assistantWithModel('assistant-1', {
        provider: 'test',
        requestedModel: 'model-a',
        resolvedModel: 'model-a-2026-01-01',
      }),
      message('user-1', 'user', [{ type: 'text', text: 'Continue' }]),
      assistantWithModel('assistant-2', { provider: 'test', requestedModel: 'model-a' }),
      message('user-2', 'user', [{ type: 'text', text: 'Continue' }]),
      assistantWithModel('assistant-3', {
        provider: 'test',
        requestedModel: 'model-a',
        resolvedModel: 'model-a-2026-02-01',
      }),
    ]);

    expect(
      screen.getByText('The model changed from model-a-2026-01-01 to model-a-2026-02-01.')
    ).toBeInTheDocument();
  });
});

describe('MessageList transcript window', () => {
  const renderWhole = async (transcript: Message[]) => {
    renderList(transcript);
    await act(() => new Promise((done) => setTimeout(done, 5)));
  };

  it('shows the newest messages first', () => {
    renderList(messages(100));

    expect(screen.queryByText('assistant-99')).not.toBeNull();
    expect(screen.queryByText('assistant-0')).toBeNull();
  });

  function messages(count: number): Message[] {
    return Array.from({ length: count }, (_, index) =>
      message(`assistant-${index}`, 'assistant', [{ type: 'text', text: `Message ${index}` }])
    );
  }

  it('renders the latest messages immediately and hides the middle', async () => {
    await renderWhole(messages(500));

    expect(screen.queryByText('assistant-0')).not.toBeNull();
    expect(screen.queryByText('assistant-19')).not.toBeNull();
    expect(screen.queryByText('assistant-20')).toBeNull();
    expect(screen.queryByText('assistant-299')).toBeNull();
    expect(screen.queryByText('assistant-300')).not.toBeNull();
    expect(screen.queryByText('assistant-499')).not.toBeNull();
    expect(screen.queryByText('280 messages hidden')).not.toBeNull();
  });

  it('counts and windows visible messages', async () => {
    const transcript = messages(300).map((item, index) =>
      index >= 100 && index < 160
        ? { ...item, metadata: { ...item.metadata, userVisible: false } }
        : item
    );

    await renderWhole(transcript);

    expect(screen.queryByText('assistant-20')).toBeNull();
    expect(screen.queryByText('assistant-39')).toBeNull();
    expect(screen.queryByText('assistant-40')).not.toBeNull();
    expect(screen.queryByText('assistant-100')).toBeNull();
    expect(screen.queryByText('20 messages hidden')).not.toBeNull();
  });

  it('renders the full conversation when requested', async () => {
    await renderWhole(messages(221));

    expect(screen.queryByText('assistant-20')).toBeNull();

    act(() => screen.getByRole('button', { name: 'Show all' }).click());

    expect(screen.queryByText('assistant-20')).not.toBeNull();
    expect(screen.queryByText(/message hidden/)).toBeNull();
  });

  it('renders the full conversation when search opens from the keyboard', async () => {
    await renderWhole(messages(221));

    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true })));

    expect(screen.queryByText('assistant-20')).not.toBeNull();
  });

  it('renders the full conversation when search opens from the menu', async () => {
    await renderWhole(messages(221));
    const findHandler = vi
      .mocked(window.electron.on)
      .mock.calls.find(([event]) => event === 'find-command')?.[1];

    act(() => findHandler?.({} as IpcRendererEvent));

    expect(screen.queryByText('assistant-20')).not.toBeNull();
  });

  it('uses the hidden messages when deriving row context', async () => {
    const transcript = messages(221).map((item, index) => ({
      ...item,
      metadata: {
        ...item.metadata,
        inference: {
          provider: 'test',
          requestedModel: 'test-model',
          resolvedModel: index < 20 ? 'old-model' : 'new-model',
        },
      },
    }));

    await renderWhole(transcript);

    expect(screen.queryByText('The model changed from old-model to new-model.')).toBeNull();
  });
});

describe('MessageList lines between messages', () => {
  const at = (id: string, role: Message['role'], date: Date) => ({
    ...message(id, role, [{ type: 'text', text: id }]),
    created: Math.floor(date.getTime() / 1000),
  });
  const now = new Date(2026, 11, 28, 15, 0);
  const before = (hours: number) => new Date(now.getTime() - hours * 3_600_000);

  beforeEach(() => vi.useFakeTimers({ now }));
  afterEach(() => vi.useRealTimers());

  it('names a day only where it changes', async () => {
    const { container } = renderList([
      at('old', 'user', before(24 * 7)),
      at('late', 'user', before(20)),
      at('answer', 'assistant', before(19.9)),
      at('today', 'user', before(1)),
    ]);
    expect([...container.querySelectorAll('.b-dayline')].map((line) => line.textContent)).toEqual([
      'Monday, December 21',
      'Yesterday',
      'Today',
    ]);
  });

  it('has no line in a chat of today', async () => {
    const { container } = renderList([at('today', 'user', before(1))]);
    expect(container.querySelector('.b-dayline')).toBeNull();
  });

  it('marks the first answer the user has not seen', () => {
    const { container } = render(
      <MessageList
        messages={[
          at('ask', 'user', before(3)),
          at('seen', 'assistant', before(2.9)),
          at('again', 'user', before(1)),
          at('unseen', 'assistant', before(0.9)),
          at('more', 'assistant', before(0.8)),
        ]}
        sessionId="test-session"
        isUserMessage={isUserMessage}
        newSince={before(1).getTime()}
      />,
      { wrapper: IntlTestWrapper }
    );
    const lines = container.querySelectorAll('.b-newline');
    expect(lines).toHaveLength(1);
    const next = lines[0].compareDocumentPosition(screen.getByText('unseen'));
    const last = lines[0].compareDocumentPosition(screen.getByText('again'));
    expect(next & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(last & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });
});

describe('MessageList steps of an agent', () => {
  const answer = message('answer', 'assistant', [{ type: 'text', text: 'Done' }]);
  const called = (id: string, calls: MessageContent[], answers: MessageContent[]) => [
    message(id, 'assistant', calls),
    message(`${id}-answers`, 'user', answers),
  ];
  const summary = (container: HTMLElement) => container.querySelector('summary')?.textContent;

  it('counts equal steps that one message asked for at once', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const { container } = renderList([
      ...called(
        'work',
        ids.map((id) => toolRequest(id)),
        ids.map((id) => toolResponse(id))
      ),
      answer,
    ]);
    expect(summary(container)).toBe('Test tool 5 times');
  });

  it('names a step that worked and how many more there were', async () => {
    const { container } = renderList([
      ...called('one', [toolRequest('a')], [toolResponse('a', true)]),
      ...called('two', [toolRequest('b', 'list_apps')], [toolResponse('b')]),
      ...called('three', [toolRequest('c')], [toolResponse('c')]),
      answer,
    ]);
    expect(summary(container)).toBe('Looked at your small apps and 2 more');
  });

  it('keeps a step in view that was stopped', async () => {
    const { container } = renderList([
      message('work', 'assistant', [toolRequest('a'), toolRequest('b'), toolRequest('c')]),
      message('next', 'user', [{ type: 'text', text: 'Go on' }]),
    ]);
    expect(summary(container)).toBeUndefined();
  });

  it('knows which steps still run', () => {
    render(
      <MessageList
        messages={[
          message('stopped', 'assistant', [toolRequest('a')]),
          message('ask', 'user', [{ type: 'text', text: 'Go on' }]),
          message('runs', 'assistant', [toolRequest('b'), toolRequest('c')]),
          message('first-answer', 'user', [toolResponse('b')]),
        ]}
        sessionId="test-session"
        isUserMessage={isUserMessage}
        isStreamingMessage
      />,
      { wrapper: IntlTestWrapper }
    );
    expect(screen.getByText('stopped')).toHaveAttribute('data-in-work', 'false');
    expect(screen.getByText('runs')).toHaveAttribute('data-in-work', 'true');
  });
});
