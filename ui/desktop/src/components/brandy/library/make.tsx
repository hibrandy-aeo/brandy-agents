import { useRef, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { SPARK, type IconName } from '../marks';
import { IconBtn } from '../ui';

export interface Makeable {
  id: string;
  icon: IconName;
  label: string;
  /** The start of the message. The user finishes the sentence. */
  draft: string;
  art: ReactNode;
}

const paper = { fill: '#fff', rx: 2.5 };
const LINE = '#cfc4ff';
const PURPLE = '#7157ff';
const DEEP = '#5234e0';
const ORANGE = '#ff6a2b';

const spark = (x: number, y: number, size: number, fill: string) => (
  <path d={SPARK} fill={fill} transform={`translate(${x} ${y}) scale(${size / 24})`} />
);

const lines = (x: number, y: number, widths: number[], gap = 5) =>
  widths.map((width, index) => (
    <rect key={index} x={x} y={y + index * gap} width={width} height="2" rx="1" fill={LINE} />
  ));

/** What agents can make with the app's own tools, each with a small drawing of what comes out. */
export const MAKEABLE: Makeable[] = [
  {
    id: 'document',
    icon: 'file',
    label: 'Document',
    draft: 'Make a PDF document about ',
    art: (
      <>
        <rect x="20" y="7" width="24" height="34" {...paper} />
        <rect x="24" y="12" width="12" height="3" rx="1.5" fill={PURPLE} />
        {lines(24, 19, [16, 16, 11, 16])}
      </>
    ),
  },
  {
    id: 'slides',
    icon: 'slides',
    label: 'Slides',
    draft: 'Make a presentation as a PDF with wide slides about ',
    art: (
      <>
        <rect x="18" y="8" width="34" height="22" {...paper} opacity="0.55" />
        <rect x="12" y="15" width="36" height="24" {...paper} />
        <rect x="16" y="20" width="14" height="3" rx="1.5" fill={PURPLE} />
        {lines(16, 27, [12, 9])}
        <rect x="34" y="20" width="10" height="14" rx="2" fill={LINE} />
      </>
    ),
  },
  {
    id: 'sheet',
    icon: 'grid',
    label: 'Sheet',
    draft: 'Make an Excel sheet with ',
    art: (
      <>
        <rect x="13" y="9" width="38" height="30" {...paper} />
        <path d="M13 11.5A2.5 2.5 0 0 1 15.5 9h33A2.5 2.5 0 0 1 51 11.500V16H13z" fill={PURPLE} />
        <path d="M13 23.500h38M13 31h38M25.5 16v23M38.5 16v23" stroke={LINE} strokeWidth="1.5" />
      </>
    ),
  },
  {
    id: 'post',
    icon: 'image',
    label: 'Post image',
    draft: 'Make a post image for Instagram about ',
    art: (
      <>
        <rect x="19" y="8" width="26" height="32" rx="3" fill={DEEP} />
        {spark(24, 13, 16, ORANGE)}
        <rect x="24" y="32" width="16" height="2.5" rx="1.25" fill="#fff" />
      </>
    ),
  },
  {
    id: 'carousel',
    icon: 'projects',
    label: 'Carousel',
    draft: 'Make a carousel for LinkedIn about ',
    art: (
      <>
        <rect x="6" y="13" width="18" height="22" {...paper} opacity="0.55" />
        <rect x="40" y="13" width="18" height="22" {...paper} opacity="0.55" />
        <rect x="20" y="8" width="24" height="32" rx="3" fill={PURPLE} />
        <rect x="24" y="15" width="16" height="3" rx="1.5" fill="#fff" />
        <rect x="24" y="21" width="11" height="3" rx="1.5" fill="#fff" />
        <circle cx="29" cy="34" r="1.3" fill="#fff" />
        <circle cx="33" cy="34" r="1.3" fill="#fff" opacity="0.5" />
      </>
    ),
  },
  {
    id: 'video',
    icon: 'play',
    label: 'Video',
    draft: 'Make a 15 second video with moving text about ',
    art: (
      <>
        <rect x="21" y="5" width="22" height="38" rx="4" fill="#150f2b" />
        <path
          d="M29 18.500v11a1 1 0 0 0 1.5.86l8.5-5.500a1 1 0 0 0 0-1.720l-8.5-5.500a1 1 0 0 0-1.5.86z"
          fill="#fff"
        />
      </>
    ),
  },
  {
    id: 'page',
    icon: 'globe',
    label: 'Landing page',
    draft: 'Design a landing page as an HTML file for ',
    art: (
      <>
        <rect x="9" y="8" width="46" height="33" {...paper} />
        <circle cx="13" cy="12" r="1.2" fill={LINE} />
        <circle cx="17" cy="12" r="1.2" fill={LINE} />
        <rect x="13" y="19" width="18" height="3.5" rx="1.75" fill={PURPLE} />
        {lines(13, 26, [15, 11], 4)}
        <rect x="13" y="34" width="10" height="4" rx="2" fill={DEEP} />
        <rect x="36" y="19" width="15" height="18" rx="2" fill={LINE} />
      </>
    ),
  },
  {
    id: 'email',
    icon: 'mail',
    label: 'Email',
    draft: 'Write an email to my customers about ',
    art: (
      <>
        <rect x="11" y="11" width="42" height="27" {...paper} />
        <path d="M12.5 13.5 32 27l19.5-13.5" fill="none" stroke={PURPLE} strokeWidth="2.2" />
      </>
    ),
  },
  {
    id: 'report',
    icon: 'chart',
    label: 'Report',
    draft: 'Make a report with charts from ',
    art: (
      <>
        <rect x="13" y="8" width="38" height="33" {...paper} />
        <rect x="18" y="27" width="5" height="9" rx="1" fill={LINE} />
        <rect x="26" y="22" width="5" height="14" rx="1" fill={LINE} />
        <rect x="34" y="17" width="5" height="19" rx="1" fill={PURPLE} />
        <rect x="42" y="13" width="5" height="23" rx="1" fill={DEEP} />
      </>
    ),
  },
];

export function MakeArt({ art }: { art: ReactNode }) {
  return (
    <svg className="b-makeart" viewBox="0 0 64 48" aria-hidden="true">
      {art}
    </svg>
  );
}

/** Starts a new chat with the first words of a job in the box. */
export function useMake() {
  const navigate = useNavigate();
  return ({ draft }: Pick<Makeable, 'draft'>) => navigate('/pair', { state: { draft } });
}

/** A row of things to start with, which scrolls when there is no room for all. */
export function MakeRow() {
  const make = useMake();
  const list = useRef<HTMLUListElement>(null);
  const scroll = (way: 1 | -1) =>
    list.current?.scrollBy({ left: way * list.current.clientWidth * 0.8, behavior: 'smooth' });
  return (
    <section className="b-makes">
      <div className="b-shelf-h">
        <h2 className="b-h2">Make something new</h2>
        <span className="b-grow" />
        <IconBtn icon="back" label="Back" className="b-sm" onClick={() => scroll(-1)} />
        <IconBtn icon="right" label="More" className="b-sm" onClick={() => scroll(1)} />
      </div>
      <ul ref={list}>
        {MAKEABLE.map((item) => (
          <li key={item.id}>
            <button type="button" onClick={() => make(item)}>
              <MakeArt art={item.art} />
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
