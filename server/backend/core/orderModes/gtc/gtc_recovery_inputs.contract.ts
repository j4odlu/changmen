import {decode,boolean,identities,dictionary} from './gtc_recovery_inputs.ts';

const decoded: unknown = decode('{"wire":47}');
const enabled: boolean = boolean('true');
const ids: Array<string | undefined> = identities([], 1000);
const known: Record<string, unknown> = dictionary({}, value => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
// Existing validator truthiness also permits non-boolean and asynchronous results.
dictionary({}, () => Promise.resolve(false));
// @ts-expect-error parser remains synchronous
const asynchronous: Promise<unknown> = decode('false');
// @ts-expect-error sparse arrays preserve a possible undefined identity
const dense: string[] = identities(Array(2), 2);
// @ts-expect-error known values remain unknown until a caller narrows them
const revision: number = known['identity'];
// @ts-expect-error the existing numeric limit is required
identities([], '1000');
void [decoded, enabled, ids, known, asynchronous, dense, revision];
