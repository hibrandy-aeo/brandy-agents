import { forwardRef, useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../utils';
import { ICONS, markOf, SPARK, type IconName } from './marks';

export function Icon({ name, className }: { name: IconName; className?: string }) {
  const Line = ICONS[name];
  // The sizes and the thickness of the lines are in the style sheet.
  return <Line aria-hidden="true" className={cn('b-ic', className)} />;
}

export function Spark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn('b-spark', className)}>
      <path d={SPARK} />
    </svg>
  );
}

const FACES = 3;

/** The mark of an agent, or of several that share a thread. The empty name is Brandy. */
export function Face({ agent, className }: { agent: string; className?: string }) {
  const team = agent.split(', ');
  if (team.length > 1) {
    return (
      <span className={cn('b-faces', className)} title={agent}>
        {team.slice(0, FACES).map((one) => (
          <Face key={one} agent={one} className={className} />
        ))}
      </span>
    );
  }
  const { tone, shape } = markOf(agent);
  return (
    <span className={cn('b-face', `b-t-${tone}`, className)} title={agent || 'Brandy'}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {shape}
      </svg>
    </span>
  );
}

export function Logo({ white = false, className }: { white?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={cn('b-logo', white && 'b-white', className)}
    >
      <path className="b-tr" d="M12 90L40 62" strokeWidth="12" />
      <path className="b-tr" d="M12 62L22 52M40 90L50 80" strokeWidth="9" />
      <path
        className="b-sp"
        d="M64 4Q69.1 30.9 96 36Q69.1 41.1 64 68Q58.9 41.1 32 36Q58.9 30.9 64 4Z"
      />
    </svg>
  );
}

/** The logo, huge and cropped, behind the purple fields. */
export function FieldArt() {
  return (
    <svg className="b-art" viewBox="0 0 520 420" aria-hidden="true">
      <path className="b-r" d="M40 470L262 248" strokeWidth="86" />
      <path className="b-r" d="M20 262L104 178M250 470L340 380" strokeWidth="64" />
      <path
        className="b-sp"
        d="M372 -36Q398 104 538 130Q398 156 372 296Q346 156 206 130Q346 104 372 -36Z"
      />
    </svg>
  );
}

/** A workflow at a glance: one rising stroke per step, one spark wherever it stops for an OK. */
export function Trail({ steps }: { steps: { approve: boolean }[] }) {
  const stops = steps.filter((step) => step.approve).length;
  let x = 0;
  const parts = steps.map((step, index) => {
    const stroke = <path key={index} className="b-s" d={`M${x + 3} 17L${x + 12} 6`} />;
    x += 13;
    if (!step.approve) return stroke;
    const spark = (
      <path
        key={`${index}-ok`}
        className="b-k"
        transform={`translate(${x + 1} 4.5) scale(.62)`}
        d={SPARK}
      />
    );
    x += 17;
    return [stroke, spark];
  });
  const label = `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}, ${
    stops ? `stops ${stops} ${stops > 1 ? 'times' : 'time'} for your OK` : 'no stops'
  }`;
  return (
    <svg
      className="b-trail"
      width={x + 4}
      height="22"
      viewBox={`0 0 ${x + 4} 22`}
      role="img"
      aria-label={label}
    >
      {parts}
    </svg>
  );
}

type BtnLook = 'plain' | 'primary' | 'ink' | 'paper';
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  look?: BtnLook;
  icon?: IconName;
}

export const Btn = forwardRef<HTMLButtonElement, BtnProps>(function Btn(
  { look = 'plain', icon, className, children, type = 'button', ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'b-btn',
        look !== 'plain' && (look === 'paper' ? 'b-paper-btn' : `b-${look}`),
        className
      )}
      {...rest}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
});

interface IconBtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  label: string;
}

export const IconBtn = forwardRef<HTMLButtonElement, IconBtnProps>(function IconBtn(
  { icon, label, className, type = 'button', ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn('b-ibtn', className)}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon name={icon} />
    </button>
  );
});

export function Toggle({
  label,
  on,
  onChange,
  disabled,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      className="b-switch"
      onClick={() => onChange(!on)}
    >
      <i />
    </button>
  );
}

const FOCUSABLE =
  'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex="0"]';

/** The sheets on screen, the newest last. */
const openSheets: { close: () => void }[] = [];

/** Pages stay mounted when the user goes elsewhere, and their sheets must not follow. */
export const closeSheets = () => [...openSheets].forEach((sheet) => sheet.close());

