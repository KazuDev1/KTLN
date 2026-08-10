import { Inject, Injectable } from '@nestjs/common';
import { FINERACT_CLIENT } from '@integrations/integration.types';
import type { FineractClientApi } from '@integrations/integration.types';

@Injectable()
export class FineractService {
  constructor(
    @Inject(FINERACT_CLIENT) private readonly client: FineractClientApi,
  ) {}

  findClient(userId: string) {
    return this.client.findClientByExternalId(userId);
  }

  listLoanProducts() {
    return this.client.listLoanProducts();
  }

  verifySavingsAccountOwnership(clientId: string, accountId: string) {
    return this.client.verifySavingsAccountOwnership(clientId, accountId);
  }

  calculateLoanSchedule(input: any) {
    return this.client.calculateLoanSchedule(input);
  }

  createLoan(input: any) {
    return this.client.createLoan(input);
  }

  async findLoanByExternalId(externalId: string) {
    return this.client.findLoanByExternalId(externalId);
  }

  async getLoan(loanId: string) {
    return this.client.getLoan(loanId);
  }

  async approveLoan(loanId: string, input: any) {
    return this.client.approveLoan(loanId, input);
  }

  async disburseLoan(loanId: string, input: any) {
    return this.client.disburseLoan(loanId, input);
  }

  async repayLoan(loanId: string, input: any) {
    return this.client.repayLoan(loanId, input);
  }
}
