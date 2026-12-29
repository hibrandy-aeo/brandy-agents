import type { ReactNode } from 'react';

/** Settings that belong together, one line each. */
export function Rows({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="b-setgroup">
      {title && <h2 className="b-h2">{title}</h2>}
      <ul className="b-setrows">{children}</ul>
    </section>
  );
}

export function Row({
  title,
  help,
  children,
}: {
  title: ReactNode;
  help?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li>
      <div>
        <b>{title}</b>
        {help && <p>{help}</p>}
      </div>
      {children}
    </li>
  );
}
