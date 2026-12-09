import { createRenderer, ssrContextKey } from "vue";
import { beforeEach, expect, it, vi } from "vitest";
import type { PlatformAccount } from "@/models/platformAccount";
import AccountBar from "./AccountBar.vue";

const m = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/stores/accountStore", () => ({ useAccountStore: () => ({ saveAccounts: m.save }) }));
vi.mock("./AccountCard.vue", () => ({ default: {} }));
vi.mock("./MoneyLogDialog.vue", () => ({ default: {} }));
const renderer = createRenderer<object, object>({
  patchProp() {}, insert() {}, remove() {}, createElement: () => ({}), createText: () => ({}), createComment: () => ({}),
  setText() {}, setElementText() {}, parentNode: () => null, nextSibling: () => null,
});
beforeEach(() => m.save.mockReset().mockResolvedValue(true));

it("persists a manual balance refresh before fetching orders, even when the orders fail", async () => {
  const calls: string[] = [];
  m.save.mockImplementation(async () => { calls.push("save"); });
  const app = renderer.createApp({ ...AccountBar, render: () => null });
  app.provide(ssrContextKey, {});
  const vm = app.mount({}) as unknown as { $: { setupState: { refreshOne: (account: PlatformAccount) => Promise<void> } } };
  try {
    const account = {
      updateBalance: async () => { calls.push("balance"); },
      updateOrders: async () => { calls.push("orders"); throw new Error("orders failed"); },
    } as unknown as PlatformAccount;
    await expect(vm.$.setupState.refreshOne(account)).rejects.toThrow("orders failed");
    expect(calls).toEqual(["balance", "save", "orders"]);
  }
  finally { app.unmount(); }
});
