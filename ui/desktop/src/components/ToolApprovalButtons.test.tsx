import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { IntlTestWrapper } from '../i18n/test-utils';
import ToolApprovalButtons from './ToolApprovalButtons';

it('says so when the agent no longer waits for an answer', async () => {
  render(<ToolApprovalButtons data={{ id: 'tool-call-over', sessionId: 'session-1' }} />, {
    wrapper: IntlTestWrapper,
  });
  await userEvent.click(screen.getByRole('button', { name: 'Allow once' }));
  expect(
    screen.getByText('This question is over. The agent has already moved on.')
  ).toBeInTheDocument();
});
