import { Fragment, useRef, type ReactElement } from 'react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import type { IconName } from './marks';
import { Icon, IconBtn } from './ui';

export interface MenuItem {
  icon: IconName;
  label: string;
  onSelect: () => void;
  /** What it is set to now. */
  hint?: string;
  disabled?: boolean;
  /** Starts a new part of the menu under this name. */
  heading?: string;
  /** Set off from what stands above it. */
  apart?: boolean;
}

/** The less used actions of one thing, behind three dots. */
export function MoreMenu({
  label,
  items,
  button = <IconBtn icon="more" label={label} />,
  align = 'end',
  side = 'bottom',
  onOpen,
}: {
  label: string;
  items: MenuItem[];
  button?: ReactElement;
  align?: 'start' | 'end';
  side?: 'top' | 'bottom';
  onOpen?: () => void;
}) {
  const chosen = useRef<(() => void) | null>(null);
  return (
    <Dropdown.Root onOpenChange={(open) => open && onOpen?.()}>
      <Dropdown.Trigger asChild>{button}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          className="b-pop b-menu"
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={12}
          // The menu gives focus back to its button here. Anything that opens has to come after.
          onCloseAutoFocus={() => {
            const run = chosen.current;
            chosen.current = null;
            if (run) setTimeout(run);
          }}
        >
          {items.map((item) => (
            <Fragment key={item.label}>
              {item.apart && <Dropdown.Separator />}
              {item.heading && <Dropdown.Label className="b-menu-h">{item.heading}</Dropdown.Label>}
              <Dropdown.Item
                disabled={item.disabled}
                onSelect={() => (chosen.current = item.onSelect)}
              >
                <Icon name={item.icon} />
                {item.label}
                {item.hint && <small>{item.hint}</small>}
              </Dropdown.Item>
            </Fragment>
          ))}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
