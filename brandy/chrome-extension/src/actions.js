// What the app can ask for, in Chrome and in its own browser. Each answer is plain data; the app
// decides what an agent gets to see.
import { DialogOpen, Told } from './page-session.js';

async function target(tab, ref, work) {
  try {
    return await work(await tab.locate(ref));
  } catch (error) {
    if (error.message.includes('GONE')) throw new Told(`${ref} is not on the page any more. Read the page again.`);
    throw error;
  }
}

const sameName = async (page, at, expect) => {
  const now = await page.call(at.frame, 'describe', at.n);
  if (expect !== undefined && now.name !== expect) throw new Told('The page changed in the meantime. Read it again.');
};

const SCROLLS = ['down', 'up', 'top', 'bottom'];

export function actionsOn(tabs) {
  /** The page after something happened, or the question that it asks first. */
  async function after(id, page, work, { settle, links } = {}) {
    let text = '';
    const { status, dialog, opened } = await tabs.during(id, async () => {
      try {
        await work?.();
        const status = await page.settle(settle);
        text = await page.read({ links });
        return { status };
      } catch (error) {
        if (error instanceof DialogOpen) return { dialog: { type: error.dialog.type, message: error.dialog.message } };
        throw error;
      }
    });
    const notes = page.notes.splice(0);
    if (page.chooser) {
      page.chooser = null;
      notes.push('That button asks for a file. To add one, use attach with the same control.');
    }
    if (status) tabs.note(id, { url: status.url, title: status.title });
    const { url = '', title = '' } = (await tabs.get(id)) ?? {};
    return { tab: id, url, title, text, notes, dialog, opened: opened.filter((tab) => tab !== id) };
  }

  async function own(id, session) {
    const tab = await tabs.get(id);
    if (!tab || (!tab.shared && tab.session !== session)) throw new Told(tabs.NOT_YOURS);
    return tabs.page(id);
  }
  const on = async ({ tab, session }, work) => {
    const page = await own(tab, session);
    return page.run(() => work(page));
  };

  return {
    async open({ session, url, tab }) {
      const { protocol } = new URL(url);
      if (protocol !== 'https:' && protocol !== 'http:') throw new Told('Only web pages can be opened.');
      const id = tab ?? (await tabs.open(session));
      const page = await own(id, session);
      return page.run(() =>
        after(
          id,
          page,
          async () => {
            await page.main();
            const { errorText } = await page.send('Page.navigate', { url });
            if (errorText && !/ERR_ABORTED/.test(errorText)) {
              if (!tab) await tabs.close(id);
              throw new Told(`That page did not open (${errorText.replace('net::', '')}). Check the address.`);
            }
          },
          { settle: { first: 500, most: 12_000 } }
        )
      );
    },
    async tabs({ session }) {
      const list = await tabs.all();
      return list.filter((tab) => tab.shared || tab.session === session).map(({ id, url, title, shared }) => ({ tab: id, url, title, shared }));
    },
    read: ({ tab, session, links }) => on({ tab, session }, (page) => after(tab, page, undefined, { links, settle: { first: 0, most: 5000 } })),
    describe: ({ tab, session, ref }) => on({ tab, session }, (page) => target(page, ref, ({ frame, n }) => page.call(frame, 'describe', n))),
    /** What the keys would go to now. */
    async active(args) {
      return on(args, async (page) => {
        const main = await page.main();
        const inside = await page.call(main, 'inFrame');
        return { inside, control: await page.call(main, 'describeActive') };
      });
    },
    click: ({ tab, session, ref, expect }) =>
      on({ tab, session }, (page) =>
        after(tab, page, () =>
          target(page, ref, async (at) => {
            await sameName(page, at, expect);
            const url = await page.call(at.frame, 'newTabOf', at.n);
            await (url ? tabs.openNext(tab, url) : page.click(at));
          })
        )
      ),
    type: ({ tab, session, ref, text }) => on({ tab, session }, (page) => after(tab, page, () => target(page, ref, (at) => page.type(at, text)))),
    key: ({ tab, session, key }) =>
      on({ tab, session }, (page) =>
        after(tab, page, async () => {
          if (key !== 'Back') return page.key(key);
          const { currentIndex, entries } = await page.send('Page.getNavigationHistory');
          if (currentIndex < 1) throw new Told('There is no page to go back to.');
          await page.send('Page.navigateToHistoryEntry', { entryId: entries[currentIndex - 1].id });
        })
      ),
    scroll: ({ tab, session, to }) =>
      on({ tab, session }, async (page) => {
        if (!SCROLLS.includes(to)) throw new Told(`Scroll ${SCROLLS.join(', ')}.`);
        let moved = false;
        const result = await after(tab, page, async () => ({ moved } = await page.call(await page.main(), 'scroll', to)));
        if (!moved) result.notes.push(to === 'up' || to === 'top' ? 'This is the top already.' : 'This is the end already.');
        return result;
      }),
    look: ({ tab, session }) => on({ tab, session }, async (page) => ({ ...(await page.status()), data: await page.picture() })),
    attach: ({ tab, session, ref, file }) => on({ tab, session }, (page) => after(tab, page, () => target(page, ref, (at) => page.attachFile(at, file)))),
    answer: ({ tab, session, accept }) => on({ tab, session }, (page) => after(tab, page, () => page.answer(accept))),
    async close({ tab, session }) {
      await own(tab, session);
      await tabs.close(tab);
      return { closed: true };
    },
    ...(tabs.signIn && {
      async sign_in({ tab, session }) {
        await own(tab, session);
        const login = await tabs.loginFor(tab, session);
        return on({ tab, session }, async (page) => {
          let note = '';
          const result = await after(tab, page, async () => (note = await tabs.signIn(tab, login)), { settle: { first: 1500, most: 12_000 } });
          result.notes.unshift(note);
          return result;
        });
      },
    }),
  };
}
