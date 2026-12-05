export type { AdminAccountDto, AdminAccountRateDto, AdminAccountGameDto } from "./admin_account_projection.ts";
import type { AdminAccountDto } from "./admin_account_projection.ts";

export declare function sanitizeAccountForAdmin(raw: unknown): AdminAccountDto | null;
