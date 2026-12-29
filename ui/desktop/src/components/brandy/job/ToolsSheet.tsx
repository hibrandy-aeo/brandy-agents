import { useState } from 'react';
import { useNavigate } from 'react-router';
import { AskDesktop } from '../tools/AskDesktop';
import { DESKTOP } from '../tools/parts';
import { Btn, Sheet, Toggle } from '../ui';
import type { JobTool } from './useJobTools';

export function ToolsSheet({
  tools,
  busy,
  onSet,
  onClose,
}: {
  tools: JobTool[];
  busy: string;
  onSet: (tool: JobTool, on: boolean) => void;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState<JobTool | null>(null);

  if (asking) {
    return (
      <AskDesktop
        where="in this chat"
        onClose={() => setAsking(null)}
        onYes={() => {
          setAsking(null);
          onSet(asking, true);
        }}
      />
    );
  }
  return (
    <Sheet label="Tools for this chat" onClose={onClose}>
      <h2 className="b-h2">Tools for this chat</h2>
      <p className="b-sheet-p">
        Only this chat changes. With fewer tools on, a model starts faster and has more room.
      </p>
      <ul className="b-setrows b-sheet-scroll">
        {tools.map((tool) => (
          <li key={tool.key}>
            <div>
              <b>{tool.name}</b>
              <p>{busy === tool.key && !tool.on ? 'Connecting…' : tool.words}</p>
            </div>
            <Toggle
              label={tool.name}
              on={tool.on}
              disabled={busy === tool.key}
              onChange={(on) => (on && tool.key === DESKTOP ? setAsking(tool) : onSet(tool, on))}
            />
          </li>
        ))}
      </ul>
      <div className="b-act">
        <Btn look="primary" onClick={onClose}>
          Done
        </Btn>
        <Btn icon="plug" onClick={() => navigate('/plugins?show=connectors')}>
          Connect more tools
        </Btn>
      </div>
    </Sheet>
  );
}
