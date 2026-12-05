import type * as boundary from "./role_filter.js";
import * as implementation from "./user_visibility.ts";

const entry: typeof boundary = implementation;
const reverse: typeof implementation = entry;
const profiles = [{ id: "owner", team_id: "team", reportLabel: "kept" }];
const filtered = implementation.filterProfiles(profiles, new Set(["owner"]));
const label: string = filtered[0].reportLabel;
const empty: { id: string }[] = implementation.filterProfiles(null, new Set());
const visible: Set<string> | null = implementation.resolveVisibleUserIds({ id: "leader", role: "leader", teamId: "team" }, profiles);
const scoped: Promise<boundary.AdminMonthReportScope> = implementation.getAdminMonthReportScope({ role: "admin" }, { userId: "owner" });
const literal: "__none__" = implementation.UNGROUPED_TEAM_ID;
void [entry, reverse, label, empty, visible, scoped, literal];
// @ts-expect-error Visible IDs use string keys, matching the existing String(id) lookup.
implementation.filterProfiles(profiles, new Set([7]));
// @ts-expect-error Restricted report scope has a list of string IDs.
const wrongIds: boundary.AdminMonthReportScope = { userIds: [7] };
// @ts-expect-error Scope error results cannot contain a successful report selection.
const mixed: boundary.AdminMonthReportScope = { error: "denied", userId: "owner" };
// @ts-expect-error Monthly reports return asynchronous scopes.
const synchronous: (caller: boundary.ScopeProfile, query: boundary.MonthReportQuery) => boundary.AdminMonthReportScope = implementation.getAdminMonthReportScope;
void [wrongIds, mixed, synchronous];
