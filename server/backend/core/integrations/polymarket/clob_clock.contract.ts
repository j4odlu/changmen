import {clobTimestamp, clobClockInfo, prepareClobClock, getClobClockSamples, clearClobClocksForTests} from './clob_clock_runtime.ts';
import type {ClobClockSample} from './clob_clock_runtime.ts';
const ready: Promise<number> = prepareClobClock(new URL('https://clob.polymarket.com'));
const timestamp: number = clobTimestamp('https://clob.polymarket.com');
const source: 'clob_time' = clobClockInfo('https://clob.polymarket.com').source;
const samples: ClobClockSample[] = getClobClockSamples();
const cleared: void = clearClobClocksForTests();
// @ts-expect-error Preparation remains asynchronous.
const immediate: number = prepareClobClock('https://clob.polymarket.com');
// @ts-expect-error Sample durations retain their numeric contract.
const duration: string = samples[0]!.ms;
void [ready, timestamp, source, samples, cleared, immediate, duration];
