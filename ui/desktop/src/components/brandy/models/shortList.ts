import type { RecentModel } from '../../../utils/settings';
import { labelOf } from './labels';
import type { ModelGroup, Pick } from './modelList';
import type { Chosen } from './useChangeModel';

export interface Suggestion extends Pick {
  /** Where it runs. Missing while the lists of the services are still on their way. */
  service?: string;
}

const MOST = 6;

const same = (one: Chosen, other: Chosen) =>
  one.model === other.model && one.provider === other.provider;

/**
 * The few models worth a place in the menu: the one in use, the last ones used and what each
 * service recommends. They stay in the order of the services, so nothing jumps after a switch.
 */
export function shortList(
  groups: ModelGroup[],
  current: Chosen | null,
  recent: RecentModel[]
): Suggestion[] {
  const all = groups.flatMap((group) =>
    group.models.map((pick) => ({ ...pick, service: group.name }))
  );
  const used = current ? [current, ...recent] : recent;
  const useOf = (pick: Pick) => {
    const place = used.findIndex((chosen) => same(chosen, pick));
    return place === -1 ? used.length : place;
  };
  const kept = all
    .filter((pick, index) => {
      const firstOfGroup = all.findIndex(({ provider }) => provider === pick.provider) === index;
      return useOf(pick) < used.length || pick.recommended || firstOfGroup;
    })
    .sort((a, b) => useOf(a) - useOf(b))
    .slice(0, MOST);
  const list: Suggestion[] = all.filter((pick) => kept.includes(pick));
  if (current && !list.some((pick) => same(pick, current))) {
    list.unshift({
      ...current,
      label: labelOf(current.provider, current.model),
      reasoning: false,
      recommended: false,
    });
  }
  return list;
}
