/** Endings of files with code in them, and the language that colors them. */
const LANGUAGES: Record<string, string> = {
  bash: 'bash',
  bat: 'batch',
  c: 'c',
  cc: 'cpp',
  cfg: 'ini',
  cmd: 'batch',
  conf: 'ini',
  cpp: 'cpp',
  cs: 'csharp',
  css: 'css',
  dart: 'dart',
  diff: 'diff',
  go: 'go',
  gradle: 'gradle',
  graphql: 'graphql',
  h: 'c',
  hpp: 'cpp',
  htm: 'markup',
  html: 'markup',
  ini: 'ini',
  java: 'java',
  js: 'javascript',
  json: 'json',
  jsonl: 'json',
  jsx: 'jsx',
  kt: 'kotlin',
  less: 'less',
  liquid: 'liquid',
  lua: 'lua',
  markdown: 'markdown',
  md: 'markdown',
  mjs: 'javascript',
  patch: 'diff',
  php: 'php',
  ps1: 'powershell',
  py: 'python',
  r: 'r',
  rb: 'ruby',
  rs: 'rust',
  sass: 'sass',
  scss: 'scss',
  sh: 'bash',
  sql: 'sql',
  svelte: 'markup',
  svg: 'markup',
  swift: 'swift',
  toml: 'toml',
  ts: 'typescript',
  tsx: 'tsx',
  vue: 'markup',
  xml: 'markup',
  yaml: 'yaml',
  yml: 'yaml',
};
const NAMES: Record<string, string> = { dockerfile: 'docker', makefile: 'makefile' };

const endingOf = (name: string) => /\.([^./\\]+)$/.exec(name)?.[1].toLowerCase() ?? '';

/** Undefined for a file that is not code. */
export const languageOfFile = (name: string): string | undefined =>
  LANGUAGES[endingOf(name)] ?? NAMES[name.toLowerCase()];

/** What a model calls the language of a block of code, in the words of the highlighter. */
export const languageCalled = (name: string): string =>
  LANGUAGES[name.toLowerCase()] ?? name.toLowerCase();

const SHOWN_AS: Record<string, string> = {
  bash: 'Terminal',
  batch: 'Terminal',
  cpp: 'C++',
  csharp: 'C#',
  css: 'CSS',
  diff: 'Changes',
  docker: 'Dockerfile',
  go: 'Go',
  graphql: 'GraphQL',
  ini: 'Settings',
  javascript: 'JavaScript',
  json: 'JSON',
  jsx: 'React',
  less: 'Less',
  markup: 'HTML',
  php: 'PHP',
  powershell: 'PowerShell',
  scss: 'SCSS',
  sql: 'SQL',
  text: 'Text',
  toml: 'TOML',
  tsx: 'React',
  typescript: 'TypeScript',
  yaml: 'YAML',
};

/** The name of a language for people. */
export const languageTitle = (language: string): string =>
  SHOWN_AS[language] ?? language.charAt(0).toUpperCase() + language.slice(1);
