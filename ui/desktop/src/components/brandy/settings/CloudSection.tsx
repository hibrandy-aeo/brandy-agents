import { Row, Rows } from './rows';

export const Soon = ({ short }: { short?: boolean }) => (
  <span className="b-soon">{short ? 'Soon' : 'Coming soon'}</span>
);

const WILL_DO = [
  {
    title: 'Larger models without a strong computer',
    help: 'They run on servers, so this PC stays free for other work.',
  },
  {
    title: 'The same chats, agents and brands',
    help: 'You pick it in the list of models, like any other one.',
  },
  {
    title: 'Your choice for each chat',
    help: 'What you send to it leaves this computer. Your files and memories stay here.',
  },
];

export function CloudSection() {
  return (
    <>
      <section className="b-nowmodel">
        <div>
          <b>We are still building it</b>
          <p className="b-dim">Nothing to set up yet. When it opens, you find it here.</p>
        </div>
        <Soon />
      </section>
      <Rows title="What it will do">
        {WILL_DO.map((line) => (
          <Row key={line.title} {...line} />
        ))}
      </Rows>
    </>
  );
}
