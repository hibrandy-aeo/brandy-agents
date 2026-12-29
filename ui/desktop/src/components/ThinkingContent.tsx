import { useState, useEffect } from 'react';
import MarkdownContent from './MarkdownContent';
import { Icon } from './brandy/ui';
import { AppEvents } from '../constants/events';
import type { ShowThinking } from '../utils/settings';

interface ThinkingContentProps {
  content: string;
}

export default function ThinkingContent({ content }: ThinkingContentProps) {
  const [showThinking, setShowThinking] = useState<ShowThinking | null>(null);
  const [manualToggle, setManualToggle] = useState<boolean | null>(null);

  useEffect(() => {
    const loadShowThinking = () => {
      window.electron.getSetting('showThinking').then(setShowThinking);
    };

    loadShowThinking();
    window.addEventListener(AppEvents.SHOW_THINKING_CHANGED, loadShowThinking);

    return () => {
      window.removeEventListener(AppEvents.SHOW_THINKING_CHANGED, loadShowThinking);
    };
  }, []);

  // Wait for the setting so 'never' and 'always' do not flash a collapsed block.
  if (showThinking === null || showThinking === 'never') {
    return null;
  }

  const expanded = manualToggle !== null ? manualToggle : showThinking === 'always';

  return (
    <div className="b-think">
      <button type="button" aria-expanded={expanded} onClick={() => setManualToggle(!expanded)}>
        <Icon name="right" className="b-s" />
        Thoughts
      </button>
      {expanded && <MarkdownContent content={content} />}
    </div>
  );
}
