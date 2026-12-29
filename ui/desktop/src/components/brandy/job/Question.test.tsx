import type { RequestPermissionRequest } from '@agentclientprotocol/sdk/unstable';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { useAcpChatSessionSnapshot } from '../../../acp/chatSessionStore';
import { requestAcpPermission, resolveAcpPermissionRequest } from '../../../acp/permissionRequests';
import { IntlTestWrapper } from '../../../i18n/test-utils';
import { Question } from './Question';

const asks = (
  sessionId: string,
  toolCallId: string,
  tool: string,
  rawInput: Record<string, unknown>
): RequestPermissionRequest => ({
  sessionId,
  options: [
    { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
    { optionId: 'no', name: 'Reject', kind: 'reject_once' },
  ],
  toolCall: {
    toolCallId,
    title: tool,
    rawInput,
    _meta: { goose: { toolCall: { toolName: tool } } },
  },
});

function Chat({ sessionId }: { sessionId: string }) {
  const messages = useAcpChatSessionSnapshot(sessionId)?.messages ?? [];
  return <Question sessionId={sessionId} agent="Social Media Manager" messages={messages} />;
}

const show = (sessionId: string) =>
  render(<Chat sessionId={sessionId} />, { wrapper: IntlTestWrapper });

it('asks one thing after the other, with what the agent wants to do in full', async () => {
  show('chat-1');
  let first!: ReturnType<typeof requestAcpPermission>;
  let second!: ReturnType<typeof requestAcpPermission>;
  act(() => {
    first = requestAcpPermission(asks('chat-1', 'call-1', 'shell', { command: 'dir posts' }));
    second = requestAcpPermission(
      asks('chat-1', 'call-2', 'notion__create_page', { title: 'Plan' })
    );
  });
  expect(screen.getByRole('heading')).toHaveTextContent(
    'Social Media Manager wants to run a command on this computer'
  );
  expect(document.body).toHaveTextContent('dir posts');
  expect(screen.getByText('1 of 2 questions')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: 'Allow once' }));
  expect(await first).toEqual({ outcome: { outcome: 'selected', optionId: 'yes' } });
  expect(screen.getByRole('heading')).toHaveTextContent('in Notion');

  await userEvent.click(screen.getByRole('button', { name: 'Don’t' }));
  expect(await second).toEqual({ outcome: { outcome: 'selected', optionId: 'no' } });
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
});

it('stays out of other chats and goes away when the question is over', async () => {
  show('chat-2');
  act(() => void requestAcpPermission(asks('chat-3', 'call-3', 'shell', { command: 'dir' })));
  expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  expect(resolveAcpPermissionRequest('chat-3', 'call-3', 'old', 'allow_once')).toBe(false);
});