/** Centred panel over the app. Escape and a click outside close it, and Tab stays inside. */
export function Sheet({
  label,
  onClose,
  size = 'normal',
  className,
  children,
}: {
  label: string;
  onClose: () => void;
  size?: 'normal' | 'wide' | 'window' | 'top';
  className?: string;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  const onKeyDown = (event: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'preventDefault'>) => {
    if (event.key === 'Escape') {
      close.current();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = [...box.current!.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (item) => item.offsetParent !== null
    );
    const first = items[0];
    const last = items[items.length - 1];
    const outside = !box.current!.contains(document.activeElement);
    if (event.shiftKey && (outside || document.activeElement === first)) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && (outside || document.activeElement === last)) {
      event.preventDefault();
      first?.focus();
    }
  };
  const keys = useRef(onKeyDown);
  keys.current = onKeyDown;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const panel = box.current!;
    if (!panel.contains(before)) {
      (
        panel.querySelector<HTMLElement>('[data-first]') ??
        panel.querySelector<HTMLElement>(FOCUSABLE)
      )?.focus();
    }
    const sheet = { close: () => close.current() };
    openSheets.push(sheet);
    // Focus falls back to the page when the focused button gets disabled.
    const fromOutside = (event: KeyboardEvent) => {
      const inSheet = event.target instanceof Element && event.target.closest('.b-over');
      if (!inSheet && !event.defaultPrevented && openSheets.at(-1) === sheet) keys.current(event);
    };
    document.addEventListener('keydown', fromOutside);
    return () => {
      document.removeEventListener('keydown', fromOutside);
      openSheets.splice(openSheets.indexOf(sheet), 1);
      const now = document.activeElement;
      if (now === document.body || panel.contains(now)) before?.focus?.();
    };
  }, []);

  return createPortal(
    <div
      className={cn('b-over', size !== 'normal' && `b-${size}`)}
      onMouseDown={(event) => event.target === event.currentTarget && close.current()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') event.stopPropagation();
        // Keys pressed in a sheet that was opened from this one arrive here too.
        const mine = (event.target as Element).closest('.b-over') === event.currentTarget;
        if (mine && !event.defaultPrevented) onKeyDown(event);
      }}
    >
      <div
        ref={box}
        className={cn('b-sheet', className)}
        role="dialog"
        aria-modal="true"
        aria-label={label}
      >
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Only seen in a narrow window, where a list and what you picked from it take turns. */
export const BackToList = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" className="b-back" onClick={onClick}>
    <Icon name="back" className="b-s" />
    {label}
  </button>
);

/** A page inside the white pane, with its heading and main action. */
export function Page({
  title,
  description,
  actions,
  before,
  className,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** Above the heading, such as the way back. */
  before?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('b-page b-tools', className)}>
      {before}
      <div className="b-head">
        <div>
          <h1 className="b-h1">{title}</h1>
          {description && <p className="b-dim">{description}</p>}
        </div>
        <span className="b-grow" />
        {actions}
      </div>
      {children}
    </div>
  );
}

export const gb = (bytes: number): string => {
  const value = bytes / 1e9;
  if (value >= 100) return `${Math.round(value)} GB`;
  if (value >= 1) return `${value.toFixed(1)} GB`;
  return `${Math.max(0, Math.round(bytes / 1e6))} MB`;
};

/** A labelled input. The help line says what to write, not that it is required. */
export function Field({
  label,
  help,
  children,
}: {
  label: string;
  help?: ReactNode;
  children: ReactNode;
}) {
  return (
    <label className="b-fieldset">
      <span>{label}</span>
      {children}
      {help && <small>{help}</small>}
    </label>
  );
}

/** Two to four choices where one is always on. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: IconName }[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <span className="b-seg" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon name={option.icon} className="b-s" />}
          {option.label}
        </button>
      ))}
    </span>
  );
}

export function Tabs<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: IconName }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="b-tabs b-page-tabs" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.icon && <Icon name={option.icon} className="b-s" />}
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Problem({ children, onRetry }: { children: ReactNode; onRetry?: () => void }) {
  return (
    <p className="b-problem" role="alert">
      <span>{children}</span>
      {onRetry && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </p>
  );
}

/** Asks before something is gone. The button repeats what will happen. */
export function Confirm({
  title,
  text,
  action,
  dismiss = 'Keep',
  onConfirm,
  onClose,
}: {
  title: string;
  text: ReactNode;
  action: string;
  dismiss?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet label={title} onClose={onClose}>
      <h2 className="b-h2">{title}</h2>
      <p className="b-sheet-p">{text}</p>
      <div className="b-act b-end">
        <Btn onClick={onClose} data-first>
          {dismiss}
        </Btn>
        <Btn look="ink" onClick={onConfirm}>
          {action}
        </Btn>
      </div>
    </Sheet>
  );
}
