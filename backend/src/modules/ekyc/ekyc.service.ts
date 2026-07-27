import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { Model } from 'mongoose';
import { toDecimal128 } from '@common/utils/decimal.util';
import {
  AuditLog,
  EkycDocument,
  EkycProfile,
  EkycSession,
  EkycWebhookEvent,
  P2pUser,
} from '@infra/database/schemas/database.schemas';
import {
  EkycDocumentSide,
  EkycStatus,
} from '@infra/database/schemas/database.enums';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { EKYC_PROVIDER } from '@integrations/integration.types';
import type { EkycProviderClient } from '@integrations/integration.types';
import {
  ConsentDto,
  DocumentReferenceDto,
  ProfileCorrectionDto,
  ProviderWebhookDto,
} from './dto/ekyc.dto';

const ACTIVE_SESSION_STATUSES: EkycStatus[] = [
  'IN_PROGRESS',
  'PENDING',
  'MANUAL_REVIEW',
];

@Injectable()
export class EkycService {
  constructor(
    private readonly config: ConfigService,
    private readonly transactions: TransactionManagerService,
    @InjectModel(P2pUser.name) private readonly users: Model<P2pUser>,
    @InjectModel(EkycProfile.name)
    private readonly profiles: Model<EkycProfile>,
    @InjectModel(EkycSession.name)
    private readonly sessions: Model<EkycSession>,
    @InjectModel(EkycDocument.name)
    private readonly documents: Model<EkycDocument>,
    @InjectModel(EkycWebhookEvent.name)
    private readonly webhookEvents: Model<EkycWebhookEvent>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    @Inject(EKYC_PROVIDER) private readonly provider: EkycProviderClient,
  ) {}

  async createSession(userId: string) {
    const user = await this.assertEligibleUser(userId);
    const profile = await this.profiles.findOne({ userId }).exec();
    if (profile) {
      const existing = await this.sessions
        .findOne({
          expiresAt: { $gt: new Date() },
          profileId: profile.id,
          status: { $in: ACTIVE_SESSION_STATUSES },
        })
        .sort({ createdAt: -1 })
        .exec();
      if (existing) {
        return this.sessionResponse(
          existing.id,
          existing.status,
          existing.expiresAt,
        );
      }
    }

    const providerSession = await this.provider.createVerificationSession(
      user.id,
    );
    const updatedProfile = await this.profiles
      .findOneAndUpdate(
        { userId },
        {
          $set: {
            provider: this.config.get<string>(
              'integrations.ekycProvider',
              'mock',
            ),
            providerReferenceId: providerSession.providerReferenceId,
            providerSessionId: providerSession.providerSessionId,
            rejectionCode: null,
            rejectionReason: null,
            status: 'IN_PROGRESS',
          },
          $setOnInsert: { userId },
        },
        { returnDocument: 'after', runValidators: true, upsert: true },
      )
      .orFail()
      .exec();
    const session = await this.sessions.create({
      expiresAt: providerSession.expiresAt,
      profileId: updatedProfile.id,
      providerSessionId: providerSession.providerSessionId,
    });
    await this.users.updateOne(
      { id: userId },
      { $set: { ekycStatus: 'IN_PROGRESS' } },
    );
    await this.audit(
      userId,
      'EKYC_SESSION_CREATED',
      updatedProfile.id,
      'SUCCESS',
    );
    return this.sessionResponse(session.id, session.status, session.expiresAt);
  }

  async uploadDocument(
    userId: string,
    side: EkycDocumentSide,
    input: DocumentReferenceDto,
  ) {
    const session = await this.activeSession(userId);
    await this.documents.updateOne(
      { sessionId: session.id, side },
      {
        $set: { storageReference: input.documentReference },
        $setOnInsert: { sessionId: session.id, side },
      },
      { runValidators: true, upsert: true },
    );
    await this.audit(
      userId,
      `EKYC_DOCUMENT_${side}_UPLOADED`,
      session.profileId,
      'SUCCESS',
    );
    return {
      nextStep:
        side === 'FRONT'
          ? 'DOCUMENT_BACK'
          : side === 'BACK'
            ? 'OCR'
            : 'LIVENESS',
      uploaded: true,
    };
  }

