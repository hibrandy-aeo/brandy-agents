import { useMemo, useState } from 'react';
import { missingInputs } from './InputsForm';
import { useProfile } from './store';
import type { Workflow } from './types';

/** The answers a workflow starts with: what was typed here, or what the user said last time. */
export function useStartForm(workflow: Workflow | undefined) {
  const profile = useProfile();
  const [edited, setEdited] = useState<Record<string, string>>({});
  const [showMissing, setShowMissing] = useState(false);
  const values = useMemo(
    () =>
      Object.fromEntries(
        (workflow?.inputs ?? []).map(({ key }) => [key, edited[key] ?? profile[key] ?? ''])
      ),
    [workflow, edited, profile]
  );

  return {
    values,
    showMissing,
    setShowMissing,
    change: (next: Record<string, string>) => setEdited((before) => ({ ...before, ...next })),
    complete: missingInputs(workflow?.inputs ?? [], values).length === 0,
  };
}
