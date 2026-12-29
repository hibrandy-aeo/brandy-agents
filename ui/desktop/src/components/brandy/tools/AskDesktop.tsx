import { Btn, Sheet } from '../ui';

/** Desktop control reaches everything on the screen, so it never turns on without this. */
export function AskDesktop({
  where,
  onYes,
  onClose,
}: {
  where: string;
  onYes: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet label="Turn on desktop control?" onClose={onClose}>
      <h2 className="b-h2">Turn on desktop control?</h2>
      <p className="b-sheet-p">
        Agents will see your screen and can use your mouse and keyboard {where}. Pictures of your
        screen go to the model you chose, unless it runs on this PC. Close private windows first.
      </p>
      <div className="b-act b-end">
        <Btn data-first onClick={onClose}>
          Keep it off
        </Btn>
        <Btn look="ink" onClick={onYes}>
          Turn it on
        </Btn>
      </div>
    </Sheet>
  );
}
