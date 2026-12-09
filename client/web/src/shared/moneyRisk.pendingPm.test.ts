import { expect, it } from "vitest";
import type { OrderRow } from "@/types/order";
import { executeMoneyRisk } from "./moneyRisk";

it("pending PM submissions do not dilute rejection rates or change financial risk tags", () => {
  const rejected = { Type: "Polymarket", Status: "Reject", BetMoney: 100, Money: 0, CreateAt: Date.now() } as OrderRow;
  const input = { MoneyLog: [], Balance: 0, Orders: [rejected] };
  const baseline = executeMoneyRisk(input);
  expect(executeMoneyRisk({ ...input, Orders: [rejected, { ...rejected, Status: "Pending" }] })).toEqual(baseline);
  expect(executeMoneyRisk({ ...input, Orders: [rejected, { ...rejected, Type: "RAY", Status: "Pending" }] }))
    .not.toEqual(baseline);
});

it.each([undefined, NaN, Infinity])("does not replace unavailable balance %s with zero in funding ratios", (Balance) => {
  const input = { MoneyLog: [{ Type: "Recharge", Money: 100, CreateAt: 1 }], Orders: [] };
  const tags = executeMoneyRisk({ ...input, Balance });
  expect(tags.find(tag => tag.Name.startsWith("充提比"))?.Name).toBe("充提比（余额不可用，暂不计算）");
  expect(tags.filter(tag => !tag.Name.startsWith("充提比")))
    .toEqual(executeMoneyRisk({ ...input, Balance: 0 }).filter(tag => !tag.Name.startsWith("充提比")));
  expect(executeMoneyRisk({ ...input, Balance: 0 }).find(tag => tag.Name.startsWith("充提比"))?.Name).toContain("0.0倍");
});
