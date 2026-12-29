import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addSessionExtension,
  getSessionExtensions,
  removeSessionExtension,
  type SessionExtension,
} from '../../../acp/session-extensions';
import { AppEvents } from '../../../constants/events';
import { toastError } from '../../../toasts';
import type { ExtensionConfig } from '../../../types/extensions';
import { errorMessage } from '../../../utils/conversionUtils';
import type { NextChatExtensionDraft } from '../../../utils/nextChatExtensions';
import { useConfig, type FixedExtensionEntry } from '../../ConfigContext';
import { nameToKey } from '../../settings/extensions/utils';
import { isConnection, toolNamed } from '../tools/connect';
import { PARTS } from '../tools/parts';

export interface JobTool {
  key: string;
  name: string;
  words: string;
  on: boolean;
  config: ExtensionConfig;
}

const keyOf = (extension: ExtensionConfig & { configKey?: string }) =>
  extension.configKey ?? nameToKey(extension.name);

/** What can be switched per job: the connections and the optional parts of the app. */
export function jobTools(
  saved: FixedExtensionEntry[],
  inJob: SessionExtension[],
  isOn: (key: string, name: string) => boolean
): JobTool[] {
  const known = new Map<string, ExtensionConfig>();
  saved.forEach(({ enabled: _enabled, ...config }) => known.set(keyOf(config), config));
  inJob.forEach(({ extensionKey, ...config }) => {
    if (!known.has(extensionKey)) known.set(extensionKey, config);
  });
  return [...known]
    .flatMap(([key, config]): JobTool[] => {
      const on = isOn(key, config.name);
      const part = PARTS.find((item) => item.key === key);
      if (part) return [{ key, name: part.name, words: part.words, on, config }];
      if (!isConnection(config)) return [];
      const words = toolNamed(config.name)?.words ?? config.description ?? '';
      return [{ key, name: config.name, words, on, config }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function useJobTools(
  sessionId: string | null,
  draft: NextChatExtensionDraft | undefined,
  onDraft: ((draft: NextChatExtensionDraft) => void) | undefined
) {
  const { extensionsList } = useConfig();
  const [inJob, setInJob] = useState<SessionExtension[] | null>(null);
  /** Stays listed after it is switched off, so that it can be switched on again. */
  const [seen, setSeen] = useState<SessionExtension[]>([]);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    if (!sessionId) return;
    const extensions = await getSessionExtensions(sessionId);
    setInJob(extensions);
    setSeen((old) => [...old, ...extensions]);
  }, [sessionId]);

  useEffect(() => {
    const read = () =>
      void load().catch((error) => console.error('[Brandy] Could not list the tools:', error));
    const loaded = (event: Event) => {
      if ((event as CustomEvent<{ sessionId?: string }>).detail?.sessionId === sessionId) read();
    };
    setInJob(null);
    setSeen([]);
    read();
    window.addEventListener(AppEvents.SESSION_EXTENSIONS_LOADED, loaded);
    return () => window.removeEventListener(AppEvents.SESSION_EXTENSIONS_LOADED, loaded);
  }, [load, sessionId]);

  const tools = useMemo(() => {
    if (sessionId) {
      return (
        inJob &&
        jobTools(extensionsList, seen, (key) =>
          inJob.some((extension) => extension.extensionKey === key)
        )
      );
    }
    return draft ? jobTools(extensionsList, [], (_, name) => draft.selectedNames.has(name)) : null;
  }, [draft, extensionsList, inJob, seen, sessionId]);

  const set = async ({ key, name, config }: JobTool, on: boolean) => {
    if (!sessionId) {
      const selectedNames = new Set(draft!.selectedNames);
      if (on) selectedNames.add(config.name);
      else selectedNames.delete(config.name);
      onDraft?.({ selectedNames });
      return;
    }
    setBusy(key);
    try {
      if (on) await addSessionExtension(sessionId, config);
      else await removeSessionExtension(sessionId, key);
      await load();
    } catch (error) {
      toastError({
        title: `Could not turn ${on ? 'on' : 'off'} ${name}`,
        msg: 'Check it on the Tools page, then try again.',
        traceback: errorMessage(error),
      });
    } finally {
      setBusy('');
    }
  };

  return { tools, busy, set };
}
