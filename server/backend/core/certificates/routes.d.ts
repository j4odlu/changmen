/// <reference path="../../../../rds/certificate_admin_contracts.d.ts" />
import type { IncomingMessage, ServerResponse } from "node:http";
import type { CertificateAdminStore } from "@changmen/db";
import type { requireHttpUser } from "../auth/http_identity.js";
export interface CertificateRouteDependencies { db?: CertificateAdminStore; requireHttpUser?: typeof requireHttpUser }
export function tryCertificateRoutes(req: IncomingMessage, res: ServerResponse, dependencies?: CertificateRouteDependencies): Promise<boolean>;
