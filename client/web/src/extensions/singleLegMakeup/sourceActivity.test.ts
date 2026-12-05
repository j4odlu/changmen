import { describe, expect, it, vi } from "vitest";
import { isSourceBeingSold } from "./sourceActivity";

const state = vi.hoisted(() => ({ pm: vi.fn(() => false), pf: vi.fn(() => false) }));
vi.mock("@/stores/account/pmManualSell", () => ({ isPmManualSellInFlight: state.pm }));
vi.mock("@/stores/account/pfManualSell", () => ({ isPfManualSellInFlight: state.pf }));

describe("read-only original-position sell status", () => {
  it("uses the existing PM/PF statuses and leaves ordinary providers alone", () => {
    state.pm.mockReturnValue(true);
    state.pf.mockReturnValue(false);
    expect(isSourceBeingSold({ Type: "Polymarket", OrderID: "PM-Original" })).toBe(true);
    expect(state.pm).toHaveBeenCalledExactlyOnceWith("PM-Original");
    expect(isSourceBeingSold({ Type: "PredictFun", OrderID: "pf-original" })).toBe(false);
    state.pf.mockReturnValue(true);
    expect(isSourceBeingSold({ Type: "PredictFun", OrderID: "pf-original" })).toBe(true);
    expect(isSourceBeingSold({ Type: "OB", OrderID: "ordinary" })).toBe(false);
    expect(state.pm).toHaveBeenCalledOnce();
    expect(state.pf).toHaveBeenCalledTimes(2);
  });
});
