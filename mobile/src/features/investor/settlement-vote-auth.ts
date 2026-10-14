export type VoteAuthState = 'IDLE' | 'PIN_REQUIRED' | 'PIN_VERIFYING' | 'OTP_REQUIRED' | 'OTP_VERIFYING' | 'SUBMITTING_VOTE' | 'SUCCESS';
export type VoteDecision = 'APPROVE' | 'REJECT';

/** Synchronous guards prevent repeated taps before React commits a render. */
export function createSettlementVoteAuth(deps: {
  changed: (state: VoteAuthState, error: string | null) => void;
  verifyPin: (pin: string) => Promise<{ valid: boolean }>;
  verifyOtp: (otp: string) => Promise<boolean>;
  submit: (decision: VoteDecision, pin: string, otp: string) => Promise<void>;
  message: (error: unknown) => string;
}) {
  let state: VoteAuthState = 'IDLE';
  let decision: VoteDecision | null = null;
  let pin = '';
  let generation = 0;
  const change = (next: VoteAuthState, error: string | null = null) => {
    state = next;
    deps.changed(next, error);
  };
  return {
    open(value: VoteDecision) {
      if (state !== 'IDLE') return;
      decision = value;
      change('PIN_REQUIRED');
    },
    cancel() {
      if (state === 'SUBMITTING_VOTE' || state === 'SUCCESS') return;
      generation++;
      pin = '';
      decision = null;
      change('IDLE');
    },
    async verifyPin(value: string) {
      if (state !== 'PIN_REQUIRED' || !/^\d{4,6}$/.test(value)) return;
      const run = generation;
      change('PIN_VERIFYING');
      try {
        if (!(await deps.verifyPin(value)).valid) throw new Error('Mã PIN không đúng.');
        if (run !== generation) return;
        pin = value;
        change('OTP_REQUIRED');
      } catch (error) {
        if (run === generation) change('PIN_REQUIRED', deps.message(error));
      }
    },
    async verifyOtp(value: string) {
      if (state !== 'OTP_REQUIRED' || !decision || !/^\d{6}$/.test(value)) return;
      const run = generation;
      change('OTP_VERIFYING');
      try {
        if (!(await deps.verifyOtp(value))) throw new Error('Mã Smart OTP không đúng hoặc đã hết hạn.');
        if (run !== generation) return;
        change('SUBMITTING_VOTE');
        await deps.submit(decision, pin, value);
        pin = '';
        decision = null;
        change('SUCCESS');
      } catch (error) {
        if (run === generation) change('OTP_REQUIRED', deps.message(error));
      }
    },
  };
}
