/** Tells the agents' engine where the services answer that run in this app. */
import fs from 'node:fs';
import path from 'node:path';

const told: Record<string, string> = {};

export function tellEngine(env: Record<string, string>): void {
  Object.assign(told, env);
}

interface Service {
  /** A service with a name that the engine knows takes the place of its own. */
  name: string;
  display_name: string;
  description: string;
  /** The variable that holds the key. */
  api_key_env: string;
  base_url: string;
  catalog_provider_id?: string;
  timeout_seconds: number;
}

const fileOf = (configDir: string, name: string) =>
  path.join(configDir, 'custom_providers', `${name}.json`);

/** The engine reads which services there are only when it starts. */
export function introduceService(configDir: string, service: Service): void {
  const file = fileOf(configDir, service.name);
  const usual = {
    engine: 'openai',
    models: [],
    supports_streaming: true,
    requires_auth: true,
    dynamic_models: true,
    skip_canonical_filtering: true,
  };
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ ...usual, ...service }, null, 2));
}

export function introduceEngine(
  configDir: string,
  address: { port: number; key: string } | null
): void {
  if (!address) return fs.rmSync(fileOf(configDir, 'local'), { force: true });
  tellEngine({ BRANDY_LOCAL_KEY: address.key });
  introduceService(configDir, {
    name: 'local',
    display_name: 'This computer',
    description: 'Models on this computer',
    api_key_env: 'BRANDY_LOCAL_KEY',
    base_url: `http://127.0.0.1:${address.port}/v1/chat/completions`,
    // A slow computer can read for a long time before the first word.
    timeout_seconds: 3600,
  });
}

/** A proxy of the company network cannot reach this computer, so the engine has to go around it. */
export function engineEnv(): Record<string, string> {
  const direct = [process.env.NO_PROXY ?? process.env.no_proxy, '127.0.0.1', 'localhost']
    .filter(Boolean)
    .join(',');
  return { ...told, NO_PROXY: direct, no_proxy: direct };
}
