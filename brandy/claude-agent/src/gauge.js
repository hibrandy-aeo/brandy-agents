// Writes down how full each chat is, how much of the plan is used and what the models are called, for
// the app to show. The engine has no place for any of it.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export class Gauge {
  constructor(configDir, job) {
    this.dir = path.join(configDir, 'brandy', 'claude-gauge');
    this.job = job;
    mkdirSync(this.dir, { recursive: true });
  }

  /** Takes the numbers out of a message. Answers whether it was only about them. */
  read(message) {
    if (message.method === 'quota/status_update') {
      this.save('plan', { at: Date.now(), limits: limitsOf(message.params.pools) });
      return true;
    }
    const choices = message.result?.configOptions?.find(({ id }) => id === 'model')?.options;
    if (choices?.length) this.save('models', Object.fromEntries(choices.map(({ value, name }) => [value, name])));
    const update = message.method === 'session/update' && message.params.update;
    if (update?.sessionUpdate === 'usage_update' && this.job.id)
      this.save(`chat-${this.job.id}`, { used: update.used, size: update.size });
    return false;
  }

  save(name, numbers) {
    try {
      writeFileSync(path.join(this.dir, `${name}.json`), JSON.stringify(numbers));
    } catch (error) {
      console.error(error);
    }
  }
}

const limitsOf = (pools) =>
  pools
    .filter(({ poolId }) => poolId !== 'extra_usage')
    .flatMap(({ poolId, label, meters }) =>
      meters
        .filter(({ usedPercent }) => usedPercent !== undefined)
        .map((meter) => ({ name: poolId === 'plan' ? meter.label : label, used: meter.usedPercent, resetsAt: meter.resetsAt }))
    );
