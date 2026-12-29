import type { RecipeDto } from '@aaif/goose-acp-client';

export type Recipe = RecipeDto & {
  scheduledJobId?: string;
  isScheduledExecution?: boolean;
};
