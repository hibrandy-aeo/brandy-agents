import { useState } from 'react';
import { madeBy, modelLogo, ToolLogo } from '../ToolLogo';
import { Btn, Icon, Logo } from '../ui';
import { LOCAL_PROVIDER } from '../modelNames';
import { CLOUD, openPage, useCloud } from './cloud';
import { useModelGroups, type ModelGroup, type Pick } from './modelList';
import type { Chosen } from './useChangeModel';

const FEW = 5;

const isCurrent = (pick: Pick, current: Chosen | null) =>
  pick.model === current?.model && pick.provider === current.provider;

/** The current model stays in view, also when it is far down a long list. */
function shortList(group: ModelGroup, current: Chosen | null): Pick[] {
  const few = group.models.slice(0, FEW);
  const mine = group.models.find((pick) => isCurrent(pick, current));
  return mine && !few.includes(mine) ? [mine, ...few.slice(0, FEW - 1)] : few;
}

const matching = ({ name, models }: ModelGroup, query: string) =>
  models.filter((pick) =>
    `${pick.label} ${pick.model} ${name}`.toLowerCase().includes(query.toLowerCase())
  );

function NeedsPlan() {
  const now = useCloud();
  return (
    <p className="b-none b-dim">
      Its models need a plan.{' '}
      <button type="button" className="b-link" onClick={() => now && openPage(now.plansPage)}>
        See the plans
      </button>
    </p>
  );
}

function Group({
  group,
  current,
  query,
  open,
  onOpen,
  onPick,
}: {
  group: ModelGroup;
  current: Chosen | null;
  query: string;
  open: boolean;
  onOpen: () => void;
  onPick: (pick: Pick) => void;
}) {
  const picks = query || open ? matching(group, query) : shortList(group, current);
  if (query && picks.length === 0) return null;
  return (
    <section>
      <h3 className="b-day-h">{group.name}</h3>
      {group.loading && <i className="b-run-dots" role="status" aria-label="Asking for models" />}
      {group.error && <p className="b-none b-dim">{group.name} did not answer.</p>}
      {group.needsPlan && <NeedsPlan />}
      <ul className="b-hits b-tall b-flat">
        {picks.map((pick) => (
          <li key={pick.model}>
            <button
              type="button"
              aria-current={isCurrent(pick, current)}
              onClick={() => onPick(pick)}
            >
              <ToolLogo name={pick.label} picture={madeBy(pick.model, group.id)} />
              <span>
                <b>{pick.label}</b>
                {pick.label !== pick.model && group.id !== LOCAL_PROVIDER && (
                  <small>{pick.about ?? pick.model}</small>
                )}
              </span>
              {isCurrent(pick, current) && <Icon name="check" />}
            </button>
          </li>
        ))}
      </ul>
      {!query && !open && group.models.length > picks.length && (
        <button type="button" className="b-link b-showall" onClick={onOpen}>
          Show all {group.models.length} from {group.name}
        </button>
      )}
    </section>
  );
}

/** All models that are ready, by where they run. A click picks one. */
export function ChooseModel({
  current,
  first,
  about,
  onSameAsBrandy,
  onPick,
  onAddService,
  onDownload,
}: {
  current: Chosen | null;
  /** The service that was just connected, which then comes first. */
  first?: string;
  /** What changes with a pick. */
  about: string;
  /** For an agent, which has no model of its own until the user gives it one. */
  onSameAsBrandy?: () => void;
  onPick: (pick: Pick, service: string) => void;
  onAddService: () => void;
  onDownload: () => void;
}) {
  const all = useModelGroups();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string[]>(first ? [first] : []);
  const groups = [
    ...all.filter((group) => group.id === first),
    ...all.filter((group) => group.id !== first),
  ];
  const words = query.trim();
  const exact = groups.some((group) =>
    group.models.some(({ model, label }) =>
      [model, label].some((name) => name.toLowerCase() === words.toLowerCase())
    )
  );
  const pickFirst = () => {
    const group = groups.find((one) => matching(one, words).length > 0);
    if (words && group) onPick(matching(group, words)[0], group.name);
  };
  const online = groups.filter(({ id }) => ![LOCAL_PROVIDER, CLOUD].includes(id));

  return (
    <>
      <h2 className="b-h2">Choose a model</h2>
      <p className="b-sheet-p">{about}</p>
      {groups.length > 0 && (
        <label className="b-searchbox">
          <Icon name="search" />
          <input
            data-first
            type="search"
            aria-label="Search models"
            placeholder="Search models"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && pickFirst()}
          />
        </label>
      )}
      <div className="b-sheet-scroll b-tallest">
        {onSameAsBrandy && !words && (
          <ul className="b-hits b-tall b-flat">
            <li>
              <button type="button" aria-current={!current} onClick={onSameAsBrandy}>
                <Logo />
                <span>
                  <b>Same as Brandy</b>
                  <small>The model of the main chat</small>
                </span>
                {!current && <Icon name="check" />}
              </button>
            </li>
          </ul>
        )}
        {groups.map((group) => (
          <Group
            key={group.id}
            group={group}
            current={current}
            query={words}
            open={open.includes(group.id)}
            onOpen={() => setOpen([...open, group.id])}
            onPick={(pick) => onPick(pick, group.name)}
          />
        ))}
        {groups.length === 0 && (
          <p className="b-none">
            No model is ready yet. Connect a service, or download a free model to this computer.
          </p>
        )}
        {words && !exact && online.length > 0 && (
          <section>
            <h3 className="b-day-h">Not in the list?</h3>
            <ul className="b-hits b-tall b-flat">
              {online.map((group) => (
                <li key={group.id}>
                  <button
                    type="button"
                    onClick={() =>
                      onPick(
                        {
                          provider: group.id,
                          model: words,
                          label: words,
                          reasoning: false,
                          recommended: false,
                        },
                        group.name
                      )
                    }
                  >
                    <ToolLogo name={group.name} picture={modelLogo(group.id)} />
                    <span>
                      Use “{words}” from {group.name}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <div className="b-act">
        <Btn icon="key" onClick={onAddService}>
          Connect a service
        </Btn>
        <Btn icon="download" onClick={onDownload}>
          Download a free model
        </Btn>
      </div>
    </>
  );
}
