import { agentLabel } from '../workflows/compile';
import { Btn } from '../ui';
import { useThreadNotes } from '../workflows/store';
import { GO_ON, isLeftOver } from './leftOver';
import { goOnWithTeam, leaveTeam, leaveThread } from './team';

/** What a closed app left unfinished in this chat and in the threads that it started. */
export function GoOn({
  sessionId,
  agent,
  submit,
}: {
  sessionId: string;
  agent: string;
  submit: (text: string) => void;
}) {
  const notes = useThreadNotes();
  const mine = isLeftOver(notes[sessionId]);
  const team = Object.values(notes).filter((note) => note.lead === sessionId && isLeftOver(note));
  if (!mine && team.length === 0) return null;

  const threads = team.length === 1 ? '1 thread' : `${team.length} threads`;
  const who = [mine && agentLabel(agent), team.length > 0 && threads].filter(Boolean).join(' and ');

  const goOn = async () => {
    await goOnWithTeam(sessionId, !mine);
    if (mine) submit(GO_ON);
  };
  const leave = async () => {
    if (mine) await leaveThread(sessionId);
    await leaveTeam(sessionId);
  };

  return (
    <div className="b-unanswered" role="status">
      <p>
        <b>{who} stopped when the app was closed.</b> What is done is still here.
      </p>
      <span className="b-pair">
        <Btn onClick={() => void leave()}>Leave it</Btn>
        <Btn look="ink" onClick={() => void goOn()}>
          Go on
        </Btn>
      </span>
    </div>
  );
}
