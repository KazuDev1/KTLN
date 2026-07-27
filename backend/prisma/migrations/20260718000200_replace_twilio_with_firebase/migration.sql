ALTER TABLE "p2p_users" ADD COLUMN "firebase_uid" TEXT;

CREATE UNIQUE INDEX "p2p_users_firebase_uid_key" ON "p2p_users"("firebase_uid");

DROP TABLE IF EXISTS "phone_verifications";
DROP TYPE IF EXISTS "SmsOtpProvider";
DROP TYPE IF EXISTS "OtpPurpose";
