import { beforeEach, describe, expect, it } from 'vitest';
import { labelOf } from './labels';
import { rememberLabels } from './labelStore';
import type { ModelGroup } from './modelList';
import { shortList } from './shortList';

const group = (id: string, models: string[], recommended = models[0]): ModelGroup => ({
  id,
  name: id.toUpperCase(),
  models: models.map((model) => ({
    provider: id,
    model,
    label: `Model ${model}`,
    reasoning: false,
    recommended: model === recommended,
  })),
});
const ids = (list: { model: string }[]) => list.map(({ model }) => model);

describe('shortList', () => {
  beforeEach(() => localStorage.clear());

  it('has the model in use, the last ones used and what each service recommends', () => {
    const groups = [group('one', ['a', 'b', 'c', 'd'], 'b'), group('two', ['x', 'y', 'z'])];
    const list = shortList(groups, { provider: 'one', model: 'd' }, [
      { provider: 'two', model: 'z' },
    ]);
    expect(ids(list)).toEqual(['a', 'b', 'd', 'x', 'z']);
    expect(list[0].service).toBe('ONE');
  });

  it('keeps what was used last when there is too much', () => {
    const groups = ['p', 'q', 'r', 's', 't', 'u', 'v'].map((id) => group(id, [`${id}1`]));
    const list = shortList(groups, { provider: 'v', model: 'v1' }, []);
    expect(list).toHaveLength(6);
    expect(ids(list)).toContain('v1');
  });

  it('puts a model that no list names in front', () => {
    const list = shortList([group('one', ['a'])], { provider: 'gone', model: 'old' }, []);
    expect(ids(list)).toEqual(['old', 'a']);
  });
});

describe('labelOf', () => {
  beforeEach(() => localStorage.clear());

  it('remembers how a service calls its models', () => {
    expect(labelOf('one', 'a')).toBe('a');
    rememberLabels([{ provider: 'one', model: 'a', label: 'Alpha' }]);
    expect(labelOf('one', 'a')).toBe('Alpha');
    expect(labelOf('two', 'a')).toBe('a');
  });
});
