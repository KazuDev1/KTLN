CREATE TYPE "OtpPurpose" AS ENUM ('REGISTRATION', 'PASSWORD_RESET', 'PHONE_CHANGE', 'SENSITIVE_ACTION');
CREATE TYPE "SmsOtpProvider" AS ENUM ('MOCK', 'TWILIO');

CREATE TABLE "phone_verifications" (
  "id" UUID NOT NULL,
  "phone_number" TEXT NOT NULL,
  "purpose" "OtpPurpose" NOT NULL,
  "provider" "SmsOtpProvider" NOT NULL,
  "provider_reference" TEXT,
  "token_hash" TEXT,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "verified_at" TIMESTAMP(3),
  "consumed_at" TIMESTAMP(3),
  "revoked_at" TIMESTAMP(3),
  "failed_attempts" INTEGER NOT NULL DEFAULT 0,
  "requested_ip_hash" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "phone_verifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "phone_verifications_token_hash_key" ON "phone_verifications"("token_hash");
CREATE INDEX "idx_phone_verifications_phone_purpose_created" ON "phone_verifications"("phone_number", "purpose", "created_at");
CREATE INDEX "idx_phone_verifications_ip_created" ON "phone_verifications"("requested_ip_hash", "created_at");
CREATE INDEX "idx_phone_verifications_expires" ON "phone_verifications"("expires_at");
