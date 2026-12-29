import { readFileSync } from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IntlTestWrapper } from '../../../../i18n/test-utils';
import { Sheets } from './Sheets';
import { readWord } from './word';
import { WordPages } from './WordPages';
import { readWorkbook, shownNumber } from './workbook';

const file = (name: string) =>
  new Uint8Array(readFileSync(path.join(__dirname, '__fixtures__', name)));

describe('shownNumber', () => {
  it.each([
    [1250.5, '"$"#,##0.00', '$1,250.50'],
    [-3, '#,##0.00\\ "€"', '-3.00 €'],
    [0.125, '0.0%', '12.5%'],
    [1200000, '0.0,,"M"', '1.2M'],
    [0.1 + 0.2, 'General', '0.3'],
    [46023, 'd mmm yyyy', 'Jan 1, 2026'],
    [46023, '[$-409]mmmm\\ d\\,\\ yyyy;@', 'Jan 1, 2026'],
    [12, '0" days"', '12 days'],
    [12, '', '12'],
  ])('shows %s in the format %s', (value, format, text) => {
    expect(shownNumber(value, format)).toBe(text);
  });

  it('shows a time without a day', () => {
    expect(shownNumber(0.5625, 'hh:mm')).toMatch(/^1:30\sPM$/);
  });
});

describe('readWorkbook', () => {
  it('reads what Excel would show', async () => {
    const [plan, second, ...others] = await readWorkbook(file('plan.xlsx'), 200);
    expect(plan.name).toBe('Plan');
    expect(plan.rows).toEqual([
      ['Date', 'Post', 'Budget', 'Share', 'Ready'],
      ['Jan 5, 2026', 'Ümlaut & <tags>', '$1,250.50', '12.5%', 'TRUE'],
      ['', 'Second line\nin a cell', '$80.00', '', 'FALSE'],
    ]);
    expect(second.name).toBe('Many');
    expect(second).toMatchObject({ more: true });
    expect(second.rows).toHaveLength(200);
    // The third sheet is hidden.
    expect(others).toEqual([]);
  });

  it('refuses what is no Office file', async () => {
    await expect(readWorkbook(new TextEncoder().encode('no'), 5)).rejects.toThrow('Office');
  });
});

describe('readWord', () => {
  it('keeps headings, marks, links, lists and tables', async () => {
    const pieces = await readWord(file('brief.docx'));
    const text = pieces
      .map((piece) => ('markdown' in piece ? piece.markdown : 'PICTURE'))
      .join('\n\n');
    expect(text).toBe(
      [
        '# Launch brief',
        'Plain, **bold** and *italic* with 5 \\* 3 \\| 2.',
        '## Channels',
        '- LinkedIn\n- Email\n    - Weekly\n1. First\n2. Second',
        '| Post | Day |\n| --- | --- |\n| One<br>Two | Monday |',
        'PICTURE',
        'The end.',
      ].join('\n\n')
    );
  });
});

describe('in the app', () => {
  it('changes between the sheets of a file', async () => {
    render(<Sheets bytes={file('plan.xlsx')} onFail={vi.fn()} />);
    expect(await screen.findByText('$1,250.50')).toHaveClass('b-right');
    await userEvent.click(screen.getByRole('button', { name: 'Many' }));
    expect(screen.getByText('These are the first 200 rows.')).toBeInTheDocument();
  });

  it('shows a Word file', async () => {
    render(<WordPages bytes={file('brief.docx')} onFail={vi.fn()} />, { wrapper: IntlTestWrapper });
    expect(await screen.findByRole('heading', { name: 'Launch brief' })).toBeInTheDocument();
    expect(await screen.findByRole('cell', { name: /One\s*Two/ })).toBeInTheDocument();
  });

  it('says when it cannot show a file', async () => {
    const fail = vi.fn();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Sheets bytes={new Uint8Array(3)} onFail={fail} />);
    await vi.waitFor(() => expect(fail).toHaveBeenCalled());
  });
});
