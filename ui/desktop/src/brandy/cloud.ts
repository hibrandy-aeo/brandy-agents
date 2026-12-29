/**
 * Lets the agents work with Brandy Cloud. The engine talks to this as if it were any service, so
 * the sign-in stays out of its files and the skills of other tools stay out of the plan.
 */
import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import type { CloudStandIn } from './api';
import { waitFor, type CloudAccount } from './cloudAccount';
import { leaner } from './leaner';
import { passOn, read, refuse, reply, whileListening } from './localServer';
import { introduceService } from './localService';
import type { OtherSkills } from './otherSkills';

export const CLOUD = 'brandy_cloud';
const PLACE = '/cloud/v1';
const PATIENCE = 10 * 60_000;
/** A job asks many times, with a pause for each tool, so this long without a question ends it. */
const JOB_IS_OVER = 20_000;
/** Answers that mean that the plan or the models are not what the app thinks. */
const OUT_OF_DATE = new Set(['allowance_used', 'no_plan', 'model_not_found']);

export class CloudRelay {
  private readonly key = crypto.randomBytes(24).toString('base64url');
  private over: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly account: CloudAccount,
    private readonly otherSkills: OtherSkills,
    private readonly onStandIn: (standIn: CloudStandIn) => void
  ) {}

  /** Always there, because the engine doesn't notice a sign-in while it runs. */
  introduce(configDir: string, port: number): Record<string, string> {
    introduceService(configDir, {
      name: CLOUD,
      display_name: 'Brandy Cloud',
      description: 'Strong models in the cloud, with a Brandy Cloud plan',
      api_key_env: 'BRANDY_CLOUD_KEY',
      base_url: `http://127.0.0.1:${port}${PLACE}/chat/completions`,
      timeout_seconds: 1800,
    });
    return { BRANDY_CLOUD_KEY: this.key };
  }

  handles = (url: string) => url.startsWith(`${PLACE}/`);

  async answer(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.headers.authorization !== `Bearer ${this.key}`) return refuse(res, 401, 'Not allowed');
    if (req.url === `${PLACE}/models`) return this.models(res);
    if (req.url !== `${PLACE}/chat/completions`) return refuse(res, 404, 'Not found');
    clearTimeout(this.over);
    try {
      await this.chat(req, res);
    } catch {
      // The engine then says what it says when a service can't be reached.
      res.destroy();
    }
    clearTimeout(this.over);
    this.over = setTimeout(() => void this.account.refresh(), JOB_IS_OVER).unref();
  }

  private models(res: ServerResponse): void {
    const { step, models } = this.account.state();
    if (step !== 'in') return refuse(res, 401, 'Not signed in (Brandy Cloud: not_signed_in)');
    const data = models.map(({ id, room }) => ({ id, object: 'model', meta: { n_ctx: room } }));
    reply(res, 200, { object: 'list', data });
  }

  private async chat(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const signal = whileListening(res);
    const session = String(req.headers['agent-session-id'] ?? '');
    const body = leaner(await this.otherSkills.leaveOut((await read(req)).toString('utf8')), {
      browserLater: true,
    });
    const send = () =>
      this.account.send('/v1/chat/completions', {
        method: 'POST',
        // One name for all steps of a job, so that the service reads repeated text only once.
        headers: { 'agent-session-id': session },
        body,
        signal,
      });
    const end = Date.now() + PATIENCE;
    let answer = await send();
    while (answer.status === 429 && Date.now() < end) {
      await answer.body?.cancel();
      await wait(waitFor(answer), undefined, { signal });
      answer = await send();
    }
    if (!answer.ok) return this.sayWhy(answer, res);
    this.noteStandIn(session, (JSON.parse(body) as { model: string }).model, answer);
    await passOn(answer, res);
  }

  private noteStandIn(session: string, asked: string, answer: Response): void {
    const why = answer.headers.get('x-brandy-fallback');
    if (why !== 'busy' && why !== 'pictures') return;
    const { models } = this.account.state();
    const nameOf = (model: string) => models.find(({ id }) => id === model)?.name ?? model;
    const answered = nameOf(answer.headers.get('x-brandy-model') ?? '');
    this.onStandIn({ session, asked: nameOf(asked), answered, why });
  }

  /** In the form that the engine reads, with a mark for what the app has better words for. */
  private async sayWhy(answer: Response, res: ServerResponse): Promise<void> {
    const { error } = (await answer.json()) as { error: { message: string; code: string } };
    // The engine shortens the job by itself then.
    if (error.code === 'context_length_exceeded' || answer.status === 413) {
      return reply(res, answer.status, { error });
    }
    if (error.code === 'not_signed_in') this.account.end();
    if (OUT_OF_DATE.has(error.code)) void this.account.refresh();
    // With any other number the engine would try again a few times, which changes nothing here.
    const final = answer.status < 500 && answer.status !== 429;
    refuse(res, final ? 401 : answer.status, `${error.message} (Brandy Cloud: ${error.code})`);
  }
}
