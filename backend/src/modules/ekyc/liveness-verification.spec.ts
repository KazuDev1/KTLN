import { aggregateLivenessResults } from './liveness-verification';

describe('aggregateLivenessResults', () => {
  it('marks verification successful only when face matching and liveness both pass', () => {
    expect(
      aggregateLivenessResults([
        {
          faceMatchScore: 98,
          faceMatched: true,
          livenessPassed: true,
          passed: true,
        },
        {
          faceMatchScore: 97,
          faceMatched: true,
          livenessPassed: true,
          passed: true,
        },
        {
          faceMatchScore: 99,
          faceMatched: true,
          livenessPassed: true,
          passed: true,
        },
      ]),
    ).toMatchObject({
      faceMatched: true,
      failedImageIndices: [],
      livenessPassed: true,
      passed: true,
      verificationStatus: 'success',
    });
  });

  it.each([
    [
      'face mismatch',
      { faceMatched: false, livenessPassed: true, passed: false },
    ],
    [
      'liveness failed',
      { faceMatched: true, livenessPassed: false, passed: false },
    ],
    ['image quality / malformed provider result', { passed: false }],
  ])('marks %s as failed', (_scenario, result) => {
    expect(
      aggregateLivenessResults([{ faceMatchScore: 0, ...result }]),
    ).toMatchObject({
      passed: false,
      verificationStatus: 'failed',
    });
  });

  it.each([
    'network error',
    'request timeout',
    'HTTP non-2xx',
    'null provider response',
  ])('does not treat %s as verified', () => {
    expect(aggregateLivenessResults([])).toMatchObject({
      faceMatched: false,
      livenessPassed: false,
      passed: false,
      verificationStatus: 'failed',
    });
  });
});
