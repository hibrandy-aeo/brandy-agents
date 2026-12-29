# Contributing

Thanks for helping. Small fixes can come as a pull request right away. For anything bigger, [write to us](mailto:hello@brandilite.com?subject=Support%20Inquiry%20for%20Brandy%20Agents) first, so nobody works for nothing.

## Before you send a pull request

```bash
cd ui && pnpm install && cd desktop
pnpm run lint:check
pnpm run format:check
pnpm run test:run
cd ../../brandy/marketing-tools && node --test test/*.test.js
cd ../claude-agent && bun install && node --test test/*.test.js
```

- Add a test when you fix a bug.
- Write texts in the app in plain words, short, and in US English. New texts go through `pnpm run i18n:extract`.
- Orange in the app means one thing only: something needs the user.
- Don't add usage tracking, or a step that sends, publishes, buys or deletes without asking.
- A new package needs a license that lets everyone pass it on. `node brandy/scripts/legal.mjs` stops when it doesn't know one.
- Changes to the engine belong in [Goose](https://github.com/aaif-goose/goose). We ship its official release as it is.

## Share a skill

You don't need to write code. See [skills/README.md](skills/README.md) for the form, the rules and what happens after you send it. Plugins are not open for submissions yet, because they can run programs on people's computers.

## Add a tool to the list

Tools are in `ui/desktop/src/components/brandy/tools/catalog.ts`. Use only an official address of the company, and say in the pull request how you checked that it answers.

## License of your work

You keep your copyright. By sending a change you agree that it is under the license of the part it belongs to: MIT for `brandy/marketing-tools` and `brandy/chrome-extension`, Apache-2.0 for the rest.
