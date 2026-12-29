import type { MessageUsage } from '../../../types/message';
import {
  formatCost,
  formatDuration,
  formatPercent,
  formatTokenCount,
  formatTokensPerSecond,
  tokensPerSecond,
} from '../../../utils/usageFormatting';
import { isOnThisComputer } from '../modelNames';
import { planOf } from '../models/services';
import { Sheet } from '../ui';

type Fact = [name: string, value: string];

function costOf({ cost, costSource }: MessageUsage, provider: string | null): string | null {
  if (cost == null || (provider && isOnThisComputer(provider))) return null;
  const plan = provider && planOf(provider);
  if (plan) return `Included in your ${plan} plan`;
  return costSource === 'estimated' ? `About ${formatCost(cost)}` : formatCost(cost);
}

export function factsOf(usage: MessageUsage | null | undefined, provider: string | null): Fact[] {
  if (!usage) return [];
  const {
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    elapsedMs,
    timeToFirstTokenMs,
  } = usage;
  const speed = tokensPerSecond(outputTokens, elapsedMs);
  const again =
    cacheReadTokens && inputTokens
      ? `${formatTokenCount(cacheReadTokens)} (${formatPercent(cacheReadTokens, inputTokens)})`
      : null;
  const facts: [string, string | null][] = [
    ['Tokens read', inputTokens == null ? null : formatTokenCount(inputTokens)],
    ['Already known from before', again],
    ['Kept for next time', cacheWriteTokens ? formatTokenCount(cacheWriteTokens) : null],
    ['Tokens written', outputTokens == null ? null : formatTokenCount(outputTokens)],
    ['Time to start', timeToFirstTokenMs == null ? null : formatDuration(timeToFirstTokenMs)],
    ['Total time', elapsedMs == null ? null : formatDuration(elapsedMs)],
    ['Speed', speed === null ? null : `${formatTokensPerSecond(speed)} tokens a second`],
    ['Cost', costOf(usage, provider)],
  ];
  return facts.filter((fact): fact is Fact => fact[1] !== null);
}

export const hasDetails = (usage: MessageUsage | null | undefined, logs: string[]) =>
  logs.length > 0 || factsOf(usage, null).length > 0;

/** What one answer took. */
export function DetailsSheet({
  usage,
  logs,
  provider,
  onClose,
}: {
  usage: MessageUsage | null | undefined;
  logs: string[];
  provider: string | null;
  onClose: () => void;
}) {
  return (
    <Sheet label="About this answer" onClose={onClose}>
      <h2 className="b-h2">About this answer</h2>
      {usage?.isCompaction && (
        <p className="b-sheet-p">Here the app summed up the older part of the chat.</p>
      )}
      <dl className="b-facts">
        {factsOf(usage, provider).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {logs.length > 0 && (
        <ul className="b-facts-logs">
          {logs.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
