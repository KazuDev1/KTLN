import {
  Body,
  Controller,
  UploadedFile,
  UploadedFiles,
  Get,
  Headers,
  Param,
  ParseEnumPipe,
  Post,
  Put,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { AnyFilesInterceptor, FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { Public } from '@common/decorators/public.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { createLogger } from '@common/logger';
import { EkycService } from './ekyc.service';
import {
  ConsentDto,
  DocumentBase64Dto,
  ProfileCorrectionDto,
  ProviderWebhookDto,
  SelfieBase64Dto,
} from './dto/ekyc.dto';

enum EkycDocumentUploadSide {
  FRONT = 'front',
  BACK = 'back',
}

@ApiBearerAuth()
@ApiTags('eKYC')
@Controller({ path: 'ekyc', version: '1' })
export class EkycController {
  private readonly logger = createLogger(EkycController);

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
  @Get('documents/front/content') async frontContent(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { body, contentType } = await this.ekycService.streamDocument(
      user.id,
      'FRONT',
    );
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', body.byteLength);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Disposition', 'inline');
    res.end(Buffer.from(body));
  }
  @Get('documents/back/content') async backContent(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { body, contentType } = await this.ekycService.streamDocument(
      user.id,
      'BACK',
    );
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', body.byteLength);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Disposition', 'inline');
    res.end(Buffer.from(body));
  }
  @Get('documents/selfie/content') async selfieContent(
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const { body, contentType } = await this.ekycService.streamDocument(
      user.id,
      'SELFIE',
    );
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Length', body.byteLength);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Disposition', 'inline');
    res.end(Buffer.from(body));
  }
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  @Post('documents/front')
  front(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    this.logger.log(
      `[POST /ekyc/documents/front] User ${user.id} uploading front CCCD image: ${file?.originalname ?? 'unknown'} (${file?.size ?? 0} bytes, ${file?.mimetype ?? 'unknown'})`,
    );
    return this.ekycService.uploadDocument(user.id, 'FRONT', file);
  }
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  @Post('documents/back')
  back(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.ekycService.uploadDocument(user.id, 'BACK', file);
  }
  @Post('documents/:side/base64') documentBase64(
    @CurrentUser() user: AuthenticatedUser,
    @Param('side', new ParseEnumPipe(EkycDocumentUploadSide))
    side: EkycDocumentUploadSide,
    @Body() input: DocumentBase64Dto,
  ) {
    const documentSide =
      side === EkycDocumentUploadSide.FRONT ? 'FRONT' : 'BACK';
    this.logger.log(
      `[POST /ekyc/documents/${side}/base64] userId=${user.id} received document image`,
    );
    return this.ekycService.uploadDocumentBase64(
      user.id,
      documentSide,
      input.image,
      input.mimeType,
    );
  }
  @Post('ocr/front') ocrFront(@CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.extractOcrFront(user.id);
  }
  @Post('ocr/back') ocrBack(@CurrentUser() user: AuthenticatedUser) {
    return this.ekycService.extractOcrBack(user.id);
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
  @UseInterceptors(
    AnyFilesInterceptor({ limits: { fileSize: 10 * 1024 * 1024 } }),
  )
  @Post('selfie')
  selfie(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    this.logger.log(
      `[POST /ekyc/selfie] userId=${user.id} received ${files?.length ?? 0} selfie image(s)`,
    );
    return this.ekycService.liveness(user.id, files);
  }
  @Post('selfie/base64') selfieBase64(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: SelfieBase64Dto,
  ) {
    this.logger.log(
      `[POST /ekyc/selfie/base64] userId=${user.id} received ${input.images.length} selfie image(s)`,
    );
    return this.ekycService.livenessBase64(user.id, input.images);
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
