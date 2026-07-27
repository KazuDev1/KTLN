export type PhoneVerificationConfirmation = {
  confirm: (code: string) => Promise<{
    user: {
      getIdToken: (forceRefresh?: boolean) => Promise<string>;
    } | null;
  } | null>;
};
