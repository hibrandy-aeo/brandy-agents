import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ReportAnswerSheet } from './ReportAnswerSheet';
import { TalkProvider } from './talk';

const openExternal = vi.fn().mockResolvedValue('opened');
const onClose = vi.fn();
const mail = () => new URL(openExternal.mock.lastCall![0]).searchParams.get('body')!;

function open() {
  Object.assign(window.electron, { openExternal, getVersion: () => '0.5.5' });
  render(
    <TalkProvider provider="local" model="unsloth/Qwen3.5-9B-GGUF:Q4_K_M">
      <ReportAnswerSheet answer="The moon is made of cheese." onClose={onClose} />
    </TalkProvider>
  );
}

it('sends the reason and the model, but not the answer unless the user adds it', async () => {
  open();
  await userEvent.click(screen.getByRole('radio', { name: 'Harmful' }));
  await userEvent.type(screen.getByRole('textbox'), 'It is rock.');
  await userEvent.click(screen.getByRole('button', { name: 'Open the email' }));
  expect(mail()).toContain('Kind of problem: Harmful\n\nIt is rock.');
  expect(mail()).toContain('App version: 0.5.5');
  expect(mail()).toContain('AI model: Qwen 3.5 9B (local)');
  expect(mail()).not.toContain('cheese');
  expect(screen.getByText(/Your mail program should be open now/)).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
});

it('adds the answer when the user wants that', async () => {
  open();
  await userEvent.click(screen.getByRole('checkbox'));
  await userEvent.click(screen.getByRole('button', { name: 'Open the email' }));
  expect(mail()).toContain('The answer:\nThe moon is made of cheese.');
});

it('says what to copy when no mail program opens', async () => {
  open();
  openExternal.mockRejectedValueOnce(new Error('No application is associated'));
  await userEvent.click(screen.getByRole('button', { name: 'Open the email' }));
  expect(await screen.findByText(/No mail program opened/)).toBeInTheDocument();
  expect(screen.getByText('hello@brandilite.com')).toBeInTheDocument();
  expect(screen.getByText('Support Inquiry for Brandy Agents')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Copy the subject' })).toBeInTheDocument();
});
