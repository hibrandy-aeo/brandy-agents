import { AsyncLocalStorage } from 'node:async_hooks';

const place = new AsyncLocalStorage();

/** The folder a tool works in. A program that serves several chats says it for each call. */
export const here = () => place.getStore()?.folder || process.cwd();
/** Where our launcher of Claude Code keeps the name of the chat, because Claude Code doesn't say it. */
export const jobFile = () => place.getStore()?.jobFile || process.env.BRANDY_JOB_FILE;
export const workingIn = (where, run) => place.run(where, run);
