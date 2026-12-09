/** What a queued agent's `expect` says it waits for: `lock "prod"`. The same words let
 * a release recognise the wait it ends. */
export function lockExpectation(name: string): string {
  return `lock "${name}"`;
}
