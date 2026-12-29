import { describe, expect, it } from 'vitest';
import { firstNameFrom, greetingAt } from '../person';

describe('firstNameFrom', () => {
  it('takes the first name of the account', () => {
    expect(['ALI', 'maria.lopez', 'Jean Luc', 'McKenna', 'Zoë'].map(firstNameFrom)).toEqual([
      'Ali',
      'Maria',
      'Jean',
      'McKenna',
      'Zoë',
    ]);
  });

  it('greets nobody by the name of a computer', () => {
    expect(['user', 'Admin', 'DESKTOP-4F2', 'dell', 'pc01', 'j', ''].map(firstNameFrom)).toEqual(
      Array(7).fill('')
    );
  });
});

it('greets by the time of day', () => {
  expect([4, 5, 11, 12, 17, 18, 23].map(greetingAt)).toEqual([
    'Good evening',
    'Good morning',
    'Good morning',
    'Good afternoon',
    'Good afternoon',
    'Good evening',
    'Good evening',
  ]);
});
