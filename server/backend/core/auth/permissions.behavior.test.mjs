import { describe, expect, it } from "vitest";
import * as admin from "./admin_auth.js";
import * as compatibility from "../account/admin_auth.js";
import { checkActionAuth, PUBLIC_ACTIONS, ADMIN_ONLY_ACTIONS, LEADER_ALLOWED_ACTIONS } from "./action_permissions.js";

describe("permission behavior before and after TS migration", () => {
  it("keeps both administrator flag aliases strict without coercion", () => {
    for (const field of ["isAdmin", "is_admin"]) {
      for (const value of [true, 1]) expect(admin.isAdminUser({ [field]: value })).toBe(true);
      for (const value of [undefined, null, false, 0, "1", "true", 2, {}, []]) expect(admin.isAdminUser({ [field]: value })).toBe(false);
    }
  });

  it("preserves exact roles and independently evaluates legacy administrator flags", () => {
    for (const role of ["admin", "leader", "user", "ADMIN", " admin ", undefined, 1]) {
      expect(admin.isAdminUser({ role })).toBe(role === "admin");
      expect(admin.isLeaderUser({ role })).toBe(role === "leader");
      expect(admin.canAccessAdminPanel({ role })).toBe(role === "admin" || role === "leader");
    }
    expect(admin.isAdminUser({ role: "leader", is_admin: 1 })).toBe(true);
    expect(admin.isLeaderUser({ role: "leader", is_admin: 1 })).toBe(true);
  });

  it("keeps missing and untyped primitive profiles unchanged", () => {
    for (const profile of [undefined, null, false, 0, "", true, 7, "admin", Symbol("admin")]) {
      expect(admin.isAdminUser(profile)).toBe(false);
      expect(admin.isLeaderUser(profile)).toBe(false);
      expect(admin.canAccessAdminPanel(profile)).toBe(false);
      expect(admin.getTeamId(profile)).toBeNull();
    }
  });

  it("retains team ID alias precedence, truthiness and reference identity", () => {
    const marker = { team: "original" };
    expect(admin.getTeamId({ teamId: marker, team_id: "fallback" })).toBe(marker);
    expect(admin.getTeamId({ teamId: " ", team_id: "fallback" })).toBe(" ");
    for (const value of [undefined, null, false, 0, "", NaN]) {
      expect(admin.getTeamId({ teamId: value, team_id: marker })).toBe(marker);
      expect(admin.getTeamId({ teamId: value, team_id: value })).toBeNull();
    }
  });

  it("preserves getter evaluation order, short-circuiting and thrown reasons", () => {
    const trace = [], profile = new Proxy({ role: "user", isAdmin: false, is_admin: false }, { get(target, key) { trace.push(key); return target[key]; } });
    expect(admin.canAccessAdminPanel(profile)).toBe(false);
    expect(trace).toEqual(["role", "isAdmin", "is_admin", "isAdmin", "is_admin", "role"]);
    const reason = new Error("role read failed");
    expect(() => admin.isAdminUser({ get role() { throw reason; } })).toThrow(reason);
    expect(admin.isAdminUser({ role: "admin", get isAdmin() { throw reason; } })).toBe(true);
    expect(admin.getTeamId({ teamId: "team", get team_id() { throw reason; } })).toBe("team");
  });

  it("retains assertion return values, error messages and own FORBIDDEN properties", () => {
    for (const [assertion, message, allowed] of [[admin.assertAdmin, "无管理员权限", [{ role: "admin" }, { is_admin: 1 }]], [admin.assertLeaderOrAdmin, "无管理权限", [{ role: "admin" }, { role: "leader" }]]]) {
      for (const profile of allowed) expect(assertion(profile)).toBeUndefined();
      for (const profile of [undefined, null, { role: "user" }]) {
        let error;
        try { assertion(profile); } catch (failure) { error = failure; }
        expect(error).toBeInstanceOf(Error);
        expect(error.message).toBe(message); expect(error.code).toBe("FORBIDDEN");
        expect(Object.keys(error)).toEqual(["code"]);
      }
    }
    for (const key of Object.keys(admin)) expect(compatibility[key]).toBe(admin[key]);
  });

  it("allows public actions before inspecting user fields", () => {
    const poison = new Proxy({}, { get() { throw new Error("must not inspect public-action user"); } });
    for (const action of PUBLIC_ACTIONS) {
      expect(checkActionAuth(action, null)).toBeNull();
      expect(checkActionAuth(action, poison)).toBeNull();
    }
  });

  it("preserves the complete administrator/leader/user/anonymous action matrix", () => {
    for (const action of new Set([...ADMIN_ONLY_ACTIONS, ...LEADER_ALLOWED_ACTIONS])) {
      expect(checkActionAuth(action, { role: "admin" })).toBeNull();
      expect(checkActionAuth(action, { is_admin: 1 })).toBeNull();
      expect(checkActionAuth(action, null)).toEqual({ success: 0, code: "AUTH_REQUIRED", msg: "未登录", info: null });
      if (ADMIN_ONLY_ACTIONS.has(action)) expect(checkActionAuth(action, { role: "leader" })).toEqual({ success: 0, msg: "无管理员权限", info: null });
      else expect(checkActionAuth(action, { role: "leader" })).toBeNull();
      expect(checkActionAuth(action, { role: "user" })).toEqual({ success: 0, msg: ADMIN_ONLY_ACTIONS.has(action) ? "无管理员权限" : "无管理权限", info: null });
    }
  });

  it("keeps unknown actions authenticated with their existing default permission", () => {
    for (const action of ["Client_GetUserInfo", "Unknown_Action", "", null, 7, {}, Symbol("action")]) {
      expect(checkActionAuth(action, null)).toEqual({ success: 0, code: "AUTH_REQUIRED", msg: "未登录", info: null });
      expect(checkActionAuth(action, { role: "user" })).toBeNull();
    }
  });

  it("uses the exported mutable sets directly and preserves overlap precedence", () => {
    const action = "__permission_migration_probe__", user = { role: "leader" };
    try {
      expect(checkActionAuth(action, user)).toBeNull();
      ADMIN_ONLY_ACTIONS.add(action); LEADER_ALLOWED_ACTIONS.add(action);
      expect(checkActionAuth(action, user)).toEqual({ success: 0, msg: "无管理员权限", info: null });
      PUBLIC_ACTIONS.add(action);
      expect(checkActionAuth(action, null)).toBeNull();
      PUBLIC_ACTIONS.delete(action); ADMIN_ONLY_ACTIONS.delete(action);
      expect(checkActionAuth(action, user)).toBeNull();
      expect(checkActionAuth(action, { role: "user" })).toEqual({ success: 0, msg: "无管理权限", info: null });
    }
    finally { for (const set of [PUBLIC_ACTIONS, ADMIN_ONLY_ACTIONS, LEADER_ALLOWED_ACTIONS]) set.delete(action); }
  });

  it("retains synchronous profile failures and returns fresh denial objects", () => {
    const reason = new Error("permission getter");
    expect(() => checkActionAuth("Client_AdminAccounts", { get role() { throw reason; } })).toThrow(reason);
    const first = checkActionAuth("Client_GetUserInfo", null), second = checkActionAuth("Client_GetUserInfo", null);
    expect(first).toEqual(second); expect(first).not.toBe(second);
    expect(checkActionAuth("Client_GetUserInfo", { get role() { throw reason; } })).toBeNull();
  });
});
