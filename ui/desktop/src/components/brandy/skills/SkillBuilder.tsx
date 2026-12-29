import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { toastSuccess } from '../../../toasts';
import { errorMessage } from '../../../utils/conversionUtils';
import { MainPanelLayout } from '../../Layout/MainPanelLayout';
import { Btn, Confirm, Field, IconBtn, Problem } from '../ui';
import { draftSkill, tipsFor, wordsOfJob } from './draftSkill';
import { listSkills, saveSkill, withSkill, type SkillDraft } from './skills';
import { skillTitle } from './title';

const EMPTY: SkillDraft = { name: '', description: '', instructions: '' };
const EXAMPLES = [
  {
    label: 'My Friday report',
    words:
      'Every Friday I need a short report from the files in my reports folder. Compare this week with last week. Five lines: result, reason, best thing, worst thing, next step.',
  },
  {
    label: 'How we write case studies',
    words:
      'Our case studies are about 600 words. Start with the result as a number, then the problem, what we did in three steps, and end with a quote from the customer. No jargon, no superlatives.',
  },
  {
    label: 'Check a post before it goes out',
    words:
      'Before a LinkedIn post goes out, check that the first line works on its own, that there is one idea only, no more than one hashtag, and no link in the text. Then give me a better version.',
  },
];
const SHORTEST = 15;

/** An unfinished skill survives a look at another page. */
let unfinished: { describe: string; draft: SkillDraft } | null = null;

interface Asked {
  name?: string;
  copyOf?: string;
  describe?: string;
  job?: string;
}

