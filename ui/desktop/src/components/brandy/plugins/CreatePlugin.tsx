import { useRef, useState } from 'react';
import type { InstalledPlugin, OwnPlugin } from '../../../brandy/api';
import { errorMessage } from '../../../utils/conversionUtils';
import MarkdownContent from '../../MarkdownContent';
import { Btn, Choice, Confirm, Field, Icon, IconBtn, Problem, Sheet } from '../ui';
import { slugOf } from './draftPlugin';

export interface Written extends OwnPlugin {
  /** The plugin that this replaces. */
  before?: string;
}

const EMPTY_SKILL = `---
name: my-skill
description: "Use when "
---

1. 
`;

const START: Written = {
  name: '',
  description: '',
  files: [{ path: 'skills/my-skill/SKILL.md', text: EMPTY_SKILL }],
};

const KINDS = [
  { label: 'Skill', path: 'skills/new-skill/SKILL.md', text: EMPTY_SKILL },
  {
    label: 'Agent',
    path: 'agents/new-agent.md',
    text: '---\nname: New agent\ndescription: "Use when "\n---\n\nYou are \n',
  },
  { label: 'Command', path: 'commands/new-command.md', text: 'Do this:\n\n1. \n' },
  { label: 'Other file', path: 'skills/my-skill/notes.md', text: '' },
];

const withoutHeader = (text: string) => text.replace(/^---\n[\s\S]*?\n---\n?/, '');

function freePath(path: string, taken: string[]): string {
  if (!taken.includes(path)) return path;
  const [folder, name, ...rest] = path.split('/');
  const numbered = (n: number) =>
    rest.length > 0
      ? [folder, `${name}-${n}`, ...rest].join('/')
      : `${folder}/${name.replace(/(\.\w+)$/, `-${n}$1`)}`;
  let n = 2;
  while (taken.includes(numbered(n))) n += 1;
  return numbered(n);
}

/** Files in the order of their folders, with a heading for each folder. */
function Tree({
  files,
  open,
  onOpen,
}: {
  files: OwnPlugin['files'];
  open: string;
  onOpen: (path: string) => void;
}) {
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  let before: string[] = [];
  return (
    <ul className="b-tree">
      {sorted.map(({ path }) => {
        const folders = path.split('/').slice(0, -1);
        const fresh = folders.flatMap((folder, depth) =>
          before[depth] === folder &&
          before.slice(0, depth).join() === folders.slice(0, depth).join()
            ? []
            : [{ folder, depth }]
        );
        before = folders;
        return [
          ...fresh.map(({ folder, depth }) => (
            <li
              key={`${folders.slice(0, depth + 1).join('/')}/`}
              className="b-tree-f"
              style={{ paddingLeft: 10 + depth * 14 }}
            >
              <Icon name="folder" />
              {folder}
            </li>
          )),
          <li key={path}>
            <button
              type="button"
              aria-current={path === open || undefined}
              style={{ paddingLeft: 10 + folders.length * 14 }}
              onClick={() => onOpen(path)}
            >
              <Icon name="file" />
              <span>{path.split('/').at(-1)}</span>
            </button>
          </li>,
        ];
      })}
    </ul>
  );
}

