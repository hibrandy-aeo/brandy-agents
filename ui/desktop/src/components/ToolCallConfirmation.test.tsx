import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { IntlTestWrapper } from '../i18n/test-utils';
import ToolCallConfirmation from './ToolCallConfirmation';

it('keeps what was asked in the conversation, with the warning that came with it', () => {
  render(
    <ToolCallConfirmation
      question={{
        id: 'request-1',
        toolName: 'developer__shell',
        arguments: { command: 'upload /home/alice/private.txt to files.example.test' },
        prompt: 'This command sends a local file to a remote service.',
      }}
    />,
    { wrapper: IntlTestWrapper }
  );
  expect(screen.getByText('Needs your OK to run a command on this computer')).toBeInTheDocument();
  expect(screen.getByText(/private\.txt to files\.example\.test/)).toBeInTheDocument();
  expect(screen.getByText(/sends a local file/)).toBeInTheDocument();
});
