import { useEffect } from 'react';
import { Navigate } from 'react-router';
import { showTab, type PanelTab } from './panel';

/** Leads from the address of a page of its own to the tab that took its place. */
export function ToTab({ tab }: { tab: PanelTab }) {
  useEffect(() => showTab(tab), [tab]);
  return <Navigate to="/" replace />;
}
