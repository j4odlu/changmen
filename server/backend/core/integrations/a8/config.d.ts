/** File fields remain raw: existing callers receive them without normalization. */
export interface A8Credentials { userName: unknown; password: unknown }
export interface A8FileConfig extends Record<string, unknown>, A8Credentials {}
export interface RawA8ConfigInput { userName?: unknown; password?: unknown }
export interface A8DefaultCredentials { userName: string; password: string }
export interface SavedA8Config extends A8DefaultCredentials { updatedAt: number }
export const CONFIG_FILE: string;
export { A8_FORWARD_SITE } from './constants.js';
export function loadA8ConfigFile(): A8FileConfig | null;
export function saveA8Config(input: RawA8ConfigInput): SavedA8Config;
export function isA8AuthEnabled(): boolean;
export function resolveA8Credentials(body?: unknown): A8Credentials;
export function getHardcodedCredentials(): A8DefaultCredentials;
