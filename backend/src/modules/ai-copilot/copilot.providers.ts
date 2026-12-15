import { CopilotConfirmationService } from './copilot-confirmation.service';
import { CopilotLoanQueriesService } from './copilot-loan-queries.service';
import { CopilotProposalsService } from './copilot-proposals.service';
import { CopilotToolContextService } from './copilot-tool-context.service';
import { CopilotVerificationQueriesService } from './copilot-verification-queries.service';
export const COPILOT_PROVIDERS = [
  CopilotLoanQueriesService,
  CopilotVerificationQueriesService,
  CopilotProposalsService,
  CopilotConfirmationService,
  CopilotToolContextService,
];
