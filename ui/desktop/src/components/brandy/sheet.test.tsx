import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Sheet } from './ui';

function Page({ open }: { open: boolean }) {
  return (
    <>
      <button>Add</button>
      <textarea aria-label="Message" />
      {open && (
        <Sheet label="Pick" onClose={() => {}}>
          <button>Whole screen</button>
        </Sheet>
      )}
    </>
  );
}

describe('the keyboard after a sheet closes', () => {
  it('is back at the button that opened it', () => {
    const { rerender } = render(<Page open={false} />);
    screen.getByText('Add').focus();
    rerender(<Page open />);
    expect(screen.getByText('Whole screen')).toHaveFocus();
    rerender(<Page open={false} />);
    expect(screen.getByText('Add')).toHaveFocus();
  });

  it('stays in the message box when the choice put it there', () => {
    const { rerender } = render(<Page open={false} />);
    screen.getByText('Add').focus();
    rerender(<Page open />);
    screen.getByLabelText('Message').focus();
    rerender(<Page open={false} />);
    expect(screen.getByLabelText('Message')).toHaveFocus();
  });
});
