import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { OtherSkillsList } from './OtherSkillsList';
import type { Skill } from './skills';

const skills = (wanted: number[]): Skill[] =>
  Array.from({ length: 395 }, (_, index) => ({
    name: `skill-${index}`,
    description: 'Use when asked.',
    instructions: 'x',
    path: '',
    origin: 'other',
    wanted: wanted.includes(index),
  }));
const names = () => screen.getAllByRole('switch').map((it) => it.getAttribute('aria-label'));

it('starts with a few, and keeps what is turned on in sight', () => {
  const onWant = vi.fn();
  const list = (wanted: number[], searching = false) => (
    <OtherSkillsList
      skills={skills(wanted)}
      searching={searching}
      onOpen={vi.fn()}
      onWant={onWant}
    />
  );
  const { rerender } = render(list([200]));
  expect(names()).toHaveLength(7);
  expect(names()[0]).toBe('Let agents pick Skill 200');

  fireEvent.click(screen.getByLabelText('Let agents pick Skill 3'));
  expect(onWant).toHaveBeenCalledWith('skill-3', true);
  rerender(list([3, 200, 300]));
  expect(names()).toHaveLength(8);
  expect(names()[4]).toBe('Let agents pick Skill 3');

  fireEvent.click(screen.getByText('Show all 395'));
  expect(names()).toHaveLength(395);
});
