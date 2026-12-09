import { z } from "zod";

/** What `herdr-app do space.new` prints: the ids of the space, its first tab and the
 * terminal running the argv. */
export const SpaceNewReplySchema = z.looseObject({
  space: z.string().min(1),
  tab: z.string().min(1),
  terminal: z.string().min(1),
});

/** `herdr-app do` prints `{"error": "..."}` when a command is refused. */
export const HerdrAppErrorReplySchema = z.looseObject({ error: z.string() });
