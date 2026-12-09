import type { Random } from "@/gateways/random/random.typedefs.ts";

/** A `Random` whose UUIDs count up from `...0001`, so tests can name them. */
export function makeRandomFake(): Random {
  let next = 0;
  return {
    uuid: () => {
      next += 1;
      return `00000000-0000-4000-8000-${String(next).padStart(12, "0")}`;
    },
  };
}
