import { useState } from 'react';
import { ChatGptSetup } from '../models/ChatGptSetup';
import { asPick, bestOf, CHATGPT, OLD_CHATGPT, useChatGpt } from '../models/chatgpt';
import { useChangeModel, type Chosen } from '../models/useChangeModel';
import { modelLogo } from '../ToolLogo';
import { Btn, IconBtn, Sheet } from '../ui';

const LATER = 'brandy-chatgpt-later';

/**
 * Version 0.4 used the ChatGPT plan in a way that has no web search. That still works, so this
 * only offers the better way to people whose chat is on the old one.
 */
export function PlanHint({
  sessionId,
  alsoNew,
  current,
  onChanged,
}: {
  sessionId: string | null;
  alsoNew: boolean;
  current: Chosen | null;
  onChanged: (chosen: Chosen) => void;
}) {
  const now = useChatGpt();
  const change = useChangeModel(sessionId, alsoNew);
  const [later, setLater] = useState(() => localStorage.getItem(LATER) === 'yes');
  const [connecting, setConnecting] = useState(false);
  if (!now || later || current?.provider !== OLD_CHATGPT) return null;

  const move = async () => {
    setConnecting(false);
    const { models } = await window.electron.brandy.chatgpt.state();
    const model = models.find(({ id }) => id === current.model) ?? bestOf(models);
    if (!model) return;
    if (await change(asPick(model, models), 'ChatGPT plan', current)) {
      onChanged({ provider: CHATGPT, model: model.id });
    }
  };

  return (
    <div className="b-planhint" role="note">
      <img src={modelLogo(CHATGPT)} alt="" />
      <p>
        {now.step === 'in'
          ? 'Your ChatGPT plan can search the web now. This chat still uses the old connection.'
          : 'ChatGPT can now search the web for you. Connect your plan once more to turn that on.'}
      </p>
      <Btn look="ink" onClick={() => (now.step === 'in' ? void move() : setConnecting(true))}>
        {now.step === 'in' ? 'Use it here' : 'Continue with ChatGPT'}
      </Btn>
      <IconBtn
        icon="x"
        label="Not now"
        onClick={() => {
          localStorage.setItem(LATER, 'yes');
          setLater(true);
        }}
      />
      {connecting && (
        <Sheet label="ChatGPT plan" onClose={() => setConnecting(false)}>
          <ChatGptSetup
            start
            backLabel="Close"
            onBack={() => setConnecting(false)}
            onDone={() => void move()}
          />
        </Sheet>
      )}
    </div>
  );
}
