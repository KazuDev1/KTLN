CREATE TYPE "P2pUserStatus" AS ENUM ('PENDING_REGISTRATION', 'ACTIVE', 'SUSPENDED', 'LOCKED', 'DISABLED');
CREATE TYPE "P2pRoleCode" AS ENUM ('BORROWER', 'LENDER', 'ADMIN', 'SUPPORT');
CREATE TYPE "EkycStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'SUBMITTED', 'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'MANUAL_REVIEW');
CREATE TYPE "RegistrationProvisioningStatus" AS ENUM ('STARTED', 'KEYCLOAK_CREATED', 'FINERACT_CREATED', 'LOCAL_USER_CREATED', 'COMPLETED', 'COMPENSATION_REQUIRED', 'FAILED');
CREATE TYPE "EkycDocumentSide" AS ENUM ('FRONT', 'BACK', 'SELFIE');

CREATE TABLE "p2p_users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "phone_number" TEXT NOT NULL,
    "email" TEXT,
    "full_name" TEXT NOT NULL,
    "date_of_birth" DATE,
    "gender" TEXT,
    "status" "P2pUserStatus" NOT NULL DEFAULT 'PENDING_REGISTRATION',
    "phone_verified" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "keycloak_user_id" TEXT,
    "fineract_client_id" TEXT,
    "fineract_account_no" TEXT,
    "ekyc_status" "EkycStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "last_login_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "p2p_users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "p2p_user_roles" (
    "user_id" UUID NOT NULL,
    "role" "P2pRoleCode" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "p2p_user_roles_pkey" PRIMARY KEY ("user_id", "role")
);

CREATE TABLE "registration_jobs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "correlation_id" TEXT NOT NULL,
    "idempotency_key" TEXT,
    "user_id" UUID NOT NULL,
    "status" "RegistrationProvisioningStatus" NOT NULL DEFAULT 'STARTED',
    "keycloak_user_id" TEXT,
    "fineract_client_id" TEXT,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "last_error_code" TEXT,
    "compensation_required" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "registration_jobs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "p2p_development_credentials" (
    "user_id" UUID NOT NULL,
    "password_hash" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "p2p_development_credentials_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "p2p_refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "p2p_refresh_tokens_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ekyc_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "public_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_session_id" TEXT,
    "provider_reference_id" TEXT,
    "status" "EkycStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "document_type" TEXT,
    "citizen_id_masked" TEXT,
    "citizen_id_hash" TEXT,
    "full_name" TEXT,
    "date_of_birth" DATE,
    "gender" TEXT,
    "nationality" TEXT,
    "permanent_address" TEXT,
    "current_address" TEXT,
    "issue_date" DATE,
    "issue_place" TEXT,
    "expiry_date" DATE,
    "liveness_result" BOOLEAN,
    "face_match_score" DECIMAL(5,4),
    "rejection_code" TEXT,
    "rejection_reason" TEXT,
    "submitted_at" TIMESTAMP(3),
    "reviewed_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "expired_at" TIMESTAMP(3),
    "consent_accepted_at" TIMESTAMP(3),
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ekyc_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ekyc_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "profile_id" UUID NOT NULL,
    "provider_session_id" TEXT NOT NULL,
    "status" "EkycStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "submitted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ekyc_sessions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ekyc_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "session_id" UUID NOT NULL,
    "side" "EkycDocumentSide" NOT NULL,
    "storage_reference" TEXT NOT NULL,
    "checksum" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ekyc_documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ekyc_webhook_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "session_id" UUID NOT NULL,
    "provider_event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ekyc_webhook_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "correlation_id" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "p2p_users_phone_number_key" ON "p2p_users"("phone_number");
CREATE UNIQUE INDEX "p2p_users_email_key" ON "p2p_users"("email");
CREATE UNIQUE INDEX "p2p_users_keycloak_user_id_key" ON "p2p_users"("keycloak_user_id");
CREATE UNIQUE INDEX "p2p_users_fineract_client_id_key" ON "p2p_users"("fineract_client_id");
CREATE INDEX "idx_p2p_users_ekyc_status" ON "p2p_users"("ekyc_status");
CREATE INDEX "idx_p2p_users_created_at" ON "p2p_users"("created_at");
CREATE INDEX "idx_p2p_user_roles_role" ON "p2p_user_roles"("role");
CREATE UNIQUE INDEX "p2p_refresh_tokens_token_hash_key" ON "p2p_refresh_tokens"("token_hash");
CREATE INDEX "idx_p2p_refresh_tokens_user_id" ON "p2p_refresh_tokens"("user_id");
CREATE INDEX "idx_p2p_refresh_tokens_expires_at" ON "p2p_refresh_tokens"("expires_at");
CREATE INDEX "idx_p2p_refresh_tokens_revoked_at" ON "p2p_refresh_tokens"("revoked_at");
CREATE UNIQUE INDEX "registration_jobs_correlation_id_key" ON "registration_jobs"("correlation_id");
CREATE UNIQUE INDEX "registration_jobs_idempotency_key_key" ON "registration_jobs"("idempotency_key");
CREATE UNIQUE INDEX "registration_jobs_user_id_key" ON "registration_jobs"("user_id");
CREATE INDEX "idx_registration_jobs_status" ON "registration_jobs"("status");
CREATE UNIQUE INDEX "ekyc_profiles_public_id_key" ON "ekyc_profiles"("public_id");
CREATE UNIQUE INDEX "ekyc_profiles_user_id_key" ON "ekyc_profiles"("user_id");
CREATE UNIQUE INDEX "ekyc_profiles_provider_session_id_key" ON "ekyc_profiles"("provider_session_id");
CREATE INDEX "idx_ekyc_profiles_status" ON "ekyc_profiles"("status");
CREATE INDEX "idx_ekyc_profiles_created_at" ON "ekyc_profiles"("created_at");
CREATE UNIQUE INDEX "ekyc_sessions_provider_session_id_key" ON "ekyc_sessions"("provider_session_id");
CREATE INDEX "idx_ekyc_sessions_status" ON "ekyc_sessions"("status");
CREATE INDEX "idx_ekyc_sessions_expires_at" ON "ekyc_sessions"("expires_at");
CREATE UNIQUE INDEX "ekyc_documents_session_id_side_key" ON "ekyc_documents"("session_id", "side");
CREATE UNIQUE INDEX "ekyc_webhook_events_provider_event_id_key" ON "ekyc_webhook_events"("provider_event_id");
CREATE INDEX "idx_audit_logs_actor_user_id" ON "audit_logs"("actor_user_id");
CREATE INDEX "idx_audit_logs_created_at" ON "audit_logs"("created_at");

ALTER TABLE "p2p_user_roles" ADD CONSTRAINT "p2p_user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "registration_jobs" ADD CONSTRAINT "registration_jobs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "p2p_development_credentials" ADD CONSTRAINT "p2p_development_credentials_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "p2p_refresh_tokens" ADD CONSTRAINT "p2p_refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ekyc_profiles" ADD CONSTRAINT "ekyc_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ekyc_sessions" ADD CONSTRAINT "ekyc_sessions_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "ekyc_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ekyc_documents" ADD CONSTRAINT "ekyc_documents_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "ekyc_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ekyc_webhook_events" ADD CONSTRAINT "ekyc_webhook_events_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "ekyc_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
