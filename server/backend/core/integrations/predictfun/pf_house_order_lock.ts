let houseOrderChain: Promise<unknown> = Promise.resolve();

export function withHouseOrderLock<T>(fn: () => T): Promise<Awaited<T>> {
  const run = houseOrderChain.then(() => fn(), () => fn());
  houseOrderChain = run.then(() => undefined, () => undefined);
  return run as Promise<Awaited<T>>;
}
