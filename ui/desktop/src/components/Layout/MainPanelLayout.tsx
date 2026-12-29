import type { ReactNode } from 'react';

export const MainPanelLayout = ({
  children,
  backgroundColor = '',
}: {
  children: ReactNode;
  removeTopPadding?: boolean;
  backgroundColor?: string;
}) => (
  <div className={`flex h-full min-h-0 min-w-0 flex-1 flex-col ${backgroundColor}`}>{children}</div>
);