  async extractOcr(userId: string) {
    const session = await this.activeSession(userId);
    const documents = await this.documents
      .find({ sessionId: session.id })
      .exec();
    const front = documents.find((document) => document.side === 'FRONT');
    const back = documents.find((document) => document.side === 'BACK');
    if (!front || !back) {
      throw new BadRequestException({
        error: 'EKYC_DOCUMENT_INVALID',
        message: 'Cần tải đủ mặt trước và mặt sau CCCD',
      });
    }
    const result = await this.provider.extractDocumentData({
      backDocumentReference: back.storageReference,
      frontDocumentReference: front.storageReference,
      providerSessionId: session.providerSessionId,
    });
    const profile = await this.profiles
      .findOneAndUpdate(
        { id: session.profileId },
        {
          $set: {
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
        },
        { returnDocument: 'after' },
      )
      .orFail()
      .exec();
    await this.audit(userId, 'EKYC_OCR_COMPLETED', profile.id, 'SUCCESS');
    return this.safeProfile(profile);
  }

  async updateProfile(userId: string, input: ProfileCorrectionDto) {
    const profile = await this.profileForUser(userId);
    if (!profile.fullName || !profile.citizenIdHash) {
      throw new BadRequestException({
        error: 'EKYC_SUBMISSION_INVALID',
        message: 'Hoàn tất OCR trước khi điều chỉnh thông tin',
      });
    }
    const updated = await this.profiles
      .findOneAndUpdate(
        { id: profile.id },
        {
          $set: {
            currentAddress: input.currentAddress,
            dateOfBirth: input.dateOfBirth,
            fullName: input.fullName,
            permanentAddress: input.permanentAddress,
            reviewedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .orFail()
      .exec();
    await this.audit(userId, 'EKYC_PROFILE_CORRECTED', profile.id, 'SUCCESS');
    return this.safeProfile(updated);
  }

  async liveness(userId: string, input: DocumentReferenceDto) {
    const session = await this.activeSession(userId);
    await this.uploadDocument(userId, 'SELFIE', input);
    const result = await this.provider.submitLiveness({
      providerSessionId: session.providerSessionId,
      selfieReference: input.documentReference,
    });
    if (!result.passed) {
      throw new BadRequestException({
        error: 'EKYC_SUBMISSION_INVALID',
        message: 'Xác thực khuôn mặt không thành công',
      });
    }
    const profile = await this.profiles
      .findOneAndUpdate(
        { id: session.profileId },
        {
          $set: {
            faceMatchScore: toDecimal128(result.faceMatchScore, 4),
            livenessResult: true,
          },
        },
        { returnDocument: 'after' },
      )
      .orFail()
      .exec();
    await this.audit(userId, 'EKYC_LIVENESS_COMPLETED', profile.id, 'SUCCESS');
    return { passed: true };
  }

  async consent(userId: string, input: ConsentDto) {
    if (!input.accepted) {
      throw new BadRequestException({
        error: 'VALIDATION_ERROR',
        message: 'Bạn cần đồng ý xử lý dữ liệu eKYC',
      });
    }
    const profile = await this.profileForUser(userId);
    await this.profiles.updateOne(
      { id: profile.id },
      { $set: { consentAcceptedAt: new Date() } },
    );
    return { accepted: true };
  }

  async submit(userId: string) {
    const session = await this.activeSession(userId);
    const profile = await this.profiles
      .findOne({ id: session.profileId })
      .select('+citizenIdHash')
      .orFail()
      .exec();
    const documentCount = await this.documents.countDocuments({
      sessionId: session.id,
    });
    if (
      !profile.citizenIdHash ||
      !profile.livenessResult ||
      !profile.consentAcceptedAt ||
      documentCount < 3
    ) {
      throw new BadRequestException({
        error: 'EKYC_SUBMISSION_INVALID',
        message: 'Hoàn tất OCR, liveness và đồng ý xử lý dữ liệu trước khi gửi',
      });
    }
    const outcome = await this.provider.submitVerification(
      session.providerSessionId,
    );
    const status: EkycStatus =
      outcome === 'MANUAL_REVIEW' ? 'MANUAL_REVIEW' : 'PENDING';
    const submittedAt = new Date();
    await this.transactions.runInTransaction(async (mongoSession) => {
      await this.profiles.updateOne(
        { id: profile.id },
        { $set: { status, submittedAt } },
        { session: mongoSession },
      );
      await this.sessions.updateOne(
        { id: session.id },
        { $set: { status, submittedAt } },
        { session: mongoSession },
      );
      await this.users.updateOne(
        { id: userId },
        { $set: { ekycStatus: status } },
        { session: mongoSession },
      );
      return true;
    });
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
      throw new BadRequestException({
        error: 'EKYC_SUBMISSION_INVALID',
        message: 'Chỉ có thể thử lại khi eKYC bị từ chối hoặc hết hạn',
      });
    }
    await this.profiles.updateOne(
      { id: profile.id },
      { $inc: { retryCount: 1 }, $set: { status: 'NOT_STARTED' } },
    );
    return this.createSession(userId);
  }

  async simulateOutcome(
    userId: string,
    outcome: 'APPROVED' | 'REJECTED' | 'MANUAL_REVIEW',
  ) {
    this.assertDevelopment();
    const profile = await this.profileForUser(userId);
    const session = await this.sessions
      .findOne({ profileId: profile.id })
      .sort({ createdAt: -1 })
      .exec();
    if (!session) throw this.sessionNotFound();
    const rejection =
      outcome === 'REJECTED'
        ? {
            rejectionCode: 'DOCUMENT_BLURRY',
            rejectionReason: 'Hình ảnh giấy tờ chưa đủ rõ, vui lòng thử lại',
          }
        : { rejectionCode: null, rejectionReason: null };
    await this.transactions.runInTransaction(async (mongoSession) => {
      await this.profiles.updateOne(
        { id: profile.id },
        {
          $set: {
            ...rejection,
            approvedAt: outcome === 'APPROVED' ? new Date() : null,
            status: outcome,
          },
        },
        { session: mongoSession },
      );
      await this.sessions.updateOne(
        { id: session.id },
        { $set: { status: outcome } },
        { session: mongoSession },
      );
      await this.users.updateOne(
        { id: userId },
        { $set: { ekycStatus: outcome } },
        { session: mongoSession },
      );
      return true;
    });
    await this.audit(userId, `EKYC_${outcome}`, profile.id, 'SUCCESS');
    return { status: outcome };
  }

  async handleWebhook(
    provider: string,
    signature: string | undefined,
    input: ProviderWebhookDto,
  ) {
    this.assertWebhookSignature(signature, input);
    const duplicate = await this.webhookEvents
      .findOne({ providerEventId: input.eventId })
      .exec();
    if (duplicate) return { accepted: true, duplicate: true };
    const session = await this.sessions
      .findOne({ providerSessionId: input.providerSessionId })
      .exec();
    const profile = session
      ? await this.profiles.findOne({ id: session.profileId }).exec()
      : null;
    if (!session || !profile || profile.provider !== provider) {
      throw new NotFoundException({
        error: 'EKYC_SESSION_NOT_FOUND',
        message: 'Không tìm thấy phiên eKYC của nhà cung cấp',
      });
    }
    const status = input.outcome as EkycStatus;
    const rejection =
      status === 'REJECTED'
        ? {
            rejectionCode: input.rejectionCode ?? 'PROVIDER_REJECTED',
            rejectionReason: 'Hồ sơ eKYC chưa được chấp thuận',
          }
        : { rejectionCode: null, rejectionReason: null };
    await this.transactions.runInTransaction(async (mongoSession) => {
      const event = new this.webhookEvents({
        eventType: input.outcome,
        providerEventId: input.eventId,
        sessionId: session.id,
      });
      await event.save({ session: mongoSession });
      await this.sessions.updateOne(
        { id: session.id },
        { $set: { status } },
        { session: mongoSession },
      );
      await this.profiles.updateOne(
        { id: session.profileId },
        {
          $set: {
            ...rejection,
            approvedAt: status === 'APPROVED' ? new Date() : null,
            status,
          },
        },
        { session: mongoSession },
      );
      await this.users.updateOne(
        { id: profile.userId },
        { $set: { ekycStatus: status } },
        { session: mongoSession },
      );
      return true;
    });
    await this.audit(
      profile.userId,
      `EKYC_WEBHOOK_${status}`,
      session.profileId,
      'SUCCESS',
    );
    return { accepted: true, duplicate: false };
  }

  private async assertEligibleUser(userId: string) {
    const user = await this.users.findOne({ id: userId }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw new ForbiddenException({
        error: 'ACCOUNT_DISABLED',
        message: 'Tài khoản không thể thực hiện eKYC',
      });
    }
    return user;
  }

  private async activeSession(userId: string) {
    const profile = await this.profiles.findOne({ userId }).exec();
    const session = profile
      ? await this.sessions
          .findOne({
            expiresAt: { $gt: new Date() },
            profileId: profile.id,
            status: 'IN_PROGRESS',
          })
          .sort({ createdAt: -1 })
          .exec()
      : null;
    if (!session) throw this.sessionNotFound();
    return session;
  }

  private async profileForUser(userId: string) {
    const profile = await this.profiles
      .findOne({ userId })
      .select('+citizenIdHash')
      .exec();
    if (!profile) throw this.sessionNotFound('Chưa có hồ sơ eKYC');
    return profile;
  }

  private sessionNotFound(
    message = 'Không tìm thấy phiên eKYC đang hoạt động',
  ) {
    return new NotFoundException({
      error: 'EKYC_SESSION_NOT_FOUND',
      message,
    });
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

  private sessionResponse(
    sessionId: string,
    status: EkycStatus,
    expiresAt: Date,
  ) {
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
    if (
      this.config.get<string>('app.environment') === 'production' ||
      this.config.get<string>('integrations.ekycProvider') !== 'mock'
    ) {
      throw new ForbiddenException({
        error: 'ACCESS_DENIED',
        message: 'Điều khiển mock chỉ khả dụng trong môi trường phát triển',
      });
    }
  }

  private assertWebhookSignature(
    signature: string | undefined,
    payload: ProviderWebhookDto,
  ): void {
    const secret = process.env.EKYC_WEBHOOK_SECRET;
    if (!secret || !signature) {
      throw new ForbiddenException({
        error: 'ACCESS_DENIED',
        message: 'Webhook signature is required',
      });
    }
    const expected = createHmac('sha256', secret)
      .update(JSON.stringify(payload))
      .digest('hex');
    const supplied = Buffer.from(signature, 'hex');
    const expectedBuffer = Buffer.from(expected, 'hex');
    if (
      supplied.length !== expectedBuffer.length ||
      !timingSafeEqual(supplied, expectedBuffer)
    ) {
      throw new ForbiddenException({
        error: 'ACCESS_DENIED',
        message: 'Webhook signature is invalid',
      });
    }
  }

  private async audit(
    actorUserId: string,
    action: string,
    targetId: string,
    result: string,
  ) {
    await this.auditLogs.create({
      action,
      actorUserId,
      result,
      targetId,
      targetType: 'EKYC_PROFILE',
    });
  }
}
