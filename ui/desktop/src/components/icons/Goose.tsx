// The Brandy "Rising spark" mark: an orange spark with a purple trail.
const SPARK = 'M64 4 Q69.1 30.9 96 36 Q69.1 41.1 64 68 Q58.9 41.1 32 36 Q58.9 30.9 64 4 Z';

export function Goose({ className = '' }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <g stroke="#7157ff" strokeLinecap="round">
        <path d="M12 90 L40 62" strokeWidth="12" />
        <path d="M12 62 L22 52" strokeWidth="9" />
        <path d="M40 90 L50 80" strokeWidth="9" />
      </g>
      <path d={SPARK} fill="#ff6a2b" />
    </svg>
  );
}
