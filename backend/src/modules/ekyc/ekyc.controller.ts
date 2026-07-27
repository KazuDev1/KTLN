import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Public } from '@common/decorators/public.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { EkycService } from './ekyc.service';
import {
  ConsentDto,
  DocumentReferenceDto,
  MockOutcomeDto,
  ProfileCorrectionDto,
  ProviderWebhookDto,
} from './dto/ekyc.dto';

@ApiBearerAuth()
@ApiTags('eKYC')
@Controller({ path: 'ekyc', version: '1' })
export class EkycController {
  constructor(private readonly ekycService: EkycService) {}

  @Post('sessions') createSession(@CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.createSession(user.id);
  }
  @Get('status') status(@CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.getStatus(user.id);
  }
  @Get('profile') profile(@CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.getProfile(user.id);
  }
  @Post('documents/front') front(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: DocumentReferenceDto,
  ) {
    return this.ekycService.uploadDocument(user.id, 'FRONT', input);
  }
  @Post('documents/back') back(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: DocumentReferenceDto,
  ) {
    return this.ekycService.uploadDocument(user.id, 'BACK', input);
  }
  @Post('ocr') ocr(@CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.extractOcr(user.id);
  }
  @Put('profile') updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: ProfileCorrectionDto,
  ) {
    return this.ekycService.updateProfile(user.id, input);
  }
  @Post('selfie') selfie(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: DocumentReferenceDto,
  ) {
    return this.ekycService.liveness(user.id, input);
  }
  @Post('liveness') liveness(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: DocumentReferenceDto,
  ) {
    return this.ekycService.liveness(user.id, input);
  }
  @Post('consent') consent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: ConsentDto,
  ) {
    return this.ekycService.consent(user.id, input);
  }
  @Post('submit') submit(@CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.submit(user.id);
  }
  @Post('retry') retry(@CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.retry(user.id);
  }
  @Post('refresh-status') refreshStatus(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ekycService.getStatus(user.id);
  }
  @Post('dev/outcome') devOutcome(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: MockOutcomeDto,
  ) {
    return this.ekycService.simulateOutcome(user.id, input.outcome);
  }
  @Public()
  @Post('webhooks/:provider')
  webhook(
    @Param('provider') provider: string,
    @Headers('x-ekyc-signature') signature: string | undefined,
    @Body() input: ProviderWebhookDto,
  ) {
    return this.ekycService.handleWebhook(provider, signature, input);
  }
}
