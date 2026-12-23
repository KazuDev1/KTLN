/** Version 1 used a signed application. Version 2 records explicit consent
 * to submit the application, keeping loan signatures separate. */
export function hasApplicationConsent(loan: {
  contractFlowVersion?: number;
  applicationConsentAt?: Date | null;
  applicationSignatureStatus?: string | null;
}): boolean {
  return loan.contractFlowVersion === 2
    ? Boolean(loan.applicationConsentAt)
    : loan.applicationSignatureStatus === 'SIGNED';
}

export const applicationConsentFilter = {
  $or: [
    { contractFlowVersion: 2, applicationConsentAt: { $ne: null } },
    {
      contractFlowVersion: { $ne: 2 },
      applicationSignatureStatus: 'SIGNED' as const,
    },
  ],
};
