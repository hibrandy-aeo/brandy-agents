import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { BackLink } from './BackLink';

export function Fact({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <dt>{title}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** One plugin or connector: what it is on the left, what to know about it on the right. */
export function Detail({
  title,
  by,
  logo,
  words,
  actions,
  aside,
  children,
}: {
  title: string;
  by?: string;
  logo: ReactNode;
  words?: string;
  actions?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  return (
    <div className="b-page b-tools b-shelves b-item">
      <BackLink label="Plugins" onClick={() => navigate('/plugins')} />
      <header className="b-item-h">
        {logo}
        <div>
          <h1 className="b-h1">{title}</h1>
          {by && <p className="b-dim">{by}</p>}
        </div>
        <span className="b-grow" />
        {actions}
      </header>
      {words && <p className="b-item-p">{words}</p>}
      <div className="b-item-in">
        <div className="b-item-main">{children}</div>
        {aside && <dl className="b-about">{aside}</dl>}
      </div>
    </div>
  );
}
