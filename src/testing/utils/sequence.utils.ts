/** Runs `step` on each item in order, one after the other, and collects the results:
 * a replayed session must reach the daemon in the order it happened. */
export function inSequence<T, R>(
  items: readonly T[],
  step: (item: T, index: number) => Promise<R>,
): Promise<readonly R[]> {
  return items.reduce(
    (previous, item, index) =>
      previous.then(async (done) => [...done, await step(item, index)]),
    Promise.resolve<readonly R[]>([]),
  );
}
