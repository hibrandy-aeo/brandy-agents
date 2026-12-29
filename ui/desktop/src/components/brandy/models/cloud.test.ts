import { expect, it } from 'vitest';
import type { CloudState } from '../../../brandy/api';
import type { ProviderDetails } from '../../../types/providers';
import { asCloud, nextDate, usedLine } from './cloud';

const service = { name: 'brandy_cloud', metadata: { config_keys: [{}] } } as ProviderDetails;
const plan = {
  name: 'Lite',
  used: 12.4,
  startsAgain: '2027-01-04T12:00:00Z',
  ending: false,
  sideBySide: 2,
};
const now = {
  step: 'in',
  models: [{ id: 'brandy-smart', name: 'Brandy Smart', about: '', room: 9 }],
  plan,
} as CloudState;

it('only suggests a model to someone who has a plan', () => {
  expect(asCloud(service, now)).toMatchObject({
    is_configured: true,
    metadata: { default_model: 'brandy-smart' },
  });
  expect(asCloud(service, { ...now, plan: null })).toMatchObject({
    is_configured: true,
    metadata: { default_model: '' },
  });
  expect(asCloud(service, { ...now, step: 'connecting' }).is_configured).toBe(false);
});

it('says how much is used and what happens next', () => {
  expect(usedLine(plan)).toBe('12% of Lite used');
  expect(nextDate(plan)).toMatch(/^It starts again on .*4/);
  expect(nextDate({ ...plan, ending: true })).toMatch(/^The plan ends on .*4/);
});
