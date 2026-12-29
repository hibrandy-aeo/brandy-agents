export const LOCAL_PROVIDER = 'local';

/** Its models run on the user's own graphics card. */
export const isOnThisComputer = (provider: string) =>
  [LOCAL_PROVIDER, 'ollama', 'lmstudio'].includes(provider);

/** "unsloth/Qwen3.5-9B-GGUF:Q4_K_M" is "Qwen 3.5 9B" to the user. */
export function modelName(id: string): string {
  const file = id.split(':')[0].split('/').pop()!;
  return file
    .replace(/[-_.]?(gguf|mlx|instruct|q\d\w*)$/i, '')
    .replace(/[-_]?gguf$/i, '')
    .replace(/[-_]+/g, ' ')
    .replace(/^([A-Za-z]{3,})(\d)/, '$1 $2')
    .trim();
}
