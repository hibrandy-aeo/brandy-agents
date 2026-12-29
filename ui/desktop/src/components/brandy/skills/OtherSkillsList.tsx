import { useState } from 'react';
import { Btn, Toggle } from '../ui';
import type { Skill } from './skills';
import { skillTitle } from './title';

const FEW = 6;

/** People who use other AI tools can have hundreds of these. */
export function OtherSkillsList({
  skills,
  searching,
  onOpen,
  onWant,
}: {
  skills: Skill[];
  searching: boolean;
  onOpen: (name: string) => void;
  onWant: (name: string, on: boolean) => void;
}) {
  const [all, setAll] = useState(false);
  // Settled when the page opens, so a skill does not jump away when it is turned on.
  const [first] = useState(() => new Set(skills.filter((s) => s.wanted).map((s) => s.name)));
  if (skills.length === 0) return null;
  const whole = all || searching || skills.length <= FEW;
  const shown = [
    ...skills.filter(({ name }) => first.has(name)),
    ...skills.filter(({ name }) => !first.has(name)),
  ].filter(({ wanted }, index) => whole || wanted || index < first.size + FEW);
  return (
    <section>
      <h2 className="b-h2 b-gap">From your other AI tools</h2>
      <p className="b-dim b-under">
        Agents only look at the ones you turn on, so every answer stays fast and uses less of your
        plan. You can still ask for any of them by name.
      </p>
      <ul className="b-people b-skillset b-others">
        {shown.map((skill) => (
          <li key={skill.name}>
            <button type="button" onClick={() => onOpen(skill.name)}>
              <span>
                <b>{skillTitle(skill.name)}</b>
                <span className="b-dim">{skill.description}</span>
              </span>
            </button>
            <Toggle
              label={`Let agents pick ${skillTitle(skill.name)}`}
              on={!!skill.wanted}
              onChange={(on) => onWant(skill.name, on)}
            />
          </li>
        ))}
      </ul>
      {!whole && <Btn onClick={() => setAll(true)}>Show all {skills.length}</Btn>}
    </section>
  );
}
