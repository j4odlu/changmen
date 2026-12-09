import { beforeEach, expect, it, vi } from "vitest";
import { saveMoneyLog, saveMoneyLogWithResult } from "./account";

const ports = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/api/client", () => ({
  post: ports.post,
  unwrap: (response: { success: number; info: unknown }) => {
    if (!response.success) throw new Error("save failed");
    return response.info;
  },
}));
vi.mock("@/api/vt", () => ({ ACCOUNT_KEY: "ACCOUNT", getData: vi.fn(), saveData: vi.fn(), updateBalance: vi.fn() }));
beforeEach(() => ports.post.mockReset());

it("requires an explicit server acknowledgement instead of assuming a successful save deleted the account", async () => {
  ports.post.mockResolvedValueOnce({ success: 1, info: { ID: 7 } });
  expect(await saveMoneyLogWithResult({ deleteAccountAfterSave: true })).toEqual({ saved: true, accountDeleted: false });
  expect(ports.post).toHaveBeenCalledWith("Client_SaveMoneyLog", { deleteAccountAfterSave: true });
  ports.post.mockResolvedValueOnce({ success: 1, info: { ID: 7, accountDeleted: true } });
  expect(await saveMoneyLogWithResult({ deleteAccountAfterSave: true })).toEqual({ saved: true, accountDeleted: true });
});

it("preserves the funding boolean API and never reports deletion on a failed save", async () => {
  ports.post.mockResolvedValueOnce({ success: 1, info: { ID: 7 } });
  expect(await saveMoneyLog({ type: "Recharge", money: 20 })).toBe(true);
  ports.post.mockResolvedValueOnce({ success: 0 });
  expect(await saveMoneyLogWithResult({ deleteAccountAfterSave: true })).toEqual({ saved: false, accountDeleted: false });
});
