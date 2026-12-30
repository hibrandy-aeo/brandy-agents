import { Fragment, useRef, useState, type KeyboardEvent, type ReactElement } from 'react';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import type { IconName } from './marks';
import { Icon, IconBtn } from './ui';

export interface MenuItem {
  icon: IconName;
  label: string;
  onSelect?: () => void;
  /** What it is set to now. */
  hint?: string;
  disabled?: boolean;
  /** Starts a new part of the menu under this name. */
  heading?: string;
  /** Set off from what stands above it. */
  apart?: boolean;
  /** Does it at once while the menu is open or its row has the focus. */
  shortcut?: string;
  /** Opens a menu of its own beside this one. */
  items?: MenuItem[];
}

const isPlain = ({ ctrlKey, metaKey, altKey }: KeyboardEvent) => !ctrlKey && !metaKey && !altKey;

export const itemForKey = (items: MenuItem[], event: KeyboardEvent): MenuItem | undefined =>
  isPlain(event)
    ? items.find(
        ({ shortcut, disabled }) => !disabled && shortcut?.toLowerCase() === event.key.toLowerCase()
      )
    : undefined;

function Items({ items, choose }: { items: MenuItem[]; choose: (item: MenuItem) => void }) {
  return items.map((item) => (
    <Fragment key={item.label}>
      {item.apart && <Dropdown.Separator />}
      {item.heading && <Dropdown.Label className="b-menu-h">{item.heading}</Dropdown.Label>}
      {item.items ? (
        <Dropdown.Sub>
          <Dropdown.SubTrigger disabled={item.disabled}>
            <Icon name={item.icon} />
            {item.label}
            <Icon name="right" className="b-s b-menu-on" />
          </Dropdown.SubTrigger>
          <Dropdown.Portal>
            <Dropdown.SubContent
              className="b-pop b-menu"
              sideOffset={6}
              alignOffset={-7}
              collisionPadding={12}
            >
              <Items items={item.items} choose={choose} />
            </Dropdown.SubContent>
          </Dropdown.Portal>
        </Dropdown.Sub>
      ) : (
        <Dropdown.Item disabled={item.disabled} onSelect={() => choose(item)}>
          <Icon name={item.icon} />
          {item.label}
          {item.hint && <small>{item.hint}</small>}
          {item.shortcut && <kbd>{item.shortcut}</kbd>}
        </Dropdown.Item>
      )}
    </Fragment>
  ));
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
  const [open, setOpen] = useState(false);
  const chosen = useRef<MenuItem | null>(null);
  const choose = (item: MenuItem) => {
    chosen.current = item;
  };
  return (
    <Dropdown.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onOpen?.();
      }}
    >
      <Dropdown.Trigger asChild>{button}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          className="b-pop b-menu"
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={12}
          onKeyDownCapture={(event) => {
            // Keys pressed in a menu that was opened from this one arrive here too.
            const mine = event.currentTarget.contains(event.target as Node);
            const item = mine && itemForKey(items, event);
            if (!item) return;
            event.preventDefault();
            event.stopPropagation();
            choose(item);
            setOpen(false);
          }}
          // The menu gives focus back to its button here. Anything that opens has to come after.
          onCloseAutoFocus={() => {
            const run = chosen.current?.onSelect;
            chosen.current = null;
            if (run) setTimeout(run);
          }}
        >
          <Items items={items} choose={choose} />
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
