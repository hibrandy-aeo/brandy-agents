import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ActionRequired } from '../types/message';
import { IntlTestWrapper } from '../i18n/test-utils';
import ElicitationRequest from './ElicitationRequest';

const actionRequiredContent = {
  type: 'actionRequired',
  data: {
    actionType: 'elicitation',
    id: 'elicitation-1',
    message: 'Need more information',
    requested_schema: {
      type: 'object',
      properties: {},
    },
  },
} satisfies ActionRequired & { type: 'actionRequired' };

type ElicitationData = Extract<ActionRequired['data'], { actionType: 'elicitation' }>;

type SubmitElicitationResponse = (
  elicitationId: string,
  userData: Record<string, unknown> | null
) => Promise<boolean>;

function renderElicitationRequest(
  onSubmit: SubmitElicitationResponse,
  data: Partial<ElicitationData> = {},
  isCancelledMessage = false
) {
  return render(
    <ElicitationRequest
      isCancelledMessage={isCancelledMessage}
      isClicked={false}
      actionRequiredContent={{
        ...actionRequiredContent,
        data: { ...actionRequiredContent.data, ...data },
      }}
      onSubmit={onSubmit}
    />,
    { wrapper: IntlTestWrapper }
  );
}

describe('ElicitationRequest', () => {
  it('shows the requester separately from the form message and supports keyboard submission', async () => {
    const onSubmit = vi.fn<SubmitElicitationResponse>().mockResolvedValue(true);

    renderElicitationRequest(onSubmit, {
      requester: 'Calendar',
      message: 'Question from Issues',
      requested_schema: {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name'],
      },
    });

    const requester = screen.getByText('Question from');
    expect(requester).toHaveTextContent('Question from Calendar');
    expect(screen.getByText('Question from Issues')).toBeInTheDocument();

    await userEvent.type(screen.getByRole('textbox', { name: /name/i }), 'Ada{Enter}');

    expect(onSubmit).toHaveBeenCalledWith('elicitation-1', { name: 'Ada' });
    expect(await screen.findByText('Answered')).toBeInTheDocument();
    expect(screen.getByText('Question from')).toHaveTextContent('Question from Calendar');
  });

  it('keeps the unknown requester visible on a cancelled card', () => {
    renderElicitationRequest(vi.fn<SubmitElicitationResponse>(), {}, true);

    expect(screen.getByText('Question from')).toHaveTextContent('Question from an unknown tool');
    expect(screen.getByText('Not answered')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('keeps the requester visible when the form expires', () => {
    vi.useFakeTimers();
    try {
      renderElicitationRequest(vi.fn<SubmitElicitationResponse>(), { requester: 'Calendar' });

      act(() => vi.advanceTimersByTime(300_000));

      expect(screen.getByText('Question from')).toHaveTextContent('Question from Calendar');
      expect(screen.getByText(/Time ran out for this question/)).toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows submitted state when the response is accepted', async () => {
    const onSubmit = vi.fn<SubmitElicitationResponse>().mockResolvedValue(true);

    renderElicitationRequest(onSubmit);

    await userEvent.click(screen.getByRole('button', { name: 'Accept' }));

    expect(onSubmit).toHaveBeenCalledWith('elicitation-1', {});
    expect(await screen.findByText('Answered')).toBeInTheDocument();
  });

  it('shows submitted state while the response is pending', async () => {
    let resolveSubmission: (value: boolean) => void = () => {};
    const submission = new Promise<boolean>((resolve) => {
      resolveSubmission = resolve;
    });
    const onSubmit = vi.fn<SubmitElicitationResponse>().mockReturnValue(submission);

    renderElicitationRequest(onSubmit);

    await userEvent.click(screen.getByRole('button', { name: 'Accept' }));

    expect(screen.getByText('Answered')).toBeInTheDocument();

    await act(async () => {
      resolveSubmission(true);
      await submission;
    });
  });

  it('keeps the request actionable when no ACP request is pending', async () => {
    const onSubmit = vi.fn<SubmitElicitationResponse>().mockResolvedValue(false);

    renderElicitationRequest(onSubmit);

    await userEvent.click(screen.getByRole('button', { name: 'Accept' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This question is over. Ask the agent to try again.'
    );
    expect(screen.queryByText('Answered')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeEnabled();
  });

  it('asks for what is required first and says what is wrong next to the field', async () => {
    const onSubmit = vi.fn<SubmitElicitationResponse>().mockResolvedValue(true);

    renderElicitationRequest(onSubmit, {
      requested_schema: {
        type: 'object',
        properties: {
          note: { type: 'string', title: 'Note' },
          months: { type: 'integer', title: 'Months', minimum: 1, maximum: 12, default: 30 },
          report: { type: 'string', oneOf: [{ const: 'sales', title: 'Sales report' }] },
          parts: { type: 'array', items: { enum: ['Shop', 'Blog'] } },
        },
        required: ['report', 'months'],
      },
    });

    const months = screen.getByRole('spinbutton', { name: /Months/ });
    await userEvent.click(screen.getByRole('button', { name: 'Send answer' }));
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(onSubmit).not.toHaveBeenCalled();

    await userEvent.clear(months);
    await userEvent.type(months, '6');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: /Report/ }), 'Sales report');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Blog' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send answer' }));

    expect(onSubmit).toHaveBeenCalledWith('elicitation-1', {
      report: 'sales',
      months: 6,
      parts: ['Blog'],
    });
  });

  it('lets the user leave a question unanswered', async () => {
    const onSubmit = vi.fn<SubmitElicitationResponse>().mockResolvedValue(true);

    renderElicitationRequest(onSubmit);
    await userEvent.click(screen.getByRole('button', { name: 'Don’t answer' }));

    expect(onSubmit).toHaveBeenCalledWith('elicitation-1', null);
    expect(screen.getByText('Not answered')).toBeInTheDocument();
  });
});
