import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { isEntityIdentifier } from '@common/utils/id-generator';
import { ApprovedEkycGuard } from '@common/guards/approved-ekyc.guard';
import {
  ApiBearerAuth,
  ApiTags,
  ApiExtraModels,
  ApiOkResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { BorrowerObligationDto } from './dto/borrower-obligation.dto';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { RequireApprovedEkyc } from '@common/decorators/require-approved-ekyc.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { P2pRole } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { CreateLoanDto } from './dto/create-loan.dto';
import { LoanService } from './loan.service';
import { LoanRescheduleService } from './loan-reschedule.service';
import { ReschedulePreviewRequestDto } from './dto/reschedule-preview.dto';
import { SubmitRescheduleRequestDto } from './dto/submit-reschedule-request.dto';
import { AuthService } from '@modules/auth/auth.service';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { LoanEligibilityResponse } from './dto/loan-eligibility.dto';
import { LoanProductResponse } from './dto/loan-product.dto';
import {
  RepaymentPreviewRequestDto,
  RepaymentPreviewResponse,
} from './dto/repayment-preview.dto';

import { SubmitLoanDto } from './dto/submit-loan.dto';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  BorrowerLoanListQueryDto,
  BorrowerLoanListResponse,
} from './dto/borrower-loan-list-query.dto';

@ApiBearerAuth()
@ApiTags('Loans')
@Controller({ path: 'borrower/loans', version: '1' })
export class LoanController {
  constructor(
    private readonly service: LoanService,
    private readonly rescheduleService: LoanRescheduleService,
    private readonly authService: AuthService,
  ) {}

  private assertPublicLoanId(id: string) {
    if (!isEntityIdentifier(id, 'loan', 'LN')) {
      throw new AppException(ErrorCode.INVALID_LOAN_ID);
    }
  }

  @Get()
  @Roles(P2pRole.BORROWER)
  mine(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: BorrowerLoanListQueryDto,
  ): Promise<BorrowerLoanListResponse> {
    return this.service.listMine(user.id, query);
  }

  @Get('eligibility')
  @Roles(P2pRole.BORROWER)
  checkEligibility(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LoanEligibilityResponse> {
    return this.service.checkEligibility(user.id);
  }

  @Get('products')
  @Roles(P2pRole.BORROWER)
  listProducts(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LoanProductResponse[]> {
    return this.service.listProducts(user.id);
  }

  @Get('application/recover')
  @Roles(P2pRole.BORROWER)
  recoverApplication(
    @CurrentUser() user: AuthenticatedUser,
    @Query('previewFingerprint') previewFingerprint?: string,
  ) {
    if (!previewFingerprint?.trim()) return null;
    return this.service.recoverApplication(user.id, previewFingerprint.trim());
  }

  @Get(':id')
  @Roles(P2pRole.BORROWER)
  detail(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    this.assertPublicLoanId(id);
    return this.service.getBorrowerLoanDetail(user.id, id);
  }

  /** Legacy draft-bound preview retained for older clients; Mobile uses the stateless POST below. */
  @Get(':draftId/repayment-preview')
  @Roles(P2pRole.BORROWER)
  previewRepayment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('draftId') draftId: string,
  ): Promise<RepaymentPreviewResponse> {
    this.assertPublicLoanId(draftId);
    return this.service.previewRepayment(user.id, draftId);
  }

  @Post('repayment-preview')
  @Roles(P2pRole.BORROWER)
  previewRepaymentFromInput(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: RepaymentPreviewRequestDto,
  ): Promise<RepaymentPreviewResponse> {
    return this.service.previewRepaymentFromInput(user.id, input);
  }

  @Post(':id/confirm-application')
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  @Roles(P2pRole.BORROWER)
  confirmApplication(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body('consentAccepted') consent: unknown,
  ) {
    if (consent !== true)
      throw new AppException(ErrorCode.LOAN_SIGNATURE_REQUIRED);
    return this.service.confirmApplication(user.id, id);
  }

  @Post('draft')
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  @Roles(P2pRole.BORROWER)
  createDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateLoanDto,
  ) {
    if (!input.previewFingerprint) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_REQUIRED);
    }
    return this.service.createDraft(user.id, input);
  }

  /** Creates the application only on final submission; no normal DRAFT is persisted. */
  @Post()
  @RequireApprovedEkyc()
  @UseGuards(ApprovedEkycGuard)
  @Roles(P2pRole.BORROWER)
  submitApplication(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateLoanDto,
  ) {
    if (!input.previewFingerprint) {
      throw new AppException(ErrorCode.LOAN_PREVIEW_REQUIRED);
    }
    return this.service.submitApplication(user.id, input);
  }

  @Get(':id/repayment-schedule')
  @ApiExtraModels(BorrowerObligationDto)
  @ApiOkResponse({
    description:
      'Official schedule with additive outstanding obligation components. Legacy penalty fields remain unchanged; overdueBreakdown components are cumulative accruals, not remaining balances.',
    schema: {
      type: 'object',
      additionalProperties: true,
      properties: {
        obligation: { $ref: getSchemaPath(BorrowerObligationDto) },
      },
    },
  })
  @Roles(P2pRole.BORROWER)
  schedule(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.service.getOfficialRepaymentSchedule(id, user.id);
  }

  @Get(':id/reschedule/eligibility')
  @Roles(P2pRole.BORROWER)
  rescheduleEligibility(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    this.assertPublicLoanId(id);
    return this.rescheduleService.eligibility(id, user.id);
  }

  @Post(':id/reschedule/preview')
  @Roles(P2pRole.BORROWER)
  reschedulePreview(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() input: ReschedulePreviewRequestDto,
  ) {
    this.assertPublicLoanId(id);
    return this.rescheduleService.preview(id, user.id, input);
  }

  @Post(':id/reschedule-requests')
  @SecurityRateLimit({
    identifiers: ['user', 'param.id'],
    key: 'reschedule-submit',
    limit: 3,
    ttlSeconds: 900,
  })
  @Roles(P2pRole.BORROWER)
  async submitRescheduleRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() input: SubmitRescheduleRequestDto,
  ) {
    this.assertPublicLoanId(id);
    const verification = await this.authService.verifySmartOtp(user.id, {
      otp: input.smartOtp,
    });
    return this.rescheduleService.submit(id, user.id, input, new Date(), {
      verificationReference: verification.verificationReference,
    });
  }

  @Get(':id/reschedule-requests/current')
  @Roles(P2pRole.BORROWER)
  borrowerRescheduleRequest(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Query('requestId') requestId?: string,
  ) {
    this.assertPublicLoanId(id);
    return this.rescheduleService.getBorrowerRequest(id, user.id, requestId);
  }

  @Post(':id/submit')
  @Roles(P2pRole.BORROWER)
  submitDraft(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() input: SubmitLoanDto,
  ) {
    this.assertPublicLoanId(id);
    return this.service.submitLoan(user.id, id, input);
  }
}
