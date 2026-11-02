import { z } from "zod";

export const inputSchema = z
  .object({
    source: z.string().min(1).describe("Source identifier or path where the API key was discovered"),
    keyHash: z.string().min(1).describe("Hashed key representation"),
  })
  .strict();

export type Input = z.infer<typeof inputSchema>;
