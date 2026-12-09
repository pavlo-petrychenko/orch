import { z } from "zod";

import { JsonValueSchema } from "./json.schema.ts";

/** One line from the Herdr core socket: a reply to a call, or a notification. Only the
 * fields orch reads are named; Herdr adds fields freely, so the rest pass through. */
export const HerdrRpcReplySchema = z.looseObject({
  id: z.union([z.number(), z.string()]).nullable().optional(),
  result: JsonValueSchema.optional(),
  error: z
    .looseObject({
      code: z.number(),
      message: z.string(),
      data: z.looseObject({ kind: z.string().optional() }).nullable().optional(),
    })
    .optional(),
  method: z.string().optional(),
  params: JsonValueSchema.optional(),
});

export const HerdrTerminalRecordSchema = z.looseObject({
  address: z.string(),
  state: z.string(),
  status: z
    .looseObject({
      state: z.string(),
      app: z.string().optional(),
      kind: z.string().nullable().optional(),
      msg: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  turn: z.number().int().nullable().optional(),
  labels: z.record(z.string(), z.string()).optional(),
  created_ms: z.number().nullable().optional(),
  foreground: z
    .looseObject({ argv: z.array(z.string()).optional() })
    .nullable()
    .optional(),
});

export const HerdrTerminalListSchema = z.looseObject({
  terminals: z.array(JsonValueSchema),
});

export const HerdrSendReplySchema = z.looseObject({
  turn: z.number().int(),
  status: z.string().nullable().optional(),
});

export const HerdrReadReplySchema = z.looseObject({ text: z.string() });

export const HerdrEventParamsSchema = z.looseObject({
  type: z.string(),
  terminal: z.string().nullable().optional(),
  seq: z.number().int(),
  data: JsonValueSchema.optional(),
});

export type HerdrRpcReply = z.infer<typeof HerdrRpcReplySchema>;
export type HerdrTerminalRecord = z.infer<typeof HerdrTerminalRecordSchema>;
