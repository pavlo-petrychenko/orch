import { z } from "zod";

/** The few tool inputs the gates read. Claude adds fields freely, so the rest pass
 * through; a shape that does not match reads as "nothing to deny". */
export const BashInputSchema = z.looseObject({
  command: z.string().optional(),
  run_in_background: z.boolean().optional(),
});

export const AskUserQuestionInputSchema = z.looseObject({
  questions: z
    .array(
      z.looseObject({
        question: z.string().optional(),
        header: z.string().optional(),
        options: z
          .array(
            z.looseObject({
              label: z.string().optional(),
              description: z.string().optional(),
            }),
          )
          .optional(),
      }),
    )
    .optional(),
});

/** One question of an AskUserQuestion call. */
export type AskedQuestion = NonNullable<
  z.infer<typeof AskUserQuestionInputSchema>["questions"]
>[number];

/** The one line a person reads to know what a tool call does. */
export const ToolSummaryInputSchema = z.looseObject({
  command: z.string().optional(),
  file_path: z.string().optional(),
  description: z.string().optional(),
  url: z.string().optional(),
});
