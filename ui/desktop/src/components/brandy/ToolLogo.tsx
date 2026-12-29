import type { ExtensionConfig } from '../../types/extensions';
import { TOOLS, type Tool } from './tools/catalog';

const FILES = import.meta.glob<string>('../../assets/logos/*.webp', {
  eager: true,
  import: 'default',
  query: '?url',
});

const PICTURES = new Map(
  Object.entries(FILES).map(([file, url]) => [file.replace(/^.*\/|\.webp$/g, ''), url])
);

const keyOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

export const toolLogo = (tool: Tool): string | undefined => PICTURES.get(keyOf(tool.name));

/**
 * Services whose name does not begin with the company that they belong to.
 * Anthropic's logo needs its written permission, so Claude has no picture and shows a letter.
 */
const COMPANY: Record<string, string> = {
  chatgpt: 'openai',
  chatgpt_codex: 'openai',
  codex: 'openai',
  gemini: 'google',
  claude: 'anthropic',
  copilot: 'github_copilot',
  muse_code: 'meta',
  'pi-acp': 'google',
  'codex-acp': 'xai',
  gcp_vertex_ai: 'googlecloud',
  sagemaker_tgi: 'aws',
  alibaba: 'qwen',
  moonshot: 'moonshotai',
  zhipuai: 'zhipu',
  kimi: 'moonshotai',
};

/** Tries the whole name of a service first, then a shorter one, as in "xiaomi-token-plan-cn". */
export function modelLogo(service: string): string | undefined {
  for (
    let name = service.replace(/^(catalog|custom)_/, '');
    name;
    name = name.replace(/(^|[-_])[^-_]*$/, '')
  ) {
    const picture = PICTURES.get(`model${keyOf(COMPANY[name] ?? name)}`);
    if (picture) return picture;
  }
  return undefined;
}

/** Who made a model, by what its name holds. The more telling names come first. */
const MAKERS: [RegExp, string][] = [
  [/claude/i, 'anthropic'],
  [/gpt|codex|\bo[1-9]\b|whisper/i, 'openai'],
  [/gemma/i, 'gemma'],
  [/gemini/i, 'google'],
  [/ornith/i, 'ornith'],
  [/bonsai|prism/i, 'prismml'],
  [/qwen|qwq/i, 'qwen'],
  [/muse|llama/i, 'meta'],
  [/grok/i, 'xai'],
  [/deepseek/i, 'deepseek'],
  [/mi[sx]tral|magistral|devstral|codestral|voxtral/i, 'mistral'],
  [/kimi|moonshot/i, 'moonshotai'],
  [/\bglm/i, 'zai'],
  [/minimax/i, 'minimax'],
  [/nemotron/i, 'nvidia'],
  [/granite/i, 'ibm'],
  [/\bphi\b/i, 'microsoft'],
  [/command|aya\b|cohere/i, 'cohere'],
];

/** The logo of whoever made this model, else of the service that it comes from. */
export function madeBy(model: string, service?: string): string | undefined {
  const maker = MAKERS.find(([name]) => name.test(model))?.[1];
  return (maker && modelLogo(maker)) ?? (service ? modelLogo(service) : undefined);
}

function addressOf(config: ExtensionConfig): string | undefined {
  if (config.type === 'streamable_http') return config.uri;
  if (config.type !== 'stdio' || config.cmd !== 'brandy-tools') return undefined;
  const args = config.args ?? [];
  return args[args.indexOf('--base') + 1];
}

/** Goes by the address, so nobody can borrow a known logo by using its name. */
export function connectionLogo(config: ExtensionConfig): string | undefined {
  const address = addressOf(config);
  const tool = TOOLS.find(
    (tool) =>
      !tool.through &&
      // A second account has a name that goes on, such as "Notion (Moss)".
      keyOf(config.name).startsWith(keyOf(tool.name)) &&
      (tool.url === address || (tool.url.includes('{site}') && !!address))
  );
  return tool && toolLogo(tool);
}

export function ToolLogo({ name, picture }: { name: string; picture?: string }) {
  if (picture) return <img className="b-toollogo" src={picture} alt="" draggable={false} />;
  return (
    <span className="b-mono" aria-hidden="true">
      {name
        .replace(/[^\p{L}\p{N}]/gu, '')
        .slice(0, 1)
        .toUpperCase()}
    </span>
  );
}
