import { handlePmGtc } from "./gtc_handler.ts";
import type { GtcHandlerInput } from "./gtc_handler.ts";

const body: GtcHandlerInput = { clientImport: "true", knownRevisions: "{}", ids: "[]", owner: "ignored" };
const response: Promise<unknown> = handlePmGtc("Pm_GtcList", body, "owner");
// @ts-expect-error action dispatch reads the request body object
handlePmGtc("Pm_GtcList", null, "owner");
// @ts-expect-error dispatch is asynchronous and actions have different return shapes
const immediate: boolean = handlePmGtc("Pm_GtcList", body, "owner");
// @ts-expect-error dispatch output must be interpreted according to the requested action
const success: boolean = await response;
void [body, response, immediate, success];
