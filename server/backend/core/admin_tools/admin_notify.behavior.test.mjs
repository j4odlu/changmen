import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ token: vi.fn(), send: vi.fn() }));
vi.mock("../esport-api/telegram_send.js", () => ({ getTelegramBotToken: (...args) => h.token(...args), handleSendMessage: (...args) => h.send(...args) }));
import { getAdminChatId, isAdminNotifyEnabled, prefixAdminNotifyBody, sendAdminNotify } from "./telegram.js";
import { handleClientNotifyAdminTelegram } from "./client_mirror_notify.js";

beforeEach(() => {
  vi.resetAllMocks(); vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", "  -123  "); vi.stubEnv("TELEGRAM_ADMIN_NOTIFY", "1");
  h.token.mockReturnValue("synthetic-token"); h.send.mockResolvedValue({ ok: true });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("administrator notification compatibility", () => {
  it("trims the configured administrator destination on every call", () => {
    expect(getAdminChatId()).toBe("-123"); vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", " new "); expect(getAdminChatId()).toBe("new");
    vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", " "); expect(getAdminChatId()).toBe("");
  });
  it("disables only the exact trimmed zero flag", () => {
    vi.stubEnv("TELEGRAM_ADMIN_NOTIFY", " 0 "); expect(isAdminNotifyEnabled()).toBe(false); expect(h.token).not.toHaveBeenCalled();
    for (const flag of [undefined, "", "false", "off", "00", "1"]) { vi.stubEnv("TELEGRAM_ADMIN_NOTIFY", flag); expect(isAdminNotifyEnabled()).toBe(true); }
  });
  it("requires both a truthy bot token and nonblank destination", () => {
    h.token.mockReturnValue(""); expect(isAdminNotifyEnabled()).toBe(false);
    h.token.mockReturnValue("synthetic-token"); vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", " "); expect(isAdminNotifyEnabled()).toBe(false);
  });
  it("retains short-circuiting and original token lookup failures", () => {
    const failure = new Error("token"); h.token.mockImplementation(() => { throw failure; }); expect(() => isAdminNotifyEnabled()).toThrow(failure);
    vi.stubEnv("TELEGRAM_ADMIN_NOTIFY", "0"); expect(isAdminNotifyEnabled()).toBe(false); expect(h.token).toHaveBeenCalledTimes(1);
  });
  it("escapes the notification label in the original ampersand/angle-bracket order", () => {
    expect(prefixAdminNotifyBody("<b>body</b>", " <a&b> ")).toBe("<b>【管理员·&lt;a&amp;b&gt;】</b>\n<b>body</b>");
    expect(prefixAdminNotifyBody("x", "&lt;")).toBe("<b>【管理员·&amp;lt;】</b>\nx");
  });
  it("keeps default labels, whitespace fallback and body coercion", () => {
    for (const label of [undefined, null, false, 0, "", " "]) expect(prefixAdminNotifyBody(null, label)).toBe("<b>【管理员·通知】</b>\nnull");
    expect(prefixAdminNotifyBody(undefined, 123)).toBe("<b>【管理员·123】</b>\nundefined");
  });
  it("preserves label/body conversion order and conversion errors", () => {
    const trace = [], text = { toString() { trace.push("body"); return "body"; } }, label = { toString() { trace.push("label"); return "label"; } };
    prefixAdminNotifyBody(text, label); expect(trace).toEqual(["label", "body"]);
    expect(() => prefixAdminNotifyBody(Symbol("body"))).toThrow(TypeError);
  });
  it("returns the original disabled response without converting message input", async () => {
    vi.stubEnv("TELEGRAM_ADMIN_NOTIFY", "0"); const text = { toString() { throw new Error("must not convert"); } };
    expect(await sendAdminNotify(text)).toEqual({ ok: false, msg: "未启用服务端管理员 Telegram 通知" }); expect(h.send).not.toHaveBeenCalled(); expect(h.token).not.toHaveBeenCalled();
  });
  it("forwards exactly one destination/body/parse-mode envelope", async () => {
    await sendAdminNotify("<b>body</b>", "Markdown", "new"); expect(h.send.mock.calls).toEqual([[{ chat_id: "-123", text: "<b>【管理员·new】</b>\n<b>body</b>", parse_mode: "Markdown" }]]);
  });
  it("keeps HTML default and forwards explicit raw parse modes by reference", async () => {
    await sendAdminNotify("body"); expect(h.send.mock.calls[0][0].parse_mode).toBe("HTML");
    const mode = { raw: true }; await sendAdminNotify("body", mode); expect(h.send.mock.calls[1][0].parse_mode).toBe(mode);
    await sendAdminNotify("body", null); expect(h.send.mock.calls[2][0].parse_mode).toBe(null);
  });
  it("preserves sender result identity for successful and failed results", async () => {
    for (const result of [{ ok: true }, { ok: false, msg: "synthetic failure" }]) { h.send.mockResolvedValueOnce(result); expect(await sendAdminNotify("body")).toBe(result); }
  });
  it("propagates sender throws and rejections without rewriting the failure", async () => {
    const failure = new Error("send failure"); h.send.mockImplementationOnce(() => { throw failure; }); await expect(sendAdminNotify("body")).rejects.toBe(failure);
    h.send.mockRejectedValueOnce(failure); await expect(sendAdminNotify("body")).rejects.toBe(failure);
  });
  it("propagates formatting failures before calling the sender", async () => {
    const failure = new Error("format"); await expect(sendAdminNotify({ toString() { throw failure; } })).rejects.toBe(failure); expect(h.send).not.toHaveBeenCalled();
  });
  it("checks current environment configuration for each notification", async () => {
    await sendAdminNotify("first"); vi.stubEnv("TELEGRAM_ADMIN_CHAT_ID", " 456 "); await sendAdminNotify("second");
    vi.stubEnv("TELEGRAM_ADMIN_NOTIFY", "0"); await sendAdminNotify("third"); expect(h.send.mock.calls.map(([body]) => body.chat_id)).toEqual(["-123", "456"]);
  });
  it("retains the retired client-copy login guard with raw identifier truthiness", async () => {
    for (const user of [undefined, null, {}, { id: "" }, { id: 0 }, { id: false }]) expect(await handleClientNotifyAdminTelegram({}, user)).toEqual({ ok: false, msg: "未登录" });
    for (const id of ["u1", "0", 1, {}, []]) expect(await handleClientNotifyAdminTelegram({}, { id })).toEqual({ ok: true, skipped: true });
  });
  it("keeps retired client-copy requests skipped without reading their bodies or sender configuration", async () => {
    const body = new Proxy({}, { get() { throw new Error("body must stay unread"); } });
    expect(await handleClientNotifyAdminTelegram(body, { id: "u1" })).toEqual({ ok: true, skipped: true }); expect(h.token).not.toHaveBeenCalled(); expect(h.send).not.toHaveBeenCalled();
  });
  it("preserves client identifier getter order and exact failures", async () => {
    const trace = [], failure = new Error("identity"), user = { get id() { trace.push("id"); throw failure; } };
    await expect(handleClientNotifyAdminTelegram({}, user)).rejects.toBe(failure); expect(trace).toEqual(["id"]); expect(h.send).not.toHaveBeenCalled();
  });
  it("keeps the retired endpoint response independent of body contents", async () => {
    for (const body of [undefined, null, "raw", { text: "<b>synthetic</b>", notifyType: "orders" }]) expect(await handleClientNotifyAdminTelegram(body, { id: "u1" })).toEqual({ ok: true, skipped: true });
    expect(h.send).not.toHaveBeenCalled();
  });
});
