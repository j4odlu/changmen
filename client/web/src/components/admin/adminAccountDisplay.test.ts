import { describe, expect, it } from "vitest";
import type { AdminAccountDetail } from "@/types/admin";
import { adminAccountToPlatformAccount, buildAdminAccountDisplayRows, buildAdminDeletedAccountCards, buildAdminDeletedAccountGroups, buildAdminDeletedAccountCategories } from "@/components/admin/adminAccountDisplay";

function account(patch: Partial<AdminAccountDetail>): AdminAccountDetail {
  return {
    accountId: 101,
    platform: "OB",
    platformId: 0,
    platformName: "OB",
    playerName: "tester",
    balance: 0,
    credit: 0,
    currency: "CNY",
    winBalance: 0,
    unsettle: 0,
    proxyId: 0,
    pause: false,
    markupOnly: false,
    noMarkup: false,
    active: false,
    minOdds: 0,
    maxOdds: 0,
    minDefault: 0,
    maxDefault: 0,
    profit: 0,
    maxProfit: 0,
    maxBetCount: 0,
    maxOrder: 0,
    todayOrder: 0,
    today: 0,
    orderCount: 0,
    totalProfit: 0,
    maxBalance: 0,
    maxWinBalance: 0,
    description: "",
    realName: "",
    mobile: "",
    city: "",
    multiply: 1,
    maxBalanceOdds: 2,
    lastOdds: false,
    workTimes: [],
    rateConfig: [],
    game: {},
    gatewayHost: "",
    hasCredentials: true,
    updateTime: 0,
    ...patch,
  };
}

describe("adminAccountToPlatformAccount", () => {
  it("passes venueAccountName into PlatformAccount for admin preview", () => {
    const acc = adminAccountToPlatformAccount(account({
      accountId: 105,
      platform: "Polymarket",
      platformName: "pm",
      playerName: "pn",
      venueMemberId: "9034407",
      venueAccountName: "kakaxiduo",
    }));
    expect(acc.venueAccountName).toBe("kakaxiduo");
    expect(acc.venueMemberId).toBe("9034407");
  });
});

describe("buildAdminAccountDisplayRows", () => {
  it("uses venueAccountName in title", () => {
    const [row] = buildAdminAccountDisplayRows([account({
      accountId: 13,
      platform: "OB",
      platformName: "OB",
      playerName: "5",
      venueAccountName: "p07chengyan124",
    })]);
    expect(row.title).toBe("OB / p07chengyan124");
  });
});

describe("buildAdminDeletedAccountCards", () => {
  it("shows only the dedicated balance success time, independently of account edits and deletion", () => {
    const successAt = new Date(2026, 11, 9, 10, 5, 30).getTime();
    const [card] = buildAdminDeletedAccountCards([account({ balanceUpdatedAt: successAt, updateTime: successAt + 5000, deletedAt: successAt + 10000 })]);
    expect(card.balanceUpdatedAtText).toBe(new Date(successAt).toLocaleString());
    expect(card.account.balanceUpdatedAt).toBe(successAt);
  });
  it.each([undefined, 0, -1, NaN, Infinity, 9e20])("does not invent a success time for absent/invalid timestamp %s", (balanceUpdatedAt) => {
    const [card] = buildAdminDeletedAccountCards([account({ balanceUpdatedAt, updateTime: Date.now(), deletedAt: Date.now() })]);
    expect(card.balanceUpdatedAtText).toBe("暂无记录");
  });
  it.each([
    ["manual", "账户被黑", "正常删除"],
    ["loss", "正常删除", "账户被黑自动删除"],
    [undefined, "账户被黑", "其他原因删除"],
    [undefined, "", "删除原因未记录"],
    [undefined, undefined, "删除原因未记录"],
  ] as const)("uses the persisted deletion type %s instead of free text", (deletionType, deleteDescription, deletionLabel) => {
    const [card] = buildAdminDeletedAccountCards([account({ deletionType, deleteDescription, description: "账户被黑", deletedAt: 100 })]);
    expect(card).toMatchObject({ deletionLabel });
  });
  it("orders deleted snapshots newest first without changing the source or losing card data", () => {
    const rows = [
      account({ accountId: 1, deletedAt: 100, balance: 42.75 }),
      account({ accountId: 2, deletedAt: 300, balance: 0, venueAccountName: "venue-name", today: 8 }),
      account({ accountId: 3, deletedAt: 200, balance: -10 }),
    ];
    const cards = buildAdminDeletedAccountCards(rows);
    expect(cards.map(card => card.account.accountId)).toEqual([2, 3, 1]);
    expect(rows.map(row => row.accountId)).toEqual([1, 2, 3]);
    expect(cards[0]).toMatchObject({ deletedAt: 300, account: { balance: 0, venueAccountName: "venue-name", today: 8 } });
    expect(cards.map(card => card.account.balance)).toEqual([0, -10, 42.75]);
  });
});

describe("buildAdminDeletedAccountGroups", () => {
  it("groups by deletion month across years and keeps newest deletions first within each month", () => {
    const rows = [
      account({ accountId: 1, deletedAt: new Date(2026, 11, 31, 23, 59).getTime() }),
      account({ accountId: 2, deletedAt: new Date(2027, 0, 1, 0, 1).getTime() }),
      account({ accountId: 3, deletedAt: new Date(2026, 11, 1).getTime(), updateTime: new Date(2027, 1, 1).getTime() }),
      account({ accountId: 4, deletedAt: null }),
    ];
    const groups = buildAdminDeletedAccountGroups(rows);
    expect(groups.map(group => group.month)).toEqual(["2027-01", "2026-12", "删除月份未知"]);
    expect(groups.map(group => group.cards.map(card => card.account.accountId))).toEqual([[2], [1, 3], [4]]);
    expect(buildAdminDeletedAccountGroups([])).toEqual([]);
  });
});

describe("buildAdminDeletedAccountCategories", () => {
  it("separates deletion types into sections and retains descending months and times within each", () => {
    const categories = buildAdminDeletedAccountCategories([
      account({ accountId: 1, deletionType: "manual", deletedAt: new Date(2026, 10, 30).getTime() }),
      account({ accountId: 2, deletionType: "loss", deletedAt: new Date(2026, 11, 2).getTime() }),
      account({ accountId: 3, deletionType: "manual", deletedAt: new Date(2026, 11, 3).getTime() }),
      account({ accountId: 4, deletionType: "manual", deletedAt: new Date(2026, 11, 1).getTime() }),
      account({ accountId: 5, description: "账户被黑", deletedAt: new Date(2026, 11, 4).getTime() }),
    ]);
    expect(categories.map(({ label, count }) => ({ label, count }))).toEqual([
      { label: "正常删除", count: 3 }, { label: "账户被黑自动删除", count: 1 }, { label: "删除原因未记录", count: 1 },
    ]);
    expect(categories[0].months.map(group => group.month)).toEqual(["2026-12", "2026-11"]);
    expect(categories.map(category => category.type)).toEqual(["info", "danger", "warning"]);
    expect(categories[0].months.map(group => group.cards.map(card => card.account.accountId))).toEqual([[3, 4], [1]]);
    expect(buildAdminDeletedAccountCategories([])).toEqual([]);
  });
});
