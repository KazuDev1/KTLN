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
import { SignLoanApplicationContractDto } from './dto/sign-loan-application-contract.dto';
import { CreateSmartCaSigningTransactionDto } from './dto/create-smart-ca-signing-transaction.dto';
import { SignFundedContractDto } from './dto/sign-funded-contract.dto';
import { CheckSmartCaCertificateDto } from './dto/check-smart-ca-certificate.dto';
import { SmartCaSigningTransactionResponseDto } from './dto/smart-ca-signing-transaction-response.dto';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';

@ApiBearerAuth()
@ApiTags('Contracts')
@Controller({ path: 'borrower/loans', version: '1' })
export class ContractController {
  constructor(private readonly service: ContractService) {}

  private assertLoanId(loanId: string) {
    if (!isEntityIdentifier(loanId, 'loan', 'LN'))
      throw new AppException(ErrorCode.INVALID_LOAN_ID);
  }

  @Get('contracts')
  @Roles(P2pRole.BORROWER)
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.service.listForUser(user.id);
  }

  @Get(':loanId/review')
  @Roles(P2pRole.BORROWER)
  review(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.getLoanApplicationReview(user.id, loanId);
  }

  @Post(':loanId/application-contract')
  @Roles(P2pRole.BORROWER)
  ensureApplicationContract(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.ensureLoanApplicationContract(user.id, loanId);
  }

  @Get(':loanId/application-contract')
  @Roles(P2pRole.BORROWER)
  getApplicationContract(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.getLoanApplicationContract(user.id, loanId);
  }

  @Get(':loanId/application-contract/content')
  @Roles(P2pRole.BORROWER)
  async applicationContractContent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Res() res: Response,
  ) {
    this.assertLoanId(loanId);
    const document = await this.service.streamLoanApplicationContract(
      user.id,
      loanId,
    );
    res.setHeader('Content-Type', document.contentType);
    res.setHeader('Content-Length', document.body.byteLength);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'inline');
    res.end(Buffer.from(document.body));
  }

  @Post(':loanId/application-contract/smart-ca/transactions')
  @Roles(P2pRole.BORROWER)
  @ApiCreatedResponse({ type: SmartCaSigningTransactionResponseDto })
  createSmartCaSigningTransaction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: CreateSmartCaSigningTransactionDto,
  ) {
    this.assertLoanId(loanId);
    return this.service.createSmartCaSigningTransaction(
      user.id,
      loanId,
      input.contractId,
      input.credentialId,
    );
  }

  // @Post(':loanId/application-contract/smart-ca/certificate')
  // @Roles(P2pRole.BORROWER)
  // checkSmartCaCertificate(
  //   @CurrentUser() user: AuthenticatedUser,
  //   @Param('loanId') loanId: string,
  //   @Body() input: CheckSmartCaCertificateDto,
  // ) {
  //   this.assertLoanId(loanId);
  //   return this.service.checkSmartCaCertificate(
  //     user.id,
  //     loanId,
  //     input.citizenId,
  //   );
  // }

  @Post(':loanId/application-contract/smart-ca/certificate')
  @Roles(P2pRole.BORROWER)
  checkSmartCaCertificate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: CheckSmartCaCertificateDto,
  ) {
    this.assertLoanId(loanId);
    return this.service.checkSmartCaCertificate(
      user.id,
      loanId,
      input.citizenId,
    );
  }

  @Get(':loanId/application-contract/smart-ca/transactions/:transactionId')
  @Roles(P2pRole.BORROWER)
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
    return this.service.getSmartCaSigningTransaction(
      user.id,
      loanId,
      transactionId,
    );
  }

  @Get(':loanId/application-contract/smart-ca/current-transaction')
  @Roles(P2pRole.BORROWER)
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
    return this.service.getCurrentSmartCaSigningTransaction(user.id, loanId);
  }

  @Post(
    ':loanId/application-contract/smart-ca/transactions/:transactionId/confirm',
  )
  @Roles(P2pRole.BORROWER)
  confirmSmartCaSigningTransaction(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Param('transactionId') transactionId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.confirmSmartCaSigningTransaction(
      user.id,
      loanId,
      transactionId,
    );
  }

  @Post(':loanId/application-contract/sign')
  @Roles(P2pRole.BORROWER)
  signApplicationContract(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: SignLoanApplicationContractDto,
  ) {
    this.assertLoanId(loanId);
    return this.service.signLoanApplicationContract(
      user.id,
      loanId,
      input.contractId,
      input.consentAccepted,
      input,
    );
  }

  @Post(':loanId/contract')
  @Roles(P2pRole.BORROWER)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.createForLoan(user.id, loanId);
  }

  @Get(':loanId/contract')
  @Roles(P2pRole.BORROWER)
  getByLoan(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.getByLoan(user.id, loanId);
  }

  @Get(':loanId/final-contract')
  @Roles(P2pRole.BORROWER)
  finalContract(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
  ) {
    this.assertLoanId(loanId);
    return this.service.getByLoan(user.id, loanId);
  }

  @Get(':loanId/final-contract/content')
  @Roles(P2pRole.BORROWER)
  async finalContractContent(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Res() res: Response,
  ) {
    this.assertLoanId(loanId);
    const document = await this.service.streamFinalContractForBorrower(user.id, loanId);
    res.setHeader('Content-Type', document.contentType);
    res.setHeader('Content-Length', document.body.byteLength);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', 'inline');
    res.end(Buffer.from(document.body));
  }

  @Post(':loanId/contract/sign')
  @Roles(P2pRole.BORROWER)
  sign(
    @CurrentUser() user: AuthenticatedUser,
    @Param('loanId') loanId: string,
    @Body() input: SignFundedContractDto,
  ) {
    this.assertLoanId(loanId);
    return this.service.signContract(user.id, loanId, input);
  }
}
