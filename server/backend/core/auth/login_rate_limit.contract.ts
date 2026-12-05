import { checkLoginRateLimit, recordLoginFailure, recordLoginSuccess, resetLoginRateLimitForTests } from "./login_rate_limit.ts";
import type { LoginRateLimitDecision } from "./login_rate_limit.ts";

const check: (userName: unknown, clientIp: unknown, now?: number) => LoginRateLimitDecision = checkLoginRateLimit;
const failure: (userName: unknown, clientIp: unknown, now?: number) => void = recordLoginFailure;
const success: (userName: unknown, clientIp: unknown) => void = recordLoginSuccess;
const reset: () => void = resetLoginRateLimitForTests;
const result: LoginRateLimitDecision = checkLoginRateLimit(null, { toString: () => "ip" }, 1_000);
const limited: boolean = result.limited;
const delay: number = result.retryAfterSec;
void [check, failure, success, reset, limited, delay];
// @ts-expect-error Timestamps at typed call sites are numeric.
checkLoginRateLimit("owner", "ip", "1000");
// @ts-expect-error Failure timestamps at typed call sites are numeric.
recordLoginFailure("owner", "ip", "1000");
// @ts-expect-error Retry delays retain their numeric result type.
const delayText: string = checkLoginRateLimit("owner", "ip").retryAfterSec;
// @ts-expect-error Recording success has no return value.
const successFlag: boolean = recordLoginSuccess("owner", "ip");
void [delayText, successFlag];
