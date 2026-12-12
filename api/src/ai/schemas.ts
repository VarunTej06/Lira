import { z } from 'zod';
import { AI_PROVIDER_IDS } from '../config';

export const MAX_QUESTION = 2000;

/** One question to Viva. The space is optional: without it Viva looks at every space the person may see. */
export const askSchema = z.strictObject({
  question: z.string().trim().min(1, 'Ask a question.').max(MAX_QUESTION, `Use at most ${MAX_QUESTION} characters.`),
  spaceId: z.number().int().positive().optional(),
  provider: z.enum(AI_PROVIDER_IDS).optional(),
});

export type AskInput = z.infer<typeof askSchema>;

/** One message to Viva, which may answer with proposed changes. Same limits as a question; the model never takes part in naming the fields. */
export const messageSchema = z.strictObject({
  message: z.string().trim().min(1, 'Write a message.').max(MAX_QUESTION, `Use at most ${MAX_QUESTION} characters.`),
  spaceId: z.number().int().positive().optional(),
  provider: z.enum(AI_PROVIDER_IDS).optional(),
});

export type MessageInput = z.infer<typeof messageSchema>;

/** Confirming a stored preview names only its id; what runs is what was stored, never anything sent now. */
export const confirmSchema = z.strictObject({ previewId: z.uuid() });
export type ConfirmInput = z.infer<typeof confirmSchema>;
