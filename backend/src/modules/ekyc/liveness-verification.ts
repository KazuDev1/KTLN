export type ProviderLivenessResult = {
  faceMatchScore: number;
  faceMatched?: boolean;
  failureReason?: string;
  livenessPassed?: boolean;
  passed: boolean;
};

export type LivenessVerificationResult = {
  faceMatchScore: number;
  faceMatched: boolean;
  failureReasons: string[];
  failedImageIndices: number[];
  livenessPassed: boolean;
  passed: boolean;
  verificationStatus: 'failed' | 'success';
};

/** A selfie is verified only when every required server-side check passes. */
export function aggregateLivenessResults(
  results: ProviderLivenessResult[],
): LivenessVerificationResult {
  const hasResults = results.length > 0;
  const livenessPassed =
    hasResults && results.every((item) => item.livenessPassed === true);
  const faceMatched =
    hasResults && results.every((item) => item.faceMatched === true);
  const passed = livenessPassed && faceMatched;

  return {
    faceMatchScore: hasResults
      ? results.reduce((sum, item) => sum + item.faceMatchScore, 0) /
        results.length
      : 0,
    faceMatched,
    failureReasons: results.flatMap((item) =>
      item.failureReason ? [item.failureReason] : [],
    ),
    failedImageIndices: results.flatMap((item, index) =>
      item.livenessPassed === true && item.faceMatched === true ? [] : [index],
    ),
    livenessPassed,
    passed,
    verificationStatus: passed ? 'success' : 'failed',
  };
}
