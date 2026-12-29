import type { ToolConfirmationData } from '../types/message';
import { Icon } from './brandy/ui';
import { toolLine } from './brandy/job/toolLine';
import { ToolApprovalAnswer } from './ToolApprovalButtons';
import { ToolCallArguments } from './ToolCallArguments';

/** A question that has no step of its own in the conversation. */
export default function ToolCallConfirmation({ question }: { question: ToolConfirmationData }) {
  const { generation, toolName, arguments: args, prompt } = question;
  const { icon, ask, via } = toolLine(toolName, args);

  return (
    <div className="b-tool">
      <div className="b-tool-h">
        <Icon name={icon} className="b-s" />
        <span className="b-tool-t">
          Needs your OK to {ask}
          {via && <small> in {via}</small>}
        </span>
        <ToolApprovalAnswer generation={generation} />
      </div>
      <div className="b-tool-ok">
        {prompt && <p>{prompt}</p>}
        <ToolCallArguments args={args} />
      </div>
    </div>
  );
}
