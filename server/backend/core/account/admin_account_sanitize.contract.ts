import type * as boundary from "./admin_account_sanitize.js";
import * as implementation from "./admin_account_projection.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const project: (input: unknown) => boundary.AdminAccountDto | null = implementation.sanitizeAccountForAdmin;
const output = implementation.sanitizeAccountForAdmin({ provider: "OB", balance: "7" });
if (output) {
  const money: number = output.balance;
  const currency: "CNY" | "USDT" = output.currency;
  const token: string | undefined = output.token;
  const deletedAt: number | null = output.deletedAt;
  const games: Record<string, boundary.AdminAccountGameDto> = output.game;
  const rates: boundary.AdminAccountRateDto[] = output.rateConfig;
  // @ts-expect-error Numeric output values have already been projected.
  const rawMoney: string = output.balance;
  // @ts-expect-error A missing raw token is represented as undefined.
  const requiredToken: string = output.token;
  void [money, currency, token, deletedAt, games, rates, rawMoney, requiredToken];
}
// @ts-expect-error Non-object inputs return null and callers must narrow it.
const alwaysAccount: (input: unknown) => boundary.AdminAccountDto = project;
// @ts-expect-error Projected game odds are strings.
const invalidGame: boundary.AdminAccountGameDto = { betCount: 1, profit: 0, odds: [1] };
void [entry, reverse, project, alwaysAccount, invalidGame];
