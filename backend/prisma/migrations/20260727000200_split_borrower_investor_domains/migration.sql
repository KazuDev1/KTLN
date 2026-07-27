CREATE TYPE "EmploymentStatus" AS ENUM ('EMPLOYED', 'SELF_EMPLOYED', 'UNEMPLOYED', 'RETIRED', 'STUDENT', 'OTHER');
CREATE TYPE "RiskTolerance" AS ENUM ('CONSERVATIVE', 'MODERATE', 'AGGRESSIVE');
CREATE TYPE "InvestmentTier" AS ENUM ('BASIC', 'STANDARD', 'PREMIUM');
CREATE TYPE "LoanStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'CREDIT_ASSESSMENT', 'APPROVED', 'FUNDING', 'FUNDED', 'ACTIVE', 'REPAID', 'SETTLED', 'REJECTED', 'CANCELLED');
CREATE TYPE "InvestmentStatus" AS ENUM ('PENDING', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'FAILED');
CREATE TYPE "ContractType" AS ENUM ('LOAN', 'INVESTMENT');
CREATE TYPE "ContractStatus" AS ENUM ('PENDING', 'ACTIVE', 'COMPLETED', 'CANCELLED');
CREATE TYPE "PaymentType" AS ENUM ('REPAYMENT', 'INVESTMENT_FUNDING', 'INVESTOR_RETURN', 'PENALTY', 'SETTLEMENT');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REVERSED');

ALTER TABLE "p2p_users"
ADD COLUMN "primary_role" "P2pRoleCode" NOT NULL DEFAULT 'BORROWER';

UPDATE "p2p_users" AS users
SET "primary_role" = 'INVESTOR'
WHERE NOT EXISTS (
  SELECT 1 FROM "p2p_user_roles" roles
  WHERE roles."user_id" = users."id" AND roles."role" = 'BORROWER'
)
AND EXISTS (
  SELECT 1 FROM "p2p_user_roles" roles
  WHERE roles."user_id" = users."id" AND roles."role" = 'LENDER'
);

INSERT INTO "p2p_user_roles" ("user_id", "role", "created_at")
SELECT "user_id", 'INVESTOR'::"P2pRoleCode", "created_at"
FROM "p2p_user_roles"
WHERE "role" = 'LENDER'
ON CONFLICT ("user_id", "role") DO NOTHING;

CREATE TABLE "borrower_profiles" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "identity_card_number" TEXT,
  "employment_status" "EmploymentStatus",
  "employer_name" TEXT,
  "monthly_income" DECIMAL(18,2),
  "credit_score" INTEGER,
  "credit_score_updated_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "borrower_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "investor_profiles" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "bank_account" TEXT,
  "bank_name" TEXT,
  "bank_verified_at" TIMESTAMP(3),
  "risk_tolerance" "RiskTolerance",
  "investment_tier" "InvestmentTier" NOT NULL DEFAULT 'BASIC',
  "risk_assessment_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "investor_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "loans" (
  "id" UUID NOT NULL,
  "borrower_id" UUID NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "funded_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
  "outstanding_principal" DECIMAL(18,2) NOT NULL,
  "annual_interest_rate" DECIMAL(7,4) NOT NULL,
  "term_months" INTEGER NOT NULL,
  "purpose" TEXT NOT NULL,
  "status" "LoanStatus" NOT NULL DEFAULT 'DRAFT',
  "fineract_loan_id" TEXT,
  "blockchain_tx_id" TEXT,
  "submitted_at" TIMESTAMP(3),
  "approved_at" TIMESTAMP(3),
  "settled_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "loans_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "investments" (
  "id" UUID NOT NULL,
  "investor_id" UUID NOT NULL,
  "loan_id" UUID NOT NULL,
  "amount" DECIMAL(18,2) NOT NULL,
  "status" "InvestmentStatus" NOT NULL DEFAULT 'PENDING',
  "blockchain_tx_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "investments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "contracts" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "loan_id" UUID,
  "investment_id" UUID,
  "type" "ContractType" NOT NULL,
  "status" "ContractStatus" NOT NULL DEFAULT 'PENDING',
  "document_hash" TEXT NOT NULL,
  "blockchain_tx_id" TEXT,
  "signed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "contracts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "payments" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "loan_id" UUID,
  "investment_id" UUID,
  "type" "PaymentType" NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "amount" DECIMAL(18,2) NOT NULL,
  "principal_amount" DECIMAL(18,2),
  "interest_amount" DECIMAL(18,2),
  "penalty_amount" DECIMAL(18,2),
  "external_reference" TEXT,
  "blockchain_tx_id" TEXT,
  "due_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "notifications" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "data" JSONB,
  "read_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "borrower_profiles_user_id_key" ON "borrower_profiles"("user_id");
CREATE UNIQUE INDEX "investor_profiles_user_id_key" ON "investor_profiles"("user_id");
CREATE UNIQUE INDEX "loans_fineract_loan_id_key" ON "loans"("fineract_loan_id");
CREATE UNIQUE INDEX "payments_external_reference_key" ON "payments"("external_reference");
CREATE INDEX "idx_loans_borrower_status" ON "loans"("borrower_id", "status");
CREATE INDEX "idx_loans_marketplace" ON "loans"("status", "created_at");
CREATE INDEX "idx_investments_investor_status" ON "investments"("investor_id", "status");
CREATE INDEX "idx_investments_loan_id" ON "investments"("loan_id");
CREATE INDEX "idx_contracts_user_type" ON "contracts"("user_id", "type");
CREATE INDEX "idx_payments_user_status" ON "payments"("user_id", "status");
CREATE INDEX "idx_payments_loan_due_at" ON "payments"("loan_id", "due_at");
CREATE INDEX "idx_notifications_user_read" ON "notifications"("user_id", "read_at", "created_at");

ALTER TABLE "borrower_profiles" ADD CONSTRAINT "borrower_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "investor_profiles" ADD CONSTRAINT "investor_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loans" ADD CONSTRAINT "loans_borrower_id_fkey" FOREIGN KEY ("borrower_id") REFERENCES "p2p_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "investments" ADD CONSTRAINT "investments_investor_id_fkey" FOREIGN KEY ("investor_id") REFERENCES "p2p_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "investments" ADD CONSTRAINT "investments_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "loans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "loans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_investment_id_fkey" FOREIGN KEY ("investment_id") REFERENCES "investments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "loans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_investment_id_fkey" FOREIGN KEY ("investment_id") REFERENCES "investments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "p2p_users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "borrower_profiles" ("id", "user_id", "updated_at")
SELECT gen_random_uuid(), users."id", CURRENT_TIMESTAMP
FROM "p2p_users" users
WHERE EXISTS (
  SELECT 1 FROM "p2p_user_roles" roles
  WHERE roles."user_id" = users."id" AND roles."role" = 'BORROWER'
)
ON CONFLICT ("user_id") DO NOTHING;

INSERT INTO "investor_profiles" ("id", "user_id", "updated_at")
SELECT gen_random_uuid(), users."id", CURRENT_TIMESTAMP
FROM "p2p_users" users
WHERE EXISTS (
  SELECT 1 FROM "p2p_user_roles" roles
  WHERE roles."user_id" = users."id" AND roles."role" IN ('LENDER', 'INVESTOR')
)
ON CONFLICT ("user_id") DO NOTHING;
