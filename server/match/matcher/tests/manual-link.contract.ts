import { analyzeSideAlignment, linkPlatformTeams, linkPlatformToClientMatch, linkPlatformToPlatform, previewLinkPlatformTeams, registerTeamPlatformMap, setClientMatchPlatformSideOverride } from "../link/index.ts";
import type { LinkAlignment } from "../types/manual-link.ts";
const raw: unknown = "raw request value";
const alignment: LinkAlignment = analyzeSideAlignment(raw, raw, raw, raw);
const pair = linkPlatformTeams({ a: raw, b: raw });
const preview = previewLinkPlatformTeams({ a: raw, b: raw });
const client = linkPlatformToClientMatch({ platform: raw, sourceMatchId: raw, clientMatchId: raw, reversed: raw });
const platform = linkPlatformToPlatform({ platform: raw, sourceMatchId: raw, targetPlatform: raw, targetMatchId: raw });
const registration = registerTeamPlatformMap({ platform: raw, platformId: raw, platformName: raw, gameCode: raw });
const override = setClientMatchPlatformSideOverride({ clientMatchId: raw, platform: raw, reversed: raw });
async function inspect() {
  const result = await client;
  const id: number = result.client_match_id;
  const reversed: boolean = result.reversed;
  const mode: LinkAlignment["mode"] = result.sideAlignment;
  const canonicalId: string = (await pair).gb_team_id;
  const pending: boolean = (await preview).will_allocate_gb_team_id;
  const writes: number = (await platform).teamMapsWritten;
  const storedMode: string = (await override).mode;
  void [id, reversed, mode, canonicalId, pending, writes, storedMode];
}
// @ts-expect-error Client-link inputs retain the required raw identity fields.
linkPlatformToClientMatch({ platform: "PB" });
// @ts-expect-error Alignment results are a closed presentation union.
const invalidMode: "always" = alignment.mode;
void [inspect, registration, invalidMode];
