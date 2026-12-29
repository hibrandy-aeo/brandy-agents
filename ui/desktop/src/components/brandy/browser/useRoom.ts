import { useEffect, useState, type RefObject } from 'react';
import type { Box } from '../../../brandy/api';

const api = window.electron.brandy.browser;
const LOOK_MS = 80;
/** Where to look whether something lies on top, as parts of the width and the height. */
const POINTS = [0.02, 0.2, 0.4, 0.6, 0.8, 0.98];

function boxOf(el: HTMLElement): Box {
  const { x, y, width, height } = el.getBoundingClientRect();
  return { x, y, width, height };
}

const isCovered = (el: HTMLElement, { x, y, width, height }: Box): boolean =>
  POINTS.some((across) =>
    POINTS.some((down) => {
      const hit = document.elementFromPoint(x + width * across, y + height * down);
      return !!hit && !el.contains(hit);
    })
  );

const afterPaint = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  );

/**
 * The page of a site is not part of our own page: it lies on top of everything here. So it has to
 * follow its place in the panel, and to leave when a menu or a window of the app comes over it.
 * Then a picture of it takes its place.
 */
export function useRoom(room: RefObject<HTMLElement | null>, id: number, hasPage: boolean): string {
  const [picture, setPicture] = useState('');

  useEffect(() => {
    if (!hasPage) return;
    let last = '';
    let covered = false;
    let left = false;

    const hide = async () => {
      const image = await api.picture(id).catch(() => '');
      if (left || !covered) return;
      setPicture(image);
      await afterPaint();
      if (!left && covered) await api.place(null);
    };
    const show = async (box: Box) => {
      await api.place(box);
      await afterPaint();
      if (!left && !covered) setPicture('');
    };
    const look = () => {
      const el = room.current;
      if (!el) return;
      const box = boxOf(el);
      const now = isCovered(el, box);
      const state = now ? 'covered' : Object.values(box).join();
      if (state === last) return;
      last = state;
      covered = now;
      void (now ? hide() : show(box));
    };

    look();
    const timer = setInterval(look, LOOK_MS);
    const menus = new MutationObserver(look);
    menus.observe(document.body, { childList: true });
    return () => {
      left = true;
      clearInterval(timer);
      menus.disconnect();
      setPicture('');
      void api.place(null);
    };
  }, [room, id, hasPage]);

  return picture;
}
