import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoseOrder } from "@/models/loseOrder";
import { useLoseOrderStore } from "@/stores/loseOrderStore";

const sell = vi.hoisted(() => vi.fn(async () => false));
vi.mock("@/extensions/arbBet/arbFailAutoSell", () => ({ maybeArbFailAutoSellByLink: sell }));
vi.mock("@/stores/userStore", () => ({ useUserStore: () => ({ extensionPrefs: { arbFailAutoSell: { enabled: true } } }) }));
vi.mock("@/stores/activeBetRunStore", () => ({ useActiveBetRunStore: () => ({ removeRun: vi.fn() }) }));
vi.mock("@/stores/matchStore", () => ({ useMatchStore: () => ({ matchs: [] }) }));
vi.mock("@/stores/messageStore", () => ({ useMessageStore: () => ({ publishLoseOrderMessage: vi.fn() }) }));

beforeEach(() => {
  setActivePinia(createPinia());
  sessionStorage.clear();
  sell.mockClear();
});
describe("existing queue cancellation and pruning", () => {
  it.each(["cancel", "prune"])("%s stops new sources without selling; ordinary queues keep their original side effect", async (action) => {
    const store = useLoseOrderStore();
    store.createOrder(new LoseOrder({ betId: 1, linkId: -1800000000000, singleLegSource: "source" }));
    store.createOrder(new LoseOrder({ betId: 2, linkId: 123 }));
    if (action === "cancel") {
      store.cancelMakeupManually(1);
      store.cancelMakeupManually(2);
    }
    else store.removeOrders([]);
    await vi.waitFor(() => expect(sell).toHaveBeenCalledOnce());
    expect(sell).toHaveBeenCalledWith(expect.objectContaining({ linkId: 123 }));
    expect(store.orders.size).toBe(0);
  });

  it("preserves accepted tagged receipts during pruning and restoration", () => {
    const store = useLoseOrderStore();
    store.createOrder(new LoseOrder({ betId: 1, linkId: -1800000000000, singleLegSource: "source" }));
    store.setPendingVenueOrder(1, "accepted", 8, { betMoney: 50, odds: 2 });
    store.removeOrders([]);
    store.restore();
    expect(store.orders.get(1)).toMatchObject({ singleLegSource: "source", pendingVenueOrderId: "accepted", pendingVenueAccountId: 8 });
    expect(sell).not.toHaveBeenCalled();
  });
});
