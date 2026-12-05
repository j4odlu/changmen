import {parseEsportJsonField, requirePlayerId} from './pf_request_fields.ts';
import type {PlayerIdRequirement} from './pf_request_fields.ts';
const parsed: unknown = parseEsportJsonField('{"data":{}}');
const required: PlayerIdRequirement = requirePlayerId({playerId: 0});
function consume(result: PlayerIdRequirement): unknown {return result.ok ? result.playerId : result.msg;}
// @ts-expect-error Parsing remains opaque until existing business code narrows it.
const validated: {data: object} = parseEsportJsonField('{}');
// @ts-expect-error A successful required-field result must retain the raw identifier.
const incomplete: PlayerIdRequirement = {ok: true};
// @ts-expect-error Presence checking does not normalize identifiers to numbers.
const numeric: number = requirePlayerId({playerId: '7'}).playerId;
void [parsed, required, consume, validated, incomplete, numeric];
