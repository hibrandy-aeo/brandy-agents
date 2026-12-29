import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IntlTestWrapper } from '../i18n/test-utils';
import type {
  NotificationEvent,
  ToolRequestMessageContent,
  ToolResponseMessageContent,
} from '../types/message';
import ToolCallWithResponse from './ToolCallWithResponse';

const toolRequest: ToolRequestMessageContent = {
  type: 'toolRequest',
  id: 'tool-1',
  toolCall: {
    status: 'success',
    value: {
      name: 'developer__shell',
      arguments: {
        command: 'build',
      },
    },
  },
};

const liveOutputNotification: NotificationEvent = {
  type: 'Notification',
  request_id: 'tool-1',
  message: {
    method: 'goose/live_output',
    params: {
      sequence: 1,
      chunks: [
        {
          stream: 'stdout',
          output: 'starting\n',
        },
        {
          stream: 'stderr',
          output: 'checking\n',
        },
      ],
      truncated: false,
    },
  },
};

const toolResponse: ToolResponseMessageContent = {
  type: 'toolResponse',
  id: 'tool-1',
  toolResult: {
    status: 'success',
    value: {
      content: [
        {
          type: 'text',
          text: 'final result',
        },
      ],
      isError: false,
    },
  },
};

const failedToolResponse: ToolResponseMessageContent = {
  type: 'toolResponse',
  id: 'tool-1',
  toolResult: {
    status: 'success',
    value: {
      content: [
        {
          type: 'text',
          text: 'this output is important',
        },
      ],
      isError: true,
    },
  },
};

function renderToolCall(response?: ToolResponseMessageContent) {
  return render(
    <ToolCallWithResponse
      isCancelledMessage={false}
      toolRequest={toolRequest}
      toolResponse={response}
      notifications={[liveOutputNotification]}
      isStreamingMessage={!response}
      isPendingApproval={false}
    />,
    { wrapper: IntlTestWrapper }
  );
}

describe('ToolCallWithResponse live output', () => {
  beforeEach(() => {
    vi.mocked(window.electron.getSetting).mockResolvedValue('detailed');
  });

  it('renders raw live output while running and replaces it with the final result', async () => {
    const { rerender } = renderToolCall();

    expect(screen.getByText(/starting/)).toHaveTextContent('starting checking');
    expect(screen.queryByText(/stdout|stderr/)).not.toBeInTheDocument();

    rerender(
      <ToolCallWithResponse
        isCancelledMessage={false}
        toolRequest={toolRequest}
        toolResponse={toolResponse}
        notifications={[liveOutputNotification]}
        isStreamingMessage={false}
        isPendingApproval={false}
      />
    );

    expect(screen.queryByText(/starting/)).not.toBeInTheDocument();
    expect(await screen.findByText('final result')).toBeInTheDocument();
  });

  it('says a step is done only once it is', () => {
    const { unmount } = renderToolCall();
    expect(screen.getByText('Run a command on this computer')).toBeInTheDocument();
    unmount();

    renderToolCall(toolResponse);
    expect(screen.getByText('Ran a command on this computer')).toBeInTheDocument();
  });

  it('says that a step was stopped when the chat ended without its answer', () => {
    render(
      <ToolCallWithResponse
        isCancelledMessage={false}
        toolRequest={toolRequest}
        isStreamingMessage={false}
        isPendingApproval={false}
      />,
      { wrapper: IntlTestWrapper }
    );
    expect(screen.getByText('Stopped: run a command on this computer')).toBeInTheDocument();
  });

  it('renders output from a failed tool call', async () => {
    renderToolCall(failedToolResponse);

    expect(await screen.findByText('this output is important')).toBeInTheDocument();
  });

  it('waits for an answer without a chevron that opens nothing', () => {
    render(
      <ToolCallWithResponse
        isCancelledMessage={false}
        toolRequest={{
          type: 'toolRequest',
          id: 'tool-1',
          toolCall: { status: 'success', value: { name: 'list_apps' } },
        }}
        isPendingApproval
      />,
      { wrapper: IntlTestWrapper }
    );
    expect(screen.getByText('Needs your OK to look at your small apps')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it.each([
    'The user has declined to run this tool. DO NOT attempt to call this tool again.',
    'Blocked by a hook: The user said no to this step. Do not try it again.',
  ])('says that the user stopped it: %s', (text) => {
    renderToolCall({
      type: 'toolResponse',
      id: 'tool-1',
      toolResult: {
        status: 'success',
        value: { content: [{ type: 'text', text }], isError: true },
      },
    });
    expect(
      screen.getByText('You did not let it run a command on this computer')
    ).toBeInTheDocument();
  });
});

describe('Code Mode execution history', () => {
  beforeEach(() => {
    vi.mocked(window.electron.getSetting).mockResolvedValue('concise');
  });
  it.each([
    'execute_javascript',
    'code_execution__execute_javascript',
    'execute_typescript',
    'code_execution__execute_typescript',
  ])('renders code and graph for %s', async (name) => {
    const user = userEvent.setup({ skipHover: true });
    render(
      <ToolCallWithResponse
        isCancelledMessage={false}
        toolRequest={{
          type: 'toolRequest',
          id: 'code-call',
          toolCall: {
            status: 'success',
            value: {
              name,
              arguments: {
                code: 'async function run() { return 42; }',
                tool_graph: [
                  { tool: 'example__inspect', description: 'Inspect example', depends_on: [] },
                ],
              },
            },
          },
        }}
        toolResponse={{ ...toolResponse, id: 'code-call' }}
        notifications={[]}
        isStreamingMessage={false}
        isPendingApproval={false}
      />,
      { wrapper: IntlTestWrapper }
    );
    await user.click(screen.getByRole('button', { name: 'Ran a small program' }));
    expect(screen.getByText('1. example__inspect: Inspect example')).toBeInTheDocument();
    await user.click(screen.getByText('Code'));
    expect(
      screen.getByText(
        (_, element) =>
          element?.tagName === 'CODE' &&
          element.textContent?.includes('async function run') === true
      )
    ).toBeInTheDocument();
  });
});
