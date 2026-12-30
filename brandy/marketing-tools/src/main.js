#!/usr/bin/env node
// One program, seventeen jobs: the marketing tools (default), the few of them that the main chat of a
// brand needs ("lead"), web search ("search"), what agents remember ("memory"), leading the other
// agents ("threads"), the helper of the user ("buddy"), the user's Chrome ("chrome"), all of these in one program for all chats
// ("shared"), a connection to a web API ("api"), the check that runs before every tool call ("guard"),
// the way to the Claude Code that the user has installed ("claude"), the way to the program of another
// plan ("plan") and the check before its tool calls ("plan-guard"), reading the colors and logo of a
// website for the Brand page ("look"), the text of one PDF ("pdf"), a terminal of the side panel
// ("terminal"), the "brandy" command of the user's own terminal ("cli"), and the line to Chrome, which
// Chrome starts with the extension's address.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { apiServer, readOptions } from './api.js';
import { runHost } from './chrome/host.js';
import { buddyServer } from './buddy.js';
import { usualConfigDir } from './chrome/place.js';
import { chromeServer } from './chrome/server.js';
import { printPdf } from './files/pdf.js';
import { runGuard } from './guard-hook.js';
import { memoryServer } from './memory.js';
import { searchServer } from './search.js';
import { LEAD, MARKETING, serve } from './server.js';
import { installGuard } from './guard.js';
import { runShared } from './shared.js';
import { lookFromSite } from './studio/site-look.js';
import { threadsServer } from './team.js';

const [job, ...rest] = process.argv.slice(2);
if (job === 'guard') {
  runGuard(rest[0]).then(
    (code) => (process.exitCode = code),
    (error) => {
      process.stderr.write(String(error?.message || error));
      process.exitCode = 1;
    }
  );
} else if (job === 'shared') {
  runShared(process.env);
} else if (job === 'api') {
  const options = readOptions(rest);
  serve(apiServer(options, process.env[options.keyEnv] ?? ''));
} else if (job === 'search') {
  serve(searchServer(process.env.BRANDY_CONFIG_DIR));
} else if (job === 'memory') {
  serve(memoryServer(process.env.BRANDY_CONFIG_DIR, process.cwd()));
} else if (job === 'threads') {
  serve(threadsServer(process.env.BRANDY_CONFIG_DIR));
} else if (job === 'buddy') {
  serve(buddyServer(process.env.BRANDY_CONFIG_DIR));
} else if (job === 'claude') {
  // Half of this program's size, so it is a file of its own that no other job has to carry.
  const [file = path.join(import.meta.dirname, '../../claude-agent/src/run.js'), only] = rest;
  const { runClaude } = await import(pathToFileURL(file));
  // Loading it has already brought Anthropic's part from npm, and "get" asks for no more than that.
  if (only !== 'get') await runClaude(process.env.BRANDY_CONFIG_DIR);
} else if (job === 'plan') {
  const { runPlan } = await import('../../plan-agent/src/run.js');
  const itself = /^brandy-tools/.test(path.basename(process.execPath)) ? [] : [process.argv[1]];
  await runPlan(rest[0], process.env.BRANDY_CONFIG_DIR, { file: process.execPath, args: itself });
} else if (job === 'plan-guard') {
  const { runPlanGuard } = await import('../../plan-agent/src/guard.js');
  await runPlanGuard(rest[0]);
} else if (job === 'look') {
  installGuard();
  lookFromSite(rest[0] ?? '').then(
    ({ look }) => process.stdout.write(JSON.stringify(look)),
    (error) => {
      process.exitCode = 1;
      process.stderr.write(String(error?.message || error));
    }
  );
} else if (job === 'pdf') {
  await printPdf(rest[0], Number(rest[1]));
} else if (job === 'terminal') {
  const { runTerminal } = await import('./terminal.js');
  await runTerminal(rest.slice(1), rest[0]);
  process.exit(0);
} else if (job === 'cli') {
  const { runCli } = await import('./cli/run.js');
  process.exit(await runCli(rest));
} else if (job === 'chrome') {
  serve(chromeServer(process.env.BRANDY_CONFIG_DIR));
} else if (job?.startsWith('chrome-extension://')) {
  runHost(usualConfigDir(), job);
} else {
  installGuard();
  serve(job === 'lead' ? LEAD : MARKETING);
}
