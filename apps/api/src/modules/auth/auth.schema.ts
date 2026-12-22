import { z } from 'zod';
import { emailSchema, loginSchema, signupSchema, userProfileUpdateSchema } from '@krikbuzz/shared';

export { emailSchema, loginSchema, signupSchema, userProfileUpdateSchema };

export const uuidParamSchema = z.object({
  id: z.string().uuid('Invalid user identifier'),
});
