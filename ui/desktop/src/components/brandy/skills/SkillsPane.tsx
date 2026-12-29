import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { BuiltIn } from '../../../brandy/api';
import { toastError } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { MoreMenu, type MenuItem } from '../menu';
import { useRouteAsk } from '../routeAsk';
import { Btn, Confirm, IconBtn, Problem } from '../ui';
import { deleteSkill, isOurs, listSkills, OURS, skillWords, withSkill, type Skill } from './skills';
import { OtherSkillsList } from './OtherSkillsList';
import { SkillSheet } from './SkillSheet';
import { skillTitle } from './title';
import { useKept } from '../kept';

const names = new Intl.ListFormat('en', { type: 'conjunction' });

/** Every skill that agents know, on the Plugins page. */
export function SkillsPane({ query }: { query: string }) {
  const navigate = useNavigate();
  const [skills, setSkills] = useKept<Skill[] | null>('skills', null);
  const [builtIn, setBuiltIn] = useKept<BuiltIn[]>('built-in skills', []);
  const [error, setError] = useState('');
  const [open, setOpen] = useState('');
  const [asking, setAsking] = useState<{ skill: Skill; to: 'delete' | 'reset' } | null>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      const [list, states] = await Promise.all([
        listSkills(),
        window.electron.brandy.skills.builtIn(),
      ]);
      setSkills(list);
      setBuiltIn(states);
    } catch (e) {
      setError(errorMessage(e, 'Could not read your skills.'));
    }
  }, [setSkills, setBuiltIn]);
  useEffect(() => void load(), [load]);
  useRouteAsk<{ open?: string }>((ask) => {
    void load();
    if (ask.open) setOpen(ask.open);
  });

  const attempt = async (work: Promise<unknown>, title: string) => {
    try {
      await work;
      await load();
    } catch (e) {
      toastError({ title, msg: errorMessage(e, 'Try again.') });
    }
  };

  const restore = (which: string[]) =>
    attempt(window.electron.brandy.skills.restore(which), 'Could not bring the skill back');

  const actionsFor = (skill: Skill): MenuItem[] => {
    const own = skill.origin === 'mine' || skill.origin === 'ours';
    const changed = builtIn.some(({ name, state }) => name === skill.name && state === 'changed');
    return [
      ...(own
        ? [
            {
              icon: 'edit' as const,
              label: 'Edit',
              onSelect: () => navigate('/skills/edit', { state: { name: skill.name } }),
            },
          ]
        : []),
      {
        icon: 'copy',
        label: 'Make a copy',
        onSelect: () => navigate('/skills/edit', { state: { copyOf: skill.name } }),
      },
      ...(own
        ? [
            {
              icon: 'folder' as const,
              label: 'Show the file',
              onSelect: () =>
                void attempt(
                  window.electron.brandy.skills.reveal(skill.path),
                  'Could not show the file'
                ),
            },
          ]
        : []),
      ...(changed
        ? [
            {
              icon: 'history' as const,
              label: 'Go back to the original',
              onSelect: () => setAsking({ skill, to: 'reset' }),
            },
          ]
        : []),
      ...(own
        ? [
            {
              icon: 'bin' as const,
              label: 'Delete',
              onSelect: () => setAsking({ skill, to: 'delete' }),
            },
          ]
        : []),
    ];
  };

  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = (skills ?? []).filter((skill) =>
    words.every((word) =>
      `${skillTitle(skill.name)} ${skill.name} ${skill.description} ${skillWords(skill)}`
        .toLowerCase()
        .includes(word)
    )
  );
  const from = (origin: Skill['origin']) => shown.filter((skill) => skill.origin === origin);
  const missing = builtIn.filter(({ state, name }) => state === 'missing' && isOurs(name));
  const opened = skills?.find((skill) => skill.name === open);

  const list = (title: string, some: Skill[]) =>
    some.length > 0 && (
      <section key={title}>
        <h2 className="b-h2 b-gap">{title}</h2>
        <ul className="b-people b-skillset">
          {some.map((skill) => (
            <li key={skill.path || skill.name}>
              <button type="button" onClick={() => setOpen(skill.name)}>
                <span>
                  <b>{skillTitle(skill.name)}</b>
                  <span className="b-dim">{skillWords(skill)}</span>
                </span>
              </button>
              <IconBtn
                icon="plus"
                label={`Use ${skillTitle(skill.name)} in a new chat`}
                className="b-plus"
                onClick={() => navigate('/pair', withSkill(skill.name))}
              />
              <MoreMenu label={`More for ${skillTitle(skill.name)}`} items={actionsFor(skill)} />
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <>
      {!query && (
        <section className="b-lead-agent b-teach">
          <div>
            <h2 className="b-h2">Teach your agents how you work</h2>
            <p>Describe it, or paste a guide or a good example. Brandy writes the skill.</p>
          </div>
          <Btn look="paper" icon="plus" onClick={() => navigate('/skills/edit')}>
            Create a skill
          </Btn>
        </section>
      )}
      {error && <Problem onRetry={() => void load()}>{error}</Problem>}
      {!skills && !error && (
        <p role="status" className="b-waiting b-dim">
          <i className="b-run-dots" aria-hidden />
          Reading your skills
        </p>
      )}
      {skills && !error && (
        <>
          {list('Your skills', from('mine'))}
          {list('From plugins', from('plugin'))}
          {OURS.map(({ title, skills: group }) =>
            list(
              title,
              from('ours').filter((skill) => skill.name in group)
            )
          )}
          {list('Found on this computer', from('found'))}
          <OtherSkillsList
            skills={from('other')}
            searching={words.length > 0}
            onOpen={setOpen}
            onWant={(name, on) =>
              void attempt(
                window.electron.brandy.skills.want(name, on),
                'Could not change this skill'
              )
            }
          />
          {query && shown.length === 0 && (
            <p className="b-none">
              No skill matches “{query}”.{' '}
              <button
                type="button"
                className="b-link"
                onClick={() => navigate('/skills/edit', { state: { describe: query } })}
              >
                Create it
              </button>
            </p>
          )}
        </>
      )}
      {missing.length > 0 && (
        <p className="b-dim b-back-in">
          You deleted {names.format(missing.map(({ name }) => skillTitle(name)))}.{' '}
          <button
            type="button"
            className="b-link"
            onClick={() => void restore(missing.map(({ name }) => name))}
          >
            Bring {missing.length > 1 ? 'them' : 'it'} back
          </button>
        </p>
      )}

      {opened && !asking && (
        <SkillSheet
          skill={opened}
          actions={actionsFor(opened).filter(({ label }) => label !== 'Edit')}
          onEdit={() => navigate('/skills/edit', { state: { name: opened.name } })}
          onClose={() => setOpen('')}
        />
      )}
      {asking?.to === 'reset' && (
        <Confirm
          title={`Go back to the original ${skillTitle(asking.skill.name)}?`}
          text="Your changes are replaced by the version that came with the app."
          action="Go back to the original"
          dismiss="Keep mine"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            void restore([asking.skill.name]);
            setAsking(null);
          }}
        />
      )}
      {asking?.to === 'delete' && (
        <Confirm
          title={`Delete ${skillTitle(asking.skill.name)}?`}
          text={
            asking.skill.origin === 'ours'
              ? 'Agents no longer know it. You can bring it back from this page later.'
              : 'Agents no longer know it. This can’t be undone.'
          }
          action="Delete skill"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            setOpen('');
            void attempt(deleteSkill(asking.skill), 'Could not delete the skill');
            setAsking(null);
          }}
        />
      )}
    </>
  );
}
