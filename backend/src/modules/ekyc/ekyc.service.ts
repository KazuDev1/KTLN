import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EkycDocumentSide, EkycProfile, EkycStatus } from '@prisma/client';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '@infra/database/prisma.service';
import { EKYC_PROVIDER } from '@integrations/integration.types';
import type { EkycProviderClient } from '@integrations/integration.types';
import { ConsentDto, DocumentReferenceDto, ProfileCorrectionDto, ProviderWebhookDto } from './dto/ekyc.dto';

const ACTIVE_SESSION_STATUSES: EkycStatus[] = ['IN_PROGRESS', 'PENDING', 'MANUAL_REVIEW'];

@Injectable()
export class EkycService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    @Inject(EKYC_PROVIDER) private readonly provider: EkycProviderClient,
  ) {}

  async createSession(userId: string) {
    const user = await this.assertEligibleUser(userId);
    const existing = await this.prisma.ekycSession.findFirst({
      include: { profile: true },
      orderBy: { createdAt: 'desc' },
      where: { profile: { userId }, status: { in: ACTIVE_SESSION_STATUSES }, expiresAt: { gt: new Date() } },
    });
    if (existing) return this.sessionResponse(existing.id, existing.status, existing.expiresAt);

    const providerSession = await this.provider.createVerificationSession(user.id);
    const profile = await this.prisma.ekycProfile.upsert({
      create: {
        provider: this.config.get<string>('integrations.ekycProvider', 'mock'),
        providerReferenceId: providerSession.providerReferenceId,
        providerSessionId: providerSession.providerSessionId,
        status: 'IN_PROGRESS',
        userId,
      },
      update: {
        providerReferenceId: providerSession.providerReferenceId,
        providerSessionId: providerSession.providerSessionId,
        rejectionCode: null,
        rejectionReason: null,
        status: 'IN_PROGRESS',
      },
      where: { userId },
    });
    const session = await this.prisma.ekycSession.create({
      data: {
        expiresAt: providerSession.expiresAt,
        profileId: profile.id,
        providerSessionId: providerSession.providerSessionId,
      },
    });
    await this.prisma.p2pUser.update({ data: { ekycStatus: 'IN_PROGRESS' }, where: { id: userId } });
    await this.audit(userId, 'EKYC_SESSION_CREATED', profile.id, 'SUCCESS');
    return this.sessionResponse(session.id, session.status, session.expiresAt);
  }

  async uploadDocument(userId: string, side: EkycDocumentSide, input: DocumentReferenceDto) {
    const session = await this.activeSession(userId);
    await this.prisma.ekycDocument.upsert({
      create: { sessionId: session.id, side, storageReference: input.documentReference },
      update: { storageReference: input.documentReference },
      where: { sessionId_side: { sessionId: session.id, side } },
    });
    await this.audit(userId, `EKYC_DOCUMENT_${side}_UPLOADED`, session.profileId, 'SUCCESS');
    return { nextStep: side === 'FRONT' ? 'DOCUMENT_BACK' : side === 'BACK' ? 'OCR' : 'LIVENESS', uploaded: true };
  }

  async extractOcr(userId: string) {
    const session = await this.activeSession(userId);
    const documents = await this.prisma.ekycDocument.findMany({ where: { sessionId: session.id } });
    const front = documents.find((document) => document.side === 'FRONT');
    const back = documents.find((document) => document.side === 'BACK');
    if (!front || !back) {
      throw new BadRequestException({ error: 'EKYC_DOCUMENT_INVALID', message: 'Cần tải đủ mặt trước và mặt sau CCCD' });
    }
    const result = await this.provider.extractDocumentData({
      backDocumentReference: back.storageReference,
      frontDocumentReference: front.storageReference,
      providerSessionId: session.providerSessionId,
    });
    const profile = await this.prisma.ekycProfile.update({
      data: {
        citizenIdHash: this.hashCitizenId(result.citizenId),
        citizenIdMasked: this.maskCitizenId(result.citizenId),
        dateOfBirth: result.dateOfBirth,
        fullName: result.fullName,
        gender: result.gender,
        issueDate: result.issueDate,
        issuePlace: result.issuePlace,
        nationality: result.nationality,
        permanentAddress: result.permanentAddress,
        reviewedAt: new Date(),
      },
      where: { id: session.profileId },
    });
    await this.audit(userId, 'EKYC_OCR_COMPLETED', profile.id, 'SUCCESS');
    return this.safeProfile(profile);
  }

  async updateProfile(userId: string, input: ProfileCorrectionDto) {
    const profile = await this.profileForUser(userId);
    if (!profile.fullName || !profile.citizenIdHash) {
      throw new BadRequestException({ error: 'EKYC_SUBMISSION_INVALID', message: 'Hoàn tất OCR trước khi điều chỉnh thông tin' });
    }
    const updated = await this.prisma.ekycProfile.update({
      data: {
        currentAddress: input.currentAddress,
        dateOfBirth: input.dateOfBirth,
        fullName: input.fullName,
        permanentAddress: input.permanentAddress,
        reviewedAt: new Date(),
      },
      where: { id: profile.id },
    });
    await this.audit(userId, 'EKYC_PROFILE_CORRECTED', profile.id, 'SUCCESS');
    return this.safeProfile(updated);
  }

  async liveness(userId: string, input: DocumentReferenceDto) {
    const session = await this.activeSession(userId);
    await this.uploadDocument(userId, 'SELFIE', input);
    const result = await this.provider.submitLiveness({ providerSessionId: session.providerSessionId, selfieReference: input.documentReference });
    if (!result.passed) {
      throw new BadRequestException({ error: 'EKYC_SUBMISSION_INVALID', message: 'Xác thực khuôn mặt không thành công' });
    }
    const profile = await this.prisma.ekycProfile.update({
      data: { faceMatchScore: result.faceMatchScore, livenessResult: true },
      where: { id: session.profileId },
    });
    await this.audit(userId, 'EKYC_LIVENESS_COMPLETED', profile.id, 'SUCCESS');
    return { passed: true };
  }

  async consent(userId: string, input: ConsentDto) {
    if (!input.accepted) {
      throw new BadRequestException({ error: 'VALIDATION_ERROR', message: 'Bạn cần đồng ý xử lý dữ liệu eKYC' });
    }
    const profile = await this.profileForUser(userId);
    await this.prisma.ekycProfile.update({ data: { consentAcceptedAt: new Date() }, where: { id: profile.id } });
    return { accepted: true };
  }

  async submit(userId: string) {
    const session = await this.activeSession(userId);
    const profile = await this.prisma.ekycProfile.findUniqueOrThrow({ where: { id: session.profileId } });
    const documents = await this.prisma.ekycDocument.count({ where: { sessionId: session.id } });
    if (!profile.citizenIdHash || !profile.livenessResult || !profile.consentAcceptedAt || documents < 3) {
      throw new BadRequestException({ error: 'EKYC_SUBMISSION_INVALID', message: 'Hoàn tất OCR, liveness và đồng ý xử lý dữ liệu trước khi gửi' });
    }
    const outcome = await this.provider.submitVerification(session.providerSessionId);
    const status: EkycStatus = outcome === 'MANUAL_REVIEW' ? 'MANUAL_REVIEW' : 'PENDING';
    await this.prisma.$transaction([
      this.prisma.ekycProfile.update({ data: { status, submittedAt: new Date() }, where: { id: profile.id } }),
      this.prisma.ekycSession.update({ data: { status, submittedAt: new Date() }, where: { id: session.id } }),
      this.prisma.p2pUser.update({ data: { ekycStatus: status }, where: { id: userId } }),
    ]);
    await this.audit(userId, 'EKYC_SUBMITTED', profile.id, 'SUCCESS');
    return { nextStep: 'WAIT_FOR_REVIEW', status };
  }

  async getStatus(userId: string) {
    const profile = await this.profileForUser(userId);
    return { status: profile.status, updatedAt: profile.updatedAt };
  }

  async getProfile(userId: string) {
    return this.safeProfile(await this.profileForUser(userId));
  }

  async retry(userId: string) {
    const profile = await this.profileForUser(userId);
    if (!['REJECTED', 'EXPIRED'].includes(profile.status)) {
      throw new BadRequestException({ error: 'EKYC_SUBMISSION_INVALID', message: 'Chỉ có thể thử lại khi eKYC bị từ chối hoặc hết hạn' });
    }
    await this.prisma.ekycProfile.update({ data: { retryCount: { increment: 1 }, status: 'NOT_STARTED' }, where: { id: profile.id } });
    return this.createSession(userId);
  }

  async simulateOutcome(userId: string, outcome: 'APPROVED' | 'REJECTED' | 'MANUAL_REVIEW') {
    this.assertDevelopment();
    const profile = await this.profileForUser(userId);
    const session = await this.prisma.ekycSession.findFirstOrThrow({ orderBy: { createdAt: 'desc' }, where: { profileId: profile.id } });
    const rejection = outcome === 'REJECTED' ? { rejectionCode: 'DOCUMENT_BLURRY', rejectionReason: 'Hình ảnh giấy tờ chưa đủ rõ, vui lòng thử lại' } : {};
    await this.prisma.$transaction([
      this.prisma.ekycProfile.update({ data: { ...rejection, approvedAt: outcome === 'APPROVED' ? new Date() : null, status: outcome }, where: { id: profile.id } }),
      this.prisma.ekycSession.update({ data: { status: outcome }, where: { id: session.id } }),
      this.prisma.p2pUser.update({ data: { ekycStatus: outcome }, where: { id: userId } }),
    ]);
    await this.audit(userId, `EKYC_${outcome}`, profile.id, 'SUCCESS');
    return { status: outcome };
  }

  async handleWebhook(provider: string, signature: string | undefined, input: ProviderWebhookDto) {
    this.assertWebhookSignature(signature, input);
    const duplicate = await this.prisma.ekycWebhookEvent.findUnique({ where: { providerEventId: input.eventId } });
    if (duplicate) return { accepted: true, duplicate: true };
    const session = await this.prisma.ekycSession.findUnique({ include: { profile: true }, where: { providerSessionId: input.providerSessionId } });
    if (!session || session.profile.provider !== provider) {
      throw new NotFoundException({ error: 'EKYC_SESSION_NOT_FOUND', message: 'Không tìm thấy phiên eKYC của nhà cung cấp' });
    }
    const status = input.outcome as EkycStatus;
    const rejection = status === 'REJECTED'
      ? { rejectionCode: input.rejectionCode ?? 'PROVIDER_REJECTED', rejectionReason: 'Hồ sơ eKYC chưa được chấp thuận' }
      : { rejectionCode: null, rejectionReason: null };
    await this.prisma.$transaction([
      this.prisma.ekycWebhookEvent.create({ data: { eventType: input.outcome, providerEventId: input.eventId, sessionId: session.id } }),
      this.prisma.ekycSession.update({ data: { status }, where: { id: session.id } }),
      this.prisma.ekycProfile.update({ data: { ...rejection, approvedAt: status === 'APPROVED' ? new Date() : null, status }, where: { id: session.profileId } }),
      this.prisma.p2pUser.update({ data: { ekycStatus: status }, where: { id: session.profile.userId } }),
    ]);
    await this.audit(session.profile.userId, `EKYC_WEBHOOK_${status}`, session.profileId, 'SUCCESS');
    return { accepted: true, duplicate: false };
  }

  private async assertEligibleUser(userId: string) {
    const user = await this.prisma.p2pUser.findUnique({ where: { id: userId } });
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw new ForbiddenException({ error: 'ACCOUNT_DISABLED', message: 'Tài khoản không thể thực hiện eKYC' });
    }
    return user;
  }

  private async activeSession(userId: string) {
    const session = await this.prisma.ekycSession.findFirst({
      orderBy: { createdAt: 'desc' },
      where: { profile: { userId }, status: 'IN_PROGRESS', expiresAt: { gt: new Date() } },
    });
    if (!session) throw new NotFoundException({ error: 'EKYC_SESSION_NOT_FOUND', message: 'Không tìm thấy phiên eKYC đang hoạt động' });
    return session;
  }

  private async profileForUser(userId: string): Promise<EkycProfile> {
    const profile = await this.prisma.ekycProfile.findUnique({ where: { userId } });
    if (!profile) throw new NotFoundException({ error: 'EKYC_SESSION_NOT_FOUND', message: 'Chưa có hồ sơ eKYC' });
    return profile;
  }

  private safeProfile(profile: EkycProfile) {
    return {
      citizenId: profile.citizenIdMasked,
      currentAddress: profile.currentAddress,
      dateOfBirth: profile.dateOfBirth,
      fullName: profile.fullName,
      gender: profile.gender,
      issueDate: profile.issueDate,
      issuePlace: profile.issuePlace,
      nationality: profile.nationality,
      permanentAddress: profile.permanentAddress,
      rejectionCode: profile.rejectionCode,
      rejectionReason: profile.rejectionReason,
      status: profile.status,
    };
  }

  private sessionResponse(sessionId: string, status: EkycStatus, expiresAt: Date) {
    return {
      expiresAt,
      nextStep: 'DOCUMENT_FRONT',
      providerSessionReference: sessionId,
      sessionId,
      status,
    };
  }

  private maskCitizenId(value: string): string {
    return `${'*'.repeat(Math.max(0, value.length - 4))}${value.slice(-4)}`;
  }

  private hashCitizenId(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private assertDevelopment(): void {
    if (this.config.get<string>('app.environment') === 'production' || this.config.get<string>('integrations.ekycProvider') !== 'mock') {
      throw new ForbiddenException({ error: 'ACCESS_DENIED', message: 'Điều khiển mock chỉ khả dụng trong môi trường phát triển' });
    }
  }

  private assertWebhookSignature(signature: string | undefined, payload: ProviderWebhookDto): void {
    const secret = process.env.EKYC_WEBHOOK_SECRET;
    if (!secret || !signature) {
      throw new ForbiddenException({ error: 'ACCESS_DENIED', message: 'Webhook signature is required' });
    }
    const expected = createHmac('sha256', secret).update(JSON.stringify(payload)).digest('hex');
    const supplied = Buffer.from(signature, 'hex');
    const expectedBuffer = Buffer.from(expected, 'hex');
    if (supplied.length !== expectedBuffer.length || !timingSafeEqual(supplied, expectedBuffer)) {
      throw new ForbiddenException({ error: 'ACCESS_DENIED', message: 'Webhook signature is invalid' });
    }
  }

  private async audit(actorUserId: string, action: string, targetId: string, result: string) {
    await this.prisma.auditLog.create({ data: { action, actorUserId, result, targetId, targetType: 'EKYC_PROFILE' } });
  }
}
