import type {GtcExecution} from '@changmen/shared/pm_gtc';
import {mayHaveFinancialOriginal,failed} from './gtc_recovery_policy.ts';
import type {GtcRecoveryFailure} from './gtc_recovery_policy.ts';

declare const execution: GtcExecution;
const possible: boolean = mayHaveFinancialOriginal(execution);
const failure: GtcRecoveryFailure = failed({message:'untrusted'});
const marker: false = failure.ok;
const message: unknown = failure.message;
// @ts-expect-error no runtime defaults or structure were added for incomplete executions
mayHaveFinancialOriginal({});
// @ts-expect-error predicate remains synchronous
const pending: Promise<boolean> = mayHaveFinancialOriginal(execution);
// @ts-expect-error native Error.message can retain values supplied by JS callers
const text: string = failed(Error('native')).message;
// @ts-expect-error failures retain a literal false status
const success: true = failed(null).ok;
void [possible,failure,marker,message,pending,text,success];