function Builder({ asked }: { asked: Asked }) {
  const navigate = useNavigate();
  const fresh = !asked.name && !asked.copyOf && !asked.describe && !asked.job;
  const [kept] = useState(() => (fresh ? unfinished : null));
  const [describe, setDescribe] = useState(
    () => kept?.describe ?? asked.describe ?? (asked.job ? wordsOfJob(asked.job) : '')
  );
  const [draft, setDraft] = useState(kept?.draft ?? EMPTY);
  const [before, setBefore] = useState(EMPTY);
  const [path, setPath] = useState<string>();
  const [writing, setWriting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const [replaced, setReplaced] = useState<{ draft: SkillDraft; describe: string } | null>(null);
  const [problem, setProblem] = useState('');
  const [leaving, setLeaving] = useState(false);

  const wanted = asked.name ?? asked.copyOf;
  useEffect(() => {
    if (!wanted) return;
    listSkills()
      .then((skills) => {
        const skill = skills.find(({ name }) => name === wanted);
        if (!skill) return navigate('/plugins?show=skills', { replace: true });
        const start = {
          name: asked.name ? skill.name : `${skillTitle(skill.name)} copy`,
          description: skill.description,
          instructions: skill.instructions.trim(),
        };
        setDraft(start);
        setBefore(asked.name ? start : EMPTY);
        if (asked.name) setPath(skill.path);
      })
      .catch((e) => setProblem(errorMessage(e, 'Could not read this skill.')));
    // Loads the skill once for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const blank = !draft.description.trim() && !draft.instructions.trim();
  const complete = [draft.name, draft.description, draft.instructions].every((v) => v.trim());
  const changed = (Object.keys(EMPTY) as (keyof SkillDraft)[]).some((k) => draft[k] !== before[k]);
  const tips = writing ? [] : tipsFor(draft);

  useEffect(() => {
    if (fresh) unfinished = changed || describe.trim() ? { describe, draft } : null;
  }, [changed, describe, draft, fresh]);

  const change = (patch: Partial<SkillDraft>) => setDraft((now) => ({ ...now, ...patch }));

  const write = async () => {
    setWriting(true);
    setNote('');
    setProblem('');
    try {
      const { draft: next, byModel } = await draftSkill(describe, blank ? undefined : draft);
      setReplaced({ draft, describe });
      setDraft(path ? { ...next, name: draft.name } : next);
      setDescribe('');
      setNote(
        byModel
          ? 'Done. Read it through and change anything you like.'
          : 'Your AI model could not write this, so here is a start from your own words.'
      );
    } catch (e) {
      setProblem(errorMessage(e, 'Your AI model did not answer. Try again.'));
    }
    setWriting(false);
  };

  const save = async (then: (name: string) => void) => {
    setSaving(true);
    setProblem('');
    try {
      const name = await saveSkill(
        {
          name: draft.name.trim(),
          description: draft.description.trim(),
          instructions: draft.instructions.trim(),
        },
        path
      );
      unfinished = null;
      then(name);
    } catch (e) {
      setProblem(errorMessage(e, 'Could not save the skill. Try again.'));
      setSaving(false);
    }
  };

  const leave = () => navigate('/plugins?show=skills');

  return (
    <MainPanelLayout>
      <div className="b-page b-builder">
        <div className="b-head">
          <IconBtn
            icon="back"
            label="Back to skills"
            onClick={() => (changed && !fresh ? setLeaving(true) : leave())}
          />
          {path ? (
            <h1 className="b-h1 b-grow">{skillTitle(draft.name)}</h1>
          ) : (
            <input
              className="b-input b-title"
              aria-label="Skill name"
              value={draft.name}
              maxLength={48}
              placeholder="Name your skill"
              onChange={(event) => change({ name: event.target.value })}
            />
          )}
          <Btn
            disabled={!complete || saving}
            onClick={() => void save((name) => navigate('/pair', withSkill(name)))}
          >
            Save and try it
          </Btn>
          <Btn
            look="primary"
            disabled={!complete || !changed || saving}
            onClick={() =>
              void save((name) => {
                toastSuccess({
                  title: 'Skill saved',
                  msg: 'Agents know it from the next message on.',
                });
                navigate('/plugins?show=skills', { state: { open: name } });
              })
            }
          >
            Save
          </Btn>
        </div>

        <section className="b-describe">
          <label htmlFor="b-describe">
            {blank
              ? 'Describe how you want it done, or paste a guide or a good example'
              : 'What should be different?'}
          </label>
          <div>
            <textarea
              id="b-describe"
              rows={blank ? 5 : 2}
              className="b-input"
              value={describe}
              placeholder={
                blank ? EXAMPLES[0].words : 'Make it shorter, and always end with a question.'
              }
              onChange={(event) => setDescribe(event.target.value)}
            />
            <Btn
              look="ink"
              disabled={describe.trim().length < (blank ? SHORTEST : 4) || writing}
              onClick={() => void write()}
            >
              {writing ? 'Writing' : blank ? 'Write the skill' : 'Change it'}
            </Btn>
          </div>
          {writing && (
            <p className="b-live" role="status">
              Writing it. A model on this computer can take a few minutes.
              <i className="b-run-dots" aria-hidden="true" />
            </p>
          )}
          {note && !writing && (
            <p role="status">
              {note}{' '}
              {replaced && (
                <button
                  type="button"
                  className="b-link"
                  onClick={() => {
                    setDraft(replaced.draft);
                    setDescribe(replaced.describe);
                    setReplaced(null);
                    setNote('');
                  }}
                >
                  Undo
                </button>
              )}
            </p>
          )}
          {blank && !writing && !describe && (
            <p className="b-links">
              <span className="b-dim b-small">For example</span>
              {EXAMPLES.map(({ label, words }) => (
                <button key={label} type="button" onClick={() => setDescribe(words)}>
                  {label}
                </button>
              ))}
            </p>
          )}
        </section>

        {problem && <Problem>{problem}</Problem>}
        <div className="b-form">
          <Field label="When to use it" help="Agents read this line to decide if a job needs it.">
            <textarea
              className="b-input"
              rows={2}
              maxLength={600}
              value={draft.description}
              placeholder="Use when I ask for my Friday report."
              onChange={(event) => change({ description: event.target.value.replace(/\n/g, ' ') })}
            />
          </Field>
          <Field label="How it works">
            <textarea
              className="b-input b-area"
              rows={14}
              value={draft.instructions}
              placeholder={
                '1. Read the files in the reports folder.\n2. Compare this week with last week.\n3. Write five lines: result, reason, best thing, worst thing, next step.'
              }
              onChange={(event) => change({ instructions: event.target.value })}
            />
          </Field>
          {tips.map((tip) => (
            <p key={tip} className="b-note">
              {tip}
            </p>
          ))}
        </div>
      </div>
      {leaving && (
        <Confirm
          title="Leave without saving?"
          text="What you changed here is lost."
          action="Leave"
          dismiss="Keep editing"
          onConfirm={leave}
          onClose={() => setLeaving(false)}
        />
      )}
    </MainPanelLayout>
  );
}

export default function SkillBuilder() {
  const { key, state } = useLocation();
  return <Builder key={key} asked={(state ?? {}) as Asked} />;
}
