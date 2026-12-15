import { ContractAgreementService } from './contract-agreement.service';
import { ContractApplicationService } from './contract-application.service';
import { ContractDocumentData } from './contract-document-data';
import { ContractFilesService } from './contract-files.service';
import { ContractInvestorService } from './contract-investor.service';
import { ContractQueriesService } from './contract-queries.service';
import { ContractSignatureService } from './contract-signature.service';
import { ContractSmartCaBorrowerService } from './contract-smart-ca-borrower.service';
import { ContractSmartCaEvidenceService } from './contract-smart-ca-evidence.service';
import { ContractSmartCaInvestorService } from './contract-smart-ca-investor.service';
import { ContractSmartCaPollService } from './contract-smart-ca-poll.service';

export const CONTRACT_PROVIDERS = [
  ContractFilesService,
  ContractApplicationService,
  ContractSmartCaBorrowerService,
  ContractInvestorService,
  ContractSmartCaInvestorService,
  ContractSignatureService,
  ContractAgreementService,
  ContractDocumentData,
  ContractSmartCaEvidenceService,
  ContractSmartCaPollService,
  ContractQueriesService,
];
