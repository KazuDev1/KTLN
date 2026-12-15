import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { ContractService } from '@modules/contract/contract.service';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { EkycService } from '@modules/ekyc/ekyc.service';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { LoanService } from '@modules/loan/loan.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import type { Connection, Model } from 'mongoose';
import { CopilotInsightsService } from './ai-copilot-insights.service';
import { CopilotKnowledgeService } from './ai-copilot-knowledge.service';
import { AiCopilotToolsService } from './ai-copilot-tools.service';
import { CopilotConfirmationService } from './copilot-confirmation.service';
import { CopilotLoanQueriesService } from './copilot-loan-queries.service';
import { CopilotProposalsService } from './copilot-proposals.service';
import { CopilotToolContextService } from './copilot-tool-context.service';
import { CopilotVerificationQueriesService } from './copilot-verification-queries.service';
export function createCopilotTools(
  loans: Model<Loan>,
  ekycProfiles: Model<EkycProfile>,
  contracts: Model<Contract>,
  users: Model<User>,
  auditLogs: Model<AuditLog>,
  connection: Connection,
  loanService?: LoanService,
  ekycService?: EkycService,
  contractService?: ContractService,
  insights?: CopilotInsightsService,
  knowledge?: CopilotKnowledgeService,
) {
  const context = new CopilotToolContextService(connection);
  const copilotVerificationQueries = new CopilotVerificationQueriesService(
    context,
    contractService,
    contracts,
    ekycProfiles,
  );
  const copilotLoanQueries = new CopilotLoanQueriesService(
    context,
    users,
    loans,
    contracts,
    insights,
    loanService,
  );
  const copilotProposals = new CopilotProposalsService(
    context,
    copilotVerificationQueries,
    ekycProfiles,
    loans,
    users,
    loanService,
  );
  const copilotConfirmation = new CopilotConfirmationService(
    context,
    ekycService,
    ekycProfiles,
    copilotVerificationQueries,
    loanService,
    auditLogs,
  );
  const tools = new AiCopilotToolsService(
    context,
    copilotLoanQueries,
    copilotVerificationQueries,
    copilotProposals,
    copilotConfirmation,
    auditLogs,
    insights,
    knowledge,
  );
  return tools;
}
