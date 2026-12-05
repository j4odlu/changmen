import { listPmGtc, listPmGtcByIds, createPmGtc, mutatePmGtc, type CreateGtcExecutionInput } from "./rds/orderModes/gtc/pm_gtc_store.js";
import type { GtcExecution } from "@changmen/shared/pm_gtc";
declare const input: CreateGtcExecutionInput;
const created: Promise<GtcExecution> = createPmGtc(input);
const rows: Promise<GtcExecution[]> = listPmGtc("owner", 42, { id: 3 });
const ids: Promise<GtcExecution[]> = listPmGtcByIds("owner", ["id", "id"]);
const changed: Promise<GtcExecution> = mutatePmGtc("owner", "id", 3, { kind: "authorize_pm" });
void [created, rows, ids, changed];
// @ts-expect-error creation needs its original plan and identities
createPmGtc({ id: "id" });
// @ts-expect-error commands retain the shared discriminated contract
mutatePmGtc("owner", "id", 3, { kind: "invalid" });
// @ts-expect-error reads remain asynchronous
const immediate: GtcExecution[] = listPmGtc("owner");
void immediate;
