import path from 'node:path';
export const owner = '12345678-1234-1234-1234-123456789abc';
export const clock = Date.parse('2030-01-01T00:00:00Z');
export function issuerPorts() {
  const h = { calls: [], failure: null, seen: {}, time: clock, env: { CERT_ISSUER_CERT: 'synthetic-issuer', CERT_ISSUER_KEY: 'synthetic-key', CERT_ISSUER_CHAIN: 'synthetic-chain', CERT_CA_BUNDLE: 'synthetic-root' }, certificates: {} };
  const cert = (ca, subject) => ({ ca, subject, keyUsage: ['1.3.6.1.5.5.7.3.2'], fingerprint256: 'AA:BB:00', serialNumber: '0123', validFrom: new Date(clock - 86400000).toISOString(), validTo: new Date(clock + 400 * 86400000).toISOString(), toString() { return 'synthetic-public-' + subject; } });
  h.certificates.client = cert(false, 'CN=synthetic-client'); h.certificates.issuer = cert(true, 'CN=synthetic-issuer'); h.certificates.root = cert(true, 'CN=synthetic-root');
  h.port = (name, args) => {
    h.calls.push([name, args]); const count = h.seen[name] = (h.seen[name] || 0) + 1;
    if (h.failure?.[0] === name && (h.failure[1] === undefined || h.failure[1] === count)) throw h.failure[2];
    if (name === 'existsSync') return h.exists ? h.exists(args[0]) : true;
    if (name === 'tmpdir') return path.join('synthetic', 'tmp');
    if (name === 'mkdtemp') return args[0] + count;
    if (name === 'readFile') return args[0] === h.env.CERT_ISSUER_CERT ? Buffer.from('issuer') : args[0] === h.env.CERT_CA_BUNDLE ? Buffer.from('root') : args[1] === 'utf8' ? 'client' : Buffer.from('synthetic-installation');
    if (name === 'X509Certificate') { const key = Buffer.isBuffer(args[0]) ? args[0].toString() : args[0]; if (!h.certificates[key]) throw Error('synthetic invalid certificate'); return h.certificates[key]; }
    if (name === 'randomBytes') return Buffer.alloc(args[0], 0x12);
  };
  return h;
}

// Node's custom loader intercepts only issuer imports. No disk or subprocess port falls through.
export function issuerHookSource() {
  return `
import { registerHooks } from 'node:module';
const data = source => 'data:text/javascript,' + encodeURIComponent(source);
const forward = (name, async = false) => 'export ' + (async ? 'async ' : '') + 'function ' + name + '(...args){return globalThis.__issuerPorts.port(' + JSON.stringify(name) + ',args)}';
const ports = {
 'node:crypto': data('export class X509Certificate {constructor(...args){return globalThis.__issuerPorts.port("X509Certificate",args)}};' + forward('randomBytes')),
 'node:fs/promises': data(['mkdtemp','chmod','writeFile','readFile','rm'].map(name => forward(name,true)).join(';')),
 'node:fs': data(forward('existsSync')),
 'node:os': data(forward('tmpdir')),
 'node:child_process': data('export function execFile(...args){const callback=args.pop();try{globalThis.__issuerPorts.port("execFile",args);callback(null,"synthetic stdout","synthetic stderr")}catch(error){callback(error)}}')
};
registerHooks({ resolve(spec,context,next) { if (/\\/(issuer\\.js|certificate_issuer\\.ts)(\\?|$)/.test(context.parentURL || '')) { if (ports[spec]) return {shortCircuit:true,url:ports[spec]}; if (!['node:path','node:util','./certificate_issuer.ts'].includes(spec)) throw Error('Unexpected issuer dependency: '+spec); } return next(spec,context); } });
`;
}
