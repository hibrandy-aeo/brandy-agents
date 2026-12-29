import { useEffect } from 'react';
import { keep } from './kept';
import { rememberClaudeNames } from './models/claude';
import { listSkills } from './skills/skills';

const AFTER_START_MS = 2500;

/** Reads what takes longest once the app has started, so that Plugins and search open full. */
export function ReadyHost() {
  useEffect(() => {
    const { plugins, skills } = window.electron.brandy;
    const get = async () => {
      await rememberClaudeNames();
      const readers: [string, () => Promise<unknown>][] = [
        ['plugins', plugins.list],
        ['markets', plugins.markets],
        ['skills', listSkills],
        ['built-in skills', skills.builtIn],
      ];
      for (const [key, read] of readers) {
        await read().then(
          (value) => keep(key, value),
          (error) => console.warn(`[Brandy] Could not read the ${key} ahead of time:`, error)
        );
      }
    };
    const timer = window.setTimeout(() => void get(), AFTER_START_MS);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
