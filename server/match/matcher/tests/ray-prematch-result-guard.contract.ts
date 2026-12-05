import { filterRayRiskMatches, hasRayPrematchAnomaly, observeRayMatchResult, readRayRiskIds } from "@changmen/matcher/ray_match_risk.js";
import type { RayGuardFilterOptions } from "../types/ray-prematch-result-guard.ts";
const input = [{ ID: 7, Matchs: { RAY: "910001" }, metadata: { label: "unchanged" } }] as const;
const options: RayGuardFilterOptions = { persist: false };
const filtered = filterRayRiskMatches(input, options);
const label: "unchanged" = filtered[0].metadata.label;
const id: 7 = filtered[0].ID;
const ids: string[] = readRayRiskIds();
const nativeFact: unknown = { untrusted: true };
const anomaly: boolean = hasRayPrematchAnomaly("910001", nativeFact);
const observed: void = observeRayMatchResult("910001", nativeFact);
// @ts-expect-error Persistence is a boolean option, not a string.
filterRayRiskMatches(input, { persist: "false" });
// @ts-expect-error A source map must be a dictionary rather than a number.
filterRayRiskMatches([{ Matchs: 7 }]);
// @ts-expect-error Clock overrides are numeric milliseconds.
hasRayPrematchAnomaly("910001", nativeFact, "now");
// @ts-expect-error Surviving rows retain their original metadata type.
const invalid: number = filtered[0].metadata.label;
void [label, id, ids, anomaly, observed, invalid];
