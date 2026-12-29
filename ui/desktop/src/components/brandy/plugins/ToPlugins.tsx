import { Navigate, useLocation } from 'react-router';

/** Tools and skills had pages of their own up to 0.5.6, and links still point there. */
export function ToPlugins({ show }: { show: 'connectors' | 'skills' }) {
  const { state } = useLocation();
  return <Navigate to={`/plugins?show=${show}`} state={state} replace />;
}
