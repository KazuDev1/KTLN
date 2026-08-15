# Staff user separation

`users` is reserved for customer principals (`BORROWER` and `INVESTOR`). Internal
operators are stored in the separate `staff_users` collection and can only hold
the `ADMIN` or `EMPLOYEE` role.

The retired development-admin login was a hardcoded, non-persistent token path;
it did not create or depend on a customer `User` record. Therefore no DEV data
backfill is required. Existing customer records must not be copied to
`staff_users`.

Bootstrap the initial administrator explicitly with environment-supplied
credentials:

```powershell
$env:STAFF_ADMIN_EMAIL='admin@example.com'
$env:STAFF_ADMIN_PASSWORD='<strong-secret>'
npm run seed:staff-admin
```

The script is idempotent and never creates a Fineract client, savings account,
eKYC profile, borrower profile, or investor profile.

The staff local-auth implementation is intentionally independent from the
current Keycloak customer integration. The current repository has no dedicated
staff Keycloak realm/client; introduce one only with an explicit identity
provider migration, not by reusing customer subjects.
