export type { SportObCredential, PreservedObAccount } from "./ob_sport_credential_policy.ts";
import type { SportObCredential, PreservedObAccount } from "./ob_sport_credential_policy.ts";

export declare function isObSportBetToken(token: unknown): boolean;
export declare function isObEsportToken(token: unknown): boolean;
export declare function cloneSportOb(raw: unknown): SportObCredential;
export declare function validateSportObMemberBinding(account: unknown, sportPatch: unknown): string;
export declare function mergeSportObPatch(stored: unknown, patch: unknown): SportObCredential | undefined;
export declare function preserveSportObOnAccountSave(incoming: unknown, stored: unknown): PreservedObAccount;
