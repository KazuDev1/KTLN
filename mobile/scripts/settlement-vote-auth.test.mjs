import test from 'node:test';
import assert from 'node:assert/strict';
import { createSettlementVoteAuth } from '../src/features/investor/settlement-vote-auth.ts';
function setup(overrides = {}) {
  const calls = []; let state = 'IDLE'; let error;
  const auth = createSettlementVoteAuth({
    changed: (s, e) => { state = s; error = e; },
    verifyPin: async () => { calls.push('pin'); return { valid: true }; },
    verifyOtp: async () => { calls.push('otp'); return true; },
    submit: async (decision) => { calls.push(`vote:${decision}`); },
    message: e => e.message,
    ...overrides,
  });
  return { auth, calls, state: () => state, error: () => error };
}
test('cancel PIN never votes', async () => {
 const s = setup(); s.auth.open('APPROVE'); s.auth.cancel();
 await s.auth.verifyPin('123456'); await s.auth.verifyOtp('123456');
 assert.equal(s.state(), 'IDLE'); assert.deepEqual(s.calls, []);
});
test('wrong PIN stays in PIN modal', async () => {
 const s = setup({ verifyPin: async () => ({ valid: false }) });
 s.auth.open('APPROVE'); await s.auth.verifyPin('123456'); await s.auth.verifyOtp('123456');
 assert.equal(s.state(), 'PIN_REQUIRED'); assert.ok(s.error()); assert.deepEqual(s.calls, []);
});
test('valid PIN only opens OTP; cancelling OTP never votes', async () => {
 const s = setup(); s.auth.open('APPROVE'); await s.auth.verifyPin('123456');
 assert.equal(s.state(), 'OTP_REQUIRED'); assert.deepEqual(s.calls, ['pin']);
 s.auth.cancel(); await s.auth.verifyOtp('123456'); assert.equal(s.state(), 'IDLE'); assert.deepEqual(s.calls, ['pin']);
});
test('wrong OTP stays in OTP and never votes', async () => {
 const s = setup({ verifyOtp: async () => false }); s.auth.open('APPROVE');
 await s.auth.verifyPin('123456'); await s.auth.verifyOtp('000000');
 assert.equal(s.state(), 'OTP_REQUIRED'); assert.ok(s.error()); assert.deepEqual(s.calls, ['pin']);
});
test('double taps at every step submit exactly once after OTP success', async () => {
 const s = setup(); s.auth.open('APPROVE'); s.auth.open('REJECT');
 await Promise.all([s.auth.verifyPin('123456'), s.auth.verifyPin('123456')]);
 await Promise.all([s.auth.verifyOtp('654321'), s.auth.verifyOtp('654321')]);
 await s.auth.verifyOtp('654321');
 assert.deepEqual(s.calls, ['pin', 'otp', 'vote:APPROVE']); assert.equal(s.state(), 'SUCCESS');
});
test('vote error stays in OTP modal for explicit retry', async () => {
 let count = 0;
 const s = setup({ submit: async () => { count++; throw new Error('Vote unavailable'); } });
 s.auth.open('APPROVE'); await s.auth.verifyPin('123456'); await s.auth.verifyOtp('654321');
 assert.equal(count, 1); assert.equal(s.state(), 'OTP_REQUIRED'); assert.equal(s.error(), 'Vote unavailable');
});
test('cancel while PIN or OTP verification is in flight ignores late success', async () => {
 for (const step of ['pin', 'otp']) {
  let resolve; const pending = new Promise(r => { resolve = r; });
  const s = setup(step === 'pin' ? { verifyPin: () => pending } : { verifyOtp: () => pending });
  s.auth.open('APPROVE');
  if (step === 'otp') await s.auth.verifyPin('123456');
  const request = step === 'pin' ? s.auth.verifyPin('123456') : s.auth.verifyOtp('654321');
  s.auth.cancel(); resolve(step === 'pin' ? { valid: true } : true); await request;
  assert.equal(s.state(), 'IDLE'); assert.ok(!s.calls.some(c => c.startsWith('vote:')));
 }
});
test('REJECT preserves contract and requires the same auth chain', async () => {
 const s = setup(); s.auth.open('REJECT'); await s.auth.verifyPin('123456'); await s.auth.verifyOtp('654321');
 assert.deepEqual(s.calls, ['pin', 'otp', 'vote:REJECT']);
});
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(new URL('../package.json', import.meta.url));
const ts = require('typescript');
const OTPAuth = require('otpauth');
const source = readFileSync(new URL('../src/features/auth/services/smart-otp-generator.ts', import.meta.url), 'utf8');
const credential = { secret: 'JBSWY3DPEHPK3PXP', period: 30, digits: 6, algorithm: 'SHA1' };
let stored = credential;
const module = { exports: {} };
new Function('require', 'module', 'exports', ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(
 id => id === 'otpauth' ? OTPAuth : { smartOtpStorage: { getSmartOtpSecret: async () => stored } }, module, module.exports,
);
test('real device TOTP validates current code and rejects malformed/wrong code', async () => {
 const { generateSmartOtp, validateDeviceSmartOtp } = module.exports;
 assert.equal(await validateDeviceSmartOtp('user', generateSmartOtp(credential)), true);
 assert.equal(await validateDeviceSmartOtp('user', 'abc123'), false);
 const totp = new OTPAuth.TOTP({ secret: credential.secret });
 const wrong = Array.from({ length: 10 }, (_, i) => String(i).padStart(6, '0')).find(token => totp.validate({ token, window: 1 }) === null);
 assert.equal(await validateDeviceSmartOtp('user', wrong), false);
 stored = null;
 await assert.rejects(validateDeviceSmartOtp('user', '123456'), /chưa được kích hoạt/);
 stored = credential;
});
