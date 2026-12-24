import {
  leaderboardQuerySchema,
  predictionBucketLabelSchema,
  predictionHistoryQuerySchema,
  submitPredictionSchema,
} from '@krikbuzz/shared';
import { z } from 'zod';

export {
  leaderboardQuerySchema,
  predictionBucketLabelSchema,
  predictionHistoryQuerySchema,
  submitPredictionSchema,
};

export const matchIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});
