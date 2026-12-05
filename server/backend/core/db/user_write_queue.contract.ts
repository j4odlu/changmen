import { createUserWriteQueue } from "./user_write_queue.ts";

const run = createUserWriteQueue();
const sync: Promise<{ balance: number }> = run("owner", () => ({ balance: 20 }));
const asyncResult: Promise<string> = run(7, async () => "committed");
const thenable: Promise<number> = run(null, (): PromiseLike<number> => Promise.resolve(3));
const noResult: Promise<void> = run(undefined, () => {});
const failure: Promise<never> = run(Symbol("owner"), () => { throw new Error("failure"); });
const unknownKey: unknown = { toString: () => "owner" };
const reference: Promise<{ id: string }> = run(unknownKey, () => Promise.resolve({ id: "owner" }));
void [sync, asyncResult, thenable, noResult, failure, reference];

// @ts-expect-error Tasks must be callable at typed call sites.
run("owner", 7);
// @ts-expect-error A task receives no usable result from the previous write.
run("owner", (previous: number) => previous + 1);
// @ts-expect-error The returned promise retains the task's result type.
const wrongResult: Promise<string> = run("owner", () => 20);
// @ts-expect-error Tasks are required at typed call sites.
run("owner");
void wrongResult;
