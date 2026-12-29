import { useState } from 'react';
import type { FixedExtensionEntry } from '../../ConfigContext';
import { nameToKey } from '../../settings/extensions/utils';
import { ToolLogo, toolLogo } from '../ToolLogo';
import { fromTool, type Connectable } from '../tools/connect';
import type { Tool } from '../tools/catalog';
import { Btn, Field, Problem, Sheet } from '../ui';
import { toolOf } from './facts';

/** The same service a second time, for another client or another brand. */
export function secondAccount(tool: Tool, account: string): Connectable {
  return {
    ...fromTool({ ...tool, name: `${tool.name} (${account.trim()})` }),
    logo: toolLogo(tool),
  };
}

export function SecondAccount({
  connections,
  onPick,
  onClose,
}: {
  connections: FixedExtensionEntry[];
  onPick: (item: Connectable) => void;
  onClose: () => void;
}) {
  const tools = [
    ...new Map(
      connections.flatMap((entry) => {
        const tool = toolOf(entry);
        return tool ? [[tool.name, tool] as const] : [];
      })
    ).values(),
  ];
  const [picked, setPicked] = useState<Tool | null>(tools.length === 1 ? tools[0] : null);
  const [account, setAccount] = useState('');
  const taken =
    !!picked &&
    connections.some(
      (entry) => nameToKey(entry.name) === nameToKey(`${picked.name} (${account.trim()})`)
    );

  if (!picked) {
    return (
      <Sheet label="Add another account" onClose={onClose}>
        <h2 className="b-h2">Add another account</h2>
        <p className="b-sheet-p">Which service do you use with more than one account?</p>
        <ul className="b-catalog">
          {tools.map((tool) => (
            <li key={tool.name}>
              <button type="button" onClick={() => setPicked(tool)}>
                <ToolLogo name={tool.name} picture={toolLogo(tool)} />
                <span>
                  <b>{tool.name}</b>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    );
  }

  return (
    <Sheet label={`Another ${picked.name} account`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onPick(secondAccount(picked, account));
        }}
      >
        <h2 className="b-h2">Another {picked.name} account</h2>
        <p className="b-sheet-p">
          Agents see both. Give this one a name, so you can say which to use.
        </p>
        <Field label="Whose account is it?">
          <input
            className="b-input"
            data-first
            maxLength={24}
            value={account}
            placeholder="A client or a brand"
            onChange={(e) => setAccount(e.target.value)}
          />
        </Field>
        {taken && <Problem>You already have an account with this name.</Problem>}
        <div className="b-act b-end">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn look="primary" type="submit" disabled={!account.trim() || taken}>
            Next
          </Btn>
        </div>
      </form>
    </Sheet>
  );
}
