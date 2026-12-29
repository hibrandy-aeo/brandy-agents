import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { MissingTools } from '../MissingTools';

const renderToast = (names: string[]) =>
  render(
    <MemoryRouter>
      <MissingTools
        missing={names.map((name) => ({ name, success: false, error: 'Failed to connect' }))}
      />
    </MemoryRouter>
  );

describe('MissingTools', () => {
  it('names the one tool that is missing', () => {
    renderToast(['notion']);
    expect(screen.getByText('Notion did not start')).toBeInTheDocument();
    expect(screen.getByText('Copy error details')).toBeInTheDocument();
  });

  it('counts and lists several missing tools', () => {
    renderToast(['notion', 'buffer']);
    expect(screen.getByText('2 tools did not start')).toBeInTheDocument();
    expect(screen.getByText('Without them for now: Notion, Buffer.')).toBeInTheDocument();
  });
});
