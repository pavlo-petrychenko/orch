import { randomUUID } from "node:crypto";

import type { Random } from "./random.typedefs.ts";

/** The real `Random`, over the platform's secure generator. */
export class RandomAdapter implements Random {
  uuid(): string {
    return randomUUID();
  }
}
