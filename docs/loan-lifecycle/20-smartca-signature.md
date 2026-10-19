# Loan application signature — SmartCA provider boundary

Loan application contracts support exactly two new signing methods:

- `HANDWRITTEN`: the borrower draws a signature in the mobile app. The PNG is
  hashed and stored as a private MinIO object.
- `SMART_CA`: the backend creates a provider transaction bound to the current
  loan, contract id, version and document hash. The development provider is a
  `VNPT_SMART_CA_MOCK`; it does not issue or emulate a real VNPT certificate.

The mock sequence is:

```text
create transaction (PENDING_USER_CONFIRMATION)
  -> borrower confirms in the development-only endpoint
  -> transaction SIGNED
  -> exact contract becomes ACTIVE
  -> loan submit validates the current contract version/hash
```

The provider is selected with `SMART_CA_PROVIDER=mock|vnpt`. `vnpt` now includes
a documented sp769 sandbox Web API client and borrower certificate preflight.
Business PDF signing remains fail-closed until signature format, PDF assembly
and verification are confirmed and implemented. See
[sandbox implementation report](28-smartca-sandbox-implementation.md).
Provider credentials remain backend configuration and are never
sent to Mobile. Mock confirmation is disabled in production.

Smart OTP remains available for unrelated transaction authentication flows such
as investment and repayment; it is not a loan-application contract signature
method.
