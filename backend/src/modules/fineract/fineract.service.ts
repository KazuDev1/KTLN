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
}
