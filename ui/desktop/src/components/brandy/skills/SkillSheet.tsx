import { useNavigate } from 'react-router';
import MarkdownContent from '../../MarkdownContent';
import { MoreMenu, type MenuItem } from '../menu';
import { Btn, Sheet } from '../ui';
import { skillWords, withSkill, type Skill } from './skills';
import { skillTitle } from './title';

const FROM: Record<Exclude<Skill['origin'], 'mine'>, string> = {
  ours: 'Comes with Brandy Agents',
  plugin: 'From the plugin',
  found: 'Found in a folder on this computer',
  other: 'Belongs to another AI tool on this computer',
};

/** One skill, to read before using it. */
export function SkillSheet({
  skill,
  actions,
  onEdit,
  onClose,
}: {
  skill: Skill;
  actions: MenuItem[];
  onEdit: () => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const words = skillWords(skill);
  return (
    <Sheet label={skillTitle(skill.name)} onClose={onClose} size="wide">
      <h2 className="b-h2">{skillTitle(skill.name)}</h2>
      <p className="b-sheet-p">{words}</p>
      <div className="b-sheet-scroll">
        {words !== skill.description && (
          <>
            <h3 className="b-h3">When agents use it</h3>
            <p>{skill.description}</p>
          </>
        )}
        <h3 className="b-h3">How it works</h3>
        <div className="b-skill-text">
          <MarkdownContent content={skill.instructions.replace(/^\s*# .*\n/, '')} />
        </div>
        {skill.origin !== 'mine' && (
          <p className="b-note">
            {FROM[skill.origin]}
            {skill.plugin && ` ${skill.plugin}`}
          </p>
        )}
      </div>
      <div className="b-act">
        <MoreMenu label={`More for ${skillTitle(skill.name)}`} items={actions} />
        <span className="b-grow" />
        {(skill.origin === 'mine' || skill.origin === 'ours') && <Btn onClick={onEdit}>Edit</Btn>}
        <Btn look="primary" data-first onClick={() => navigate('/pair', withSkill(skill.name))}>
          Use it
        </Btn>
      </div>
    </Sheet>
  );
}
