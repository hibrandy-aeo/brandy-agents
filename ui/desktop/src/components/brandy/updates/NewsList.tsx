import type { News } from '../../../brandy/api';

const day = (date: string) =>
  new Date(`${date}T12:00`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/** What changed, newest version first. One version alone needs no heading. */
export function NewsList({ news }: { news: News[] }) {
  return (
    <div className="b-news">
      {news.map(({ version, date, items }) => (
        <section key={version}>
          {news.length > 1 && (
            <h3>
              Version {version} <small>{day(date)}</small>
            </h3>
          )}
          <ul>
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
