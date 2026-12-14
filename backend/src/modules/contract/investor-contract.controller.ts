import { Body, Controller, Get, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { isEntityIdentifier } from '@common/utils/id-generator';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { ContractService } from './contract.service';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import { CreateSmartCaSigningTransactionDto } from './dto/create-smart-ca-signing-transaction.dto';
import { SmartCaSigningTransactionResponseDto } from './dto/smart-ca-signing-transaction-response.dto';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';

@ApiBearerAuth()
@ApiTags('Investor Contracts')
@Roles(P2pRole.INVESTOR, P2pRole.LENDER)
@Controller({ path: 'investor/loans', version: '1' })
export class InvestorContractController {
  constructor(private readonly service: ContractService) {}

  private assertLoanId(loanId: string) {
    if (!isEntityIdentifier(loanId, 'loan', 'LN')) {
      throw new AppException(ErrorCode.INVALID_LOAN_ID);
    }
  }

  @Post(':loanId/application-contract/smart-ca/transactions')
  @ApiCreatedResponse({ type: SmartCaSigningTransactionResponseDto })
  createSmartCaSigningTransaction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: CreateSmartCaSigningTransactionDto,
  ) {
    this.assertLoanId(loanId);
    return this.service.createInvestorSmartCaSigningTransaction(
      user.id,
      loanId,
      input.contractId,
      input.credentialId,
    );
  }

  @Get(':loanId/application-contract/smart-ca/transactions/:transactionId')
  @SecurityRateLimit({
    identifiers: ['user'],
    key: 'smartca-transaction-poll',
    limit: 30,
    ttlSeconds: 60,
  })
  getSmartCaSigningTransaction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Param('transactionId') transactionId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.getInvestorSmartCaSigningTransaction(
      user.id,
      loanId,
      transactionId,
    );
  }

  @Get(':loanId/application-contract/smart-ca/current-transaction')
  @SecurityRateLimit({
    identifiers: ['user'],
    key: 'smartca-current-transaction',
    limit: 30,
    ttlSeconds: 60,
  })
  getCurrentSmartCaSigningTransaction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.getCurrentInvestorSmartCaSigningTransaction(
      user.id,
      loanId,
    );
  }

  @Post(
    ':loanId/application-contract/smart-ca/transactions/:transactionId/confirm',
  )
  confirmSmartCaSigningTransaction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Param('transactionId') transactionId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.confirmInvestorSmartCaSigningTransaction(
      user.id,
      loanId,
      transactionId,
    );
  }

  @Get(':loanId/review')
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.getInvestorLoanApplicationReview(user.id, loanId);
  }

  @Get(':loanId/application-contract')
  getApplicationContract(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.getInvestorLoanApplicationContract(user.id, loanId);
  }

  @Get(':loanId/application-contract/content')
  async applicationContractContent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Res() res: Response,
  ) {
    this.assertLoanId(loanId);
    const document = await this.service.streamInvestorLoanApplicationContract(
      user.id,
      loanId,
    );
    res.setHeader('Content-Type', document.contentType);
    res.setHeader('Content-Length', document.body.byteLength);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'inline');
    res.end(Buffer.from(document.body));
  }

  @Get(':loanId/final-contract')
  finalContract(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.getFinalContractForInvestor(user.id, loanId);
  }

  @Get(':loanId/final-contract/content')
  async finalContractContent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Res() res: Response,
  ) {
    this.assertLoanId(loanId);
    const document = await this.service.streamFinalContractForInvestor(
      user.id,
      loanId,
    );
    res.setHeader('Content-Type', document.contentType);
    res.setHeader('Content-Length', document.body.byteLength);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'inline');
    res.end(Buffer.from(document.body));
  }
}
