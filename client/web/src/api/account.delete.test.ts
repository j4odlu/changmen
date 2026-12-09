import { beforeEach, expect, it, vi } from "vitest";
import { deletePlayer } from "./account";

const ports = vi.hoisted(() => ({ post: vi.fn() }));
vi.mock("@/api/client", () => ({
  post: ports.post,
  unwrap: (response: { success: number; msg?: string; info?: unknown }) => {
    if (response.success !== 1) throw new Error(response.msg || "请求失败");
    return response.info;
  },
}));
vi.mock("@/api/vt", () => ({ ACCOUNT_KEY: "ACCOUNT", getData: vi.fn(), saveData: vi.fn(), updateBalance: vi.fn() }));
beforeEach(() => ports.post.mockReset());

it("accepts a successful deletion and preserves its account and description", async () => {
  ports.post.mockResolvedValueOnce({ success: 1, info: true });
  await expect(deletePlayer(9, "正常删除")).resolves.toBeUndefined();
  expect(ports.post).toHaveBeenCalledExactlyOnceWith("Client_DeletePlayer", { playerId: 9, description: "正常删除" });
});

it("rejects a business failure so the account store cannot remove the account locally", async () => {
  ports.post.mockResolvedValueOnce({ success: 0, msg: "账号无权删除" });
  await expect(deletePlayer(9)).rejects.toThrow("账号无权删除");
});

it("propagates transport failures", async () => {
  ports.post.mockRejectedValueOnce(new Error("Network error"));
  await expect(deletePlayer(9)).rejects.toThrow("Network error");
});