export function CreatePlugin({
  start,
  onSaved,
  onClose,
}: {
  start: Written | null;
  onSaved: (plugin: InstalledPlugin) => void;
  onClose: () => void;
}) {
  const [first] = useState(start ?? START);
  const [draft, setDraft] = useState(first);
  const [open, setOpen] = useState(first.files[0]?.path ?? '');
  const [view, setView] = useState<'write' | 'read'>('write');
  const [renaming, setRenaming] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const numbers = useRef<HTMLDivElement>(null);

  const file = draft.files.find(({ path }) => path === open);
  const lines = file?.text.split('\n').length ?? 0;
  const markdown = /\.(md|markdown|mdx)$/i.test(open);
  const changed = JSON.stringify(draft) !== JSON.stringify(first);

  const change = (patch: Partial<Written>) => {
    setProblem('');
    setDraft((now) => ({ ...now, ...patch }));
  };
  const changeFile = (patch: Partial<OwnPlugin['files'][number]>) =>
    change({ files: draft.files.map((one) => (one.path === open ? { ...one, ...patch } : one)) });

  const add = (kind: (typeof KINDS)[number]) => {
    const path = freePath(
      kind.path,
      draft.files.map((one) => one.path)
    );
    const name = path.startsWith('skills/') ? path.split('/')[1] : '';
    change({
      files: [
        ...draft.files,
        { path, text: name ? kind.text.replace('name: my-skill', `name: ${name}`) : kind.text },
      ],
    });
    setOpen(path);
    setView('write');
    setAdding(false);
  };

  const rename = () => {
    const path = renaming?.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    setRenaming(null);
    if (!path || path === open) return;
    if (draft.files.some((one) => one.path === path)) {
      setProblem(`There already is a file called ${path}.`);
      return;
    }
    changeFile({ path });
    setOpen(path);
  };

  const save = async () => {
    setBusy(true);
    setProblem('');
    try {
      const { before, ...plugin } = draft;
      onSaved(await window.electron.brandy.plugins.save(plugin, before));
    } catch (e) {
      setProblem(errorMessage(e, 'The plugin could not be saved. Try again.'));
      setBusy(false);
    }
  };

  const close = () => (changed ? setLeaving(true) : onClose());

  return (
    <Sheet
      label={draft.before ? 'Edit plugin' : 'Create a plugin'}
      onClose={close}
      size="wide"
      className="b-maker"
    >
      <h2 className="b-h2">{draft.before ? 'Edit plugin' : 'Create a plugin'}</h2>
      <div className="b-maker-top">
        <Field label="Plugin name">
          <input
            className="b-input"
            data-first
            maxLength={48}
            value={draft.name}
            placeholder="Launch kit"
            onChange={(e) => change({ name: e.target.value })}
          />
        </Field>
        <Field label="Description">
          <input
            className="b-input"
            maxLength={200}
            value={draft.description}
            placeholder="What it helps with, in one line"
            onChange={(e) => change({ description: e.target.value })}
          />
        </Field>
      </div>
      <div className="b-maker-box">
        <div className="b-maker-files">
          <Tree files={draft.files} open={open} onOpen={setOpen} />
          {adding ? (
            <div className="b-maker-kinds" role="group" aria-label="What to add">
              {KINDS.map((kind) => (
                <button key={kind.label} type="button" onClick={() => add(kind)}>
                  {kind.label}
                </button>
              ))}
            </div>
          ) : (
            <button type="button" className="b-maker-add" onClick={() => setAdding(true)}>
              <Icon name="plus" />
              Add file
            </button>
          )}
        </div>
        {file ? (
          <div className="b-maker-edit">
            <div className="b-maker-h">
              {renaming === null ? (
                <button
                  type="button"
                  className="b-maker-path"
                  title="Rename this file"
                  onClick={() => setRenaming(open)}
                >
                  {open}
                </button>
              ) : (
                <input
                  className="b-input"
                  aria-label="File name"
                  autoFocus
                  spellCheck={false}
                  value={renaming}
                  onChange={(e) => setRenaming(e.target.value)}
                  onBlur={rename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') rename();
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setRenaming(null);
                    }
                  }}
                />
              )}
              {markdown && (
                <Choice
                  label="How to show this file"
                  value={view}
                  options={[
                    { value: 'write', label: 'Write' },
                    { value: 'read', label: 'Preview' },
                  ]}
                  onChange={setView}
                />
              )}
              <IconBtn
                icon="bin"
                label={`Delete ${open}`}
                onClick={() => {
                  const files = draft.files.filter((one) => one.path !== open);
                  change({ files });
                  setOpen(files[0]?.path ?? '');
                }}
              />
            </div>
            {markdown && view === 'read' ? (
              <div className="b-maker-read b-skill-text">
                <MarkdownContent content={withoutHeader(file.text)} />
              </div>
            ) : (
              <div className="b-maker-code">
                <div ref={numbers} className="b-maker-n" aria-hidden="true">
                  {Array.from({ length: lines }, (_, index) => index + 1).join('\n')}
                </div>
                <textarea
                  aria-label={`Text of ${open}`}
                  spellCheck={false}
                  wrap="off"
                  value={file.text}
                  onScroll={(e) => {
                    if (numbers.current) numbers.current.scrollTop = e.currentTarget.scrollTop;
                  }}
                  onChange={(e) => changeFile({ text: e.target.value })}
                />
              </div>
            )}
          </div>
        ) : (
          <p className="b-dim b-maker-none">Add a skill to begin.</p>
        )}
      </div>
      {problem && <Problem>{problem}</Problem>}
      <div className="b-act b-end">
        <Btn onClick={close}>Cancel</Btn>
        <Btn
          look="primary"
          disabled={busy || !slugOf(draft.name) || draft.files.length === 0}
          onClick={() => void save()}
        >
          {busy ? 'Saving…' : draft.before ? 'Save version' : 'Create plugin'}
        </Btn>
      </div>
      {leaving && (
        <Confirm
          title="Leave without saving?"
          text="What you wrote here is lost."
          action="Leave"
          dismiss="Keep writing"
          onConfirm={onClose}
          onClose={() => setLeaving(false)}
        />
      )}
    </Sheet>
  );
}
