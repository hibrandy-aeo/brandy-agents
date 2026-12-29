import { useState, type FormEvent } from 'react';
import { getInitialWorkingDir } from '../utils/workingDir';
import { Icon, Logo } from './brandy/ui';

/** One line on top of everything else, for a job that comes up while working in another app. */
export default function LauncherView() {
  const [query, setQuery] = useState('');

  const start = (event: FormEvent) => {
    event.preventDefault();
    if (!query.trim()) return;
    window.electron.createChatWindow({ query, dir: getInitialWorkingDir() });
    // The app needs this window a moment longer to find out where the job came from.
    setTimeout(() => window.electron.closeWindow(), 200);
  };

  return (
    <form className="b-launcher" onSubmit={start}>
      <Logo />
      <input
        type="text"
        aria-label="What should Brandy do?"
        placeholder="What should Brandy do?"
        value={query}
        autoFocus
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') window.electron.closeWindow();
        }}
      />
      <button type="submit" className="b-send" aria-label="Start the job" disabled={!query.trim()}>
        <Icon name="up" />
      </button>
    </form>
  );
}
