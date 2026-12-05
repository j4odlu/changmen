import { afterEach, describe, expect, it, vi } from "vitest";
import {
  readClientCertStatus, clientCertificateAudit, clientCertCnFromSubject,
  isCertLoginBindEnabled, certLoginBindError,
} from "./client_cert_gate.js";

const fingerprint = "ab".repeat(32);
const request = (headers = {}, address = "127.0.0.1") => ({ headers, socket: { remoteAddress: address } });
afterEach(() => vi.unstubAllEnvs());

describe("client certificate gate behavior", () => {
  it("ignores missing requests and untrusted peers before reading headers", () => {
    expect(readClientCertStatus()).toEqual({ hasClientCert: false, subject: "" });
    expect(readClientCertStatus(null)).toEqual({ hasClientCert: false, subject: "" });
    for (const address of [undefined, "", "203.0.113.8", "127.0.0.2", "::ffff:203.0.113.8", "LOCALHOST", " 127.0.0.1 "]) {
      const req = { socket: { remoteAddress: address }, get headers() { throw new Error("must not inspect headers"); } };
      expect(readClientCertStatus(req)).toEqual({ hasClientCert: false, subject: "" });
      expect(clientCertificateAudit(req)).toEqual({ certCn: "", certFingerprint: "" });
    }
    expect(readClientCertStatus({})).toEqual({ hasClientCert: false, subject: "" });
  });

  it("trusts exactly the existing loopback address forms", () => {
    for (const address of ["127.0.0.1", "::1", "localhost", "::ffff:127.0.0.1", "::FFFF:127.0.0.1"]) {
      const req = request({ "x-changmen-client-subject": " CN=River,O=local ", "x-changmen-client-fingerprint": fingerprint }, address);
      expect(readClientCertStatus(req)).toEqual({ hasClientCert: true, subject: "CN=River,O=local", fingerprint });
      expect(clientCertificateAudit(req)).toEqual({ certCn: "River", certFingerprint: fingerprint });
    }
  });

  it("normalizes flag text and retains subject-based presence", () => {
    for (const flag of ["1", "true", " TRUE ", 1, true, ["true"]]) expect(readClientCertStatus(request({ "x-changmen-client-cert": flag }))).toEqual({ hasClientCert: true, subject: "" });
    for (const flag of [undefined, "0", "false", "yes", "on", 0, false, ["true", "true"]]) expect(readClientCertStatus(request({ "x-changmen-client-cert": flag }))).toEqual({ hasClientCert: false, subject: "" });
    expect(readClientCertStatus(request({ "x-changmen-client-cert": "false", "x-changmen-client-subject": "O=local" }))).toEqual({ hasClientCert: true, subject: "O=local" });
  });

  it("clears unresolved placeholders while preserving an independent true flag", () => {
    for (const subject of ["{http.request.tls.client.subject}", "CN=river{", "}CN=river"]) {
      expect(readClientCertStatus(request({ "x-changmen-client-subject": subject }))).toEqual({ hasClientCert: false, subject: "" });
      expect(readClientCertStatus(request({ "x-changmen-client-cert": "1", "x-changmen-client-subject": subject }))).toEqual({ hasClientCert: true, subject: "" });
    }
  });

  it("only includes normalized 64-digit fingerprints for a present certificate", () => {
    const colonFingerprint = "AB:".repeat(31) + "AB";
    expect(readClientCertStatus(request({ "x-changmen-client-cert": "1", "x-changmen-client-fingerprint": colonFingerprint }))).toEqual({ hasClientCert: true, subject: "", fingerprint });
    expect(readClientCertStatus(request({ "x-changmen-client-fingerprint": fingerprint }))).toEqual({ hasClientCert: false, subject: "" });
    for (const value of [" " + fingerprint, fingerprint + " ", "a".repeat(63), "a".repeat(65), "g".repeat(64), [fingerprint, fingerprint], undefined]) {
      const status = readClientCertStatus(request({ "x-changmen-client-cert": "1", "x-changmen-client-fingerprint": value }));
      expect(status).toEqual({ hasClientCert: true, subject: "" });
      expect(Object.hasOwn(status, "fingerprint")).toBe(false);
    }
  });

  it("preserves CN parsing delimiters, case, coercion and first-match behavior", () => {
    for (const [subject, cn] of [[null, ""], [0, ""], [" ", ""], ["CN=River,O=local", "River"], ["/CN=River/OU=local", "River"], ["O=local cn = River ,CN=Other", "River"], ["CN=River OU=local", "River OU=local"], ["XCN=River", ""], ["CN=,O=local", ""], [{ toString: () => "CN=object" }, "object"]]) expect(clientCertCnFromSubject(subject)).toBe(cn);
  });

  it("keeps header access order, coercion errors and request mutation behavior", () => {
    const trace = [], headers = {};
    for (const [key, value] of [["x-changmen-client-cert", "1"], ["x-changmen-client-subject", "CN=river"], ["x-changmen-client-fingerprint", fingerprint]]) Object.defineProperty(headers, key, { get() { trace.push(key); return value; } });
    const req = request(headers), socket = req.socket;
    const first = readClientCertStatus(req), second = readClientCertStatus(req);
    expect(first).toEqual(second); expect(first).not.toBe(second);
    expect(req.headers).toBe(headers); expect(req.socket).toBe(socket);
    expect(trace).toEqual(["x-changmen-client-cert", "x-changmen-client-subject", "x-changmen-client-fingerprint", "x-changmen-client-cert", "x-changmen-client-subject", "x-changmen-client-fingerprint"]);
    expect(() => readClientCertStatus({ socket: { remoteAddress: "127.0.0.1" } })).toThrow(TypeError);
    const reason = new Error("coercion failure");
    expect(() => readClientCertStatus(request({ "x-changmen-client-cert": { toString() { throw reason; } } }))).toThrow(reason);
  });

  it("reads the binding flag dynamically with the existing production default", () => {
    for (const mode of ["production", "development", "PRODUCTION", undefined]) {
      vi.stubEnv("NODE_ENV", mode);
      for (const flag of [undefined, "", " ", "unexpected"]) { vi.stubEnv("CHANGMEN_CERT_LOGIN_BIND", flag); expect(isCertLoginBindEnabled()).toBe(mode === "production"); }
      for (const flag of ["1", "true", " YES ", "On"]) { vi.stubEnv("CHANGMEN_CERT_LOGIN_BIND", flag); expect(isCertLoginBindEnabled()).toBe(true); }
      for (const flag of ["0", "false", " NO ", "Off"]) { vi.stubEnv("CHANGMEN_CERT_LOGIN_BIND", flag); expect(isCertLoginBindEnabled()).toBe(false); }
    }
  });

  it("retains binding error precedence and username normalization", () => {
    vi.stubEnv("CHANGMEN_CERT_LOGIN_BIND", "1");
    expect(certLoginBindError("river", null)).toBe("需要有效的客户端证书才能登录");
    expect(certLoginBindError("river", { hasClientCert: false, get subject() { throw new Error("must not read subject"); } })).toBe("需要有效的客户端证书才能登录");
    expect(certLoginBindError("river", { hasClientCert: true, subject: "O=local" })).toBe("客户端证书无效（缺少 CN）");
    expect(certLoginBindError("other", { hasClientCert: true, subject: "CN=river" })).toBe("客户端证书与登录账号不匹配");
    expect(certLoginBindError("  RIVER ", { hasClientCert: true, subject: "CN=river" })).toBeNull();
    expect(certLoginBindError("", { hasClientCert: true, subject: "CN=river" })).toBe("客户端证书与登录账号不匹配");
  });

  it("returns before inspecting user or certificate values when binding is disabled", () => {
    vi.stubEnv("CHANGMEN_CERT_LOGIN_BIND", "0");
    const poison = new Proxy({}, { get() { throw new Error("must not inspect disabled binding"); } });
    expect(certLoginBindError(poison, poison)).toBeNull();
  });
});
