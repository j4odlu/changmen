import { EventEmitter } from "node:events";
import { beforeEach, expect, it, vi } from "vitest";
const ports = vi.hoisted(() => Object.fromEntries(["saveFootballOrder", "listFootballOrders", "listOpenFootballOrders", "reservePodBet", "finalizePodBet"].map(name => [name, vi.fn()])));
vi.mock("../football/football_order_service.js", () => ports);
import { handleFootballOrderAction, isFootballOrderAction } from "./football_order_routes.js";
import { handleCommonApi } from "./hg_follow.js";
import { handleV4Request } from "./v4_router.js";
beforeEach(() => { for (const port of Object.values(ports)) port.mockReset().mockResolvedValue({ ok: true, info: { saved: true } }); });
const actions = [
  ["Client_SaveFootballOrder", "saveFootballOrder", false],
  ["Client_GetFootballOrders", "listFootballOrders", true],
  ["Client_GetOpenFootballOrders", "listOpenFootballOrders", true],
  ["Client_ReservePodBet", "reservePodBet", false],
  ["Client_FinalizePodBet", "finalizePodBet", false],
];
function http(method = "GET") {
  const req = new EventEmitter(); req.method = method; req.destroy = vi.fn();
  const res = { writeHead: vi.fn(), end: vi.fn() };
  return { req, res, body: () => JSON.parse(res.end.mock.calls.at(-1)[0]) };
}
it.each(actions)("dispatches %s with the original body/user references and parameter order", async (action, port, reversed) => {
  const body = { order: {} }, user = { id: "u" }, info = { raw: 1 }; ports[port].mockResolvedValueOnce({ ok: true, info });
  const result = await handleFootballOrderAction(action, body, { user });
  expect(result).toEqual({ success: 1, msg: "ok", info }); expect(result.info).toBe(info);
  expect(ports[port]).toHaveBeenCalledWith(...(reversed ? [user, body] : [body, user]));
  expect(Object.values(ports).reduce((sum, fn) => sum + fn.mock.calls.length, 0)).toBe(1);
});
it("rejects unauthenticated recognized actions before calling any service", async () => {
  expect(await handleFootballOrderAction("Client_SaveFootballOrder", {}, null)).toEqual({ success: 0, msg: "未登录", info: null });
  expect(Object.values(ports).every(port => !port.mock.calls.length)).toBe(true);
});
it("unrecognized actions return null before touching the context", async () => {
  expect(await handleFootballOrderAction("unknown", {}, { get user() { throw Error("must not read"); } })).toBeNull();
  expect(isFootballOrderAction("client_savefootballorder")).toBe(false);
});
it("action membership coerces to string while dispatch retains strict comparisons", async () => {
  const action = { toString: () => "Client_SaveFootballOrder" };
  expect(isFootballOrderAction(action)).toBe(true);
  expect(await handleFootballOrderAction(action, {}, { user: {} })).toEqual({ success: 0, msg: "未知足球订单 action: Client_SaveFootballOrder", info: null });
  expect(ports.saveFootballOrder).not.toHaveBeenCalled();
});
it("success info uses nullish fallback and failed messages retain raw values", async () => {
  ports.saveFootballOrder.mockResolvedValueOnce({ ok: true, info: 0 }).mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, msg: { raw: true } });
  expect((await handleFootballOrderAction(actions[0][0], {}, { user: {} })).info).toBe(0);
  expect((await handleFootballOrderAction(actions[0][0], {}, { user: {} })).info).toBeNull();
  expect((await handleFootballOrderAction(actions[0][0], {}, { user: {} })).msg).toEqual({ raw: true });
});
it("service errors retain the Error message or the existing non-Error fallback", async () => {
  ports.reservePodBet.mockRejectedValueOnce(Error("reserve failed")).mockRejectedValueOnce("raw failure");
  expect((await handleFootballOrderAction(actions[3][0], {}, { user: {} })).msg).toBe("reserve failed");
  expect((await handleFootballOrderAction(actions[3][0], {}, { user: {} })).msg).toBe("足球订单失败");
});
it("a throwing login-context getter still rejects outside the service catch", async () => {
  const error = Error("context getter");
  await expect(handleFootballOrderAction(actions[0][0], {}, { get user() { throw error; } })).rejects.toBe(error);
});
it("common GET retains its key/data envelope, including HG keys", async () => {
  const h = http(); expect(await handleCommonApi(h.req, h.res, "/common/API_GetData?key=HG%3Aone")).toBe(true);
  expect(h.body()).toEqual({ success: 1, msg: "ok", info: { key: "HG:one", data: null } });
  expect(h.res.writeHead).toHaveBeenCalledWith(200, { "Content-Type": "application/json; charset=utf-8" });
});
it("common POST HG retains its direct empty array after consuming the body", async () => {
  const h = http("POST"), pending = handleCommonApi(h.req, h.res, "/common/API_GetData?key=HG:one");
  expect(h.res.end).not.toHaveBeenCalled(); h.req.emit("data", "ignored"); h.req.emit("end");
  expect(await pending).toBe(true); expect(h.body()).toEqual([]);
});
it("common POST treats stream errors as optional-body failures", async () => {
  const h = http("POST"), pending = handleCommonApi(h.req, h.res, "/common/API_GetData?key=custom");
  h.req.emit("error", Error("read failed")); expect(await pending).toBe(true);
  expect(h.body().info).toEqual({ key: "custom", data: null });
});
it("common routes retain prefix matching and unmatched paths do not write a response", async () => {
  const a = http("DELETE"); expect(await handleCommonApi(a.req, a.res, "/common/other")).toBe(true); expect(a.body()).toEqual({ success: 1, msg: "ok", info: null });
  const b = http(); expect(await handleCommonApi(b.req, b.res, "/common")).toBe(false); expect(b.res.end).not.toHaveBeenCalled();
});
it("common oversized optional bodies still destroy the request and retain the original response", async () => {
  const h = http("POST"), pending = handleCommonApi(h.req, h.res, "/common/API_GetData?key=HG:one");
  h.req.emit("data", "x".repeat(1_000_001)); expect(await pending).toBe(true);
  expect(h.req.destroy).toHaveBeenCalledOnce(); expect(h.body()).toEqual([]);
});
it("v4 GET retains its disabled status and code without reading the body", async () => {
  const h = http(); expect(await handleV4Request(h.req, h.res, "/v4.0")).toBe(true);
  expect(h.res.writeHead.mock.calls[0][0]).toBe(200); expect(h.body()).toEqual({ success: 0, msg: "v4 信用盘已停用（不再使用 api.a8.to）", info: { code: "V4Disabled" } });
  expect(h.req.listenerCount("data")).toBe(0);
});
it("v4 rejects unsupported methods with the existing 405 response", async () => {
  const h = http("PUT"); await handleV4Request(h.req, h.res, "ignored");
  expect(h.res.writeHead.mock.calls[0][0]).toBe(405); expect(h.body()).toEqual({ success: 0, msg: "method not allowed", info: null });
});
it("v4 POST waits for the body and accepts the exact character-count limit", async () => {
  const h = http("POST"), pending = handleV4Request(h.req, h.res, "ignored");
  h.req.emit("data", "x".repeat(1_000_000)); expect(h.res.end).not.toHaveBeenCalled(); h.req.emit("end"); await pending;
  expect(h.res.writeHead.mock.calls[0][0]).toBe(200); expect(h.req.destroy).not.toHaveBeenCalled();
});
it("v4 POST oversized bodies retain request destruction and the 400 message", async () => {
  const h = http("POST"), pending = handleV4Request(h.req, h.res, "ignored");
  h.req.emit("data", "x".repeat(1_000_001)); await pending;
  expect(h.req.destroy).toHaveBeenCalledOnce(); expect(h.res.writeHead.mock.calls[0][0]).toBe(400); expect(h.body().msg).toBe("body too large");
});
it("v4 stream errors forward the raw message field without normalization", async () => {
  const h = http("POST"), pending = handleV4Request(h.req, h.res, "ignored");
  h.req.emit("error", { message: { raw: 1 } }); await pending;
  expect(h.body()).toEqual({ success: 0, msg: { raw: 1 }, info: null });
});
it("v4 raw null stream errors retain the existing rejection rather than adding a fallback", async () => {
  const h = http("POST"), pending = handleV4Request(h.req, h.res, "ignored");
  h.req.emit("error", null); await expect(pending).rejects.toBeInstanceOf(TypeError); expect(h.res.end).not.toHaveBeenCalled();
});
