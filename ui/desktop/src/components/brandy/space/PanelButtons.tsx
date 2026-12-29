import { IconBtn } from '../ui';
import { hidePanel, setPanel, usePanel } from './panel';

export function WidenButton() {
  const { wide } = usePanel();
  return (
    <IconBtn
      icon={wide ? 'shrink' : 'expand'}
      label={wide ? 'Show the main chat beside it' : 'Use the whole window'}
      className="b-widen"
      onClick={() => setPanel({ wide: !wide })}
    />
  );
}

/** At the right end of the tabs of the panel. */
export function PanelButtons() {
  return (
    <>
      <WidenButton />
      <IconBtn icon="side" label="Hide the panel" onClick={hidePanel} />
    </>
  );
}
