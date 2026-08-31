import { Inject, Injectable } from '@nestjs/common';
import { createLogger } from '@common/logger';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, createHmac, timingSafeEqual } from 'crypto';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { toDecimal128 } from '@common/utils/decimal.util';
import { AuditLog } from '@infra/database/schemas/database.schemas';
import { EkycDocument } from './schemas/ekyc-document.schema';
import { EkycProfile } from './schemas/ekyc-profile.schema';
import { EkycSession } from './schemas/ekyc-session.schema';
import { EkycWebhookEvent } from './schemas/ekyc-webhook-event.schema';
import { User } from '@modules/users/schemas/user.schema';
import {
  EkycDocumentSide,
  EkycStatus,
} from '@infra/database/schemas/database.enums';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { EKYC_PROVIDER } from '@integrations/integration.types';
import type { EkycProviderClient } from '@integrations/integration.types';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { NotificationService } from '@modules/notification/notification.service';
import {
  ConsentDto,
  ProfileCorrectionDto,
  ProviderWebhookDto,
  EkycDecisionDto,
} from './dto/ekyc.dto';
import { aggregateLivenessResults } from './liveness-verification';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

const ACTIVE_SESSION_STATUSES: EkycStatus[] = [
  'IN_PROGRESS',
  'PENDING',
  'MANUAL_REVIEW',
];

@Injectable()
export class EkycService {
  private readonly logger = createLogger(EkycService);

  constructor(
    private readonly config: ConfigService,
    private readonly transactions: TransactionManagerService,
    @InjectModel(User.name) private readonly users: Model<User>,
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
    private readonly storage: ObjectStorageService,
    private readonly notifications: NotificationService,
  ) {}

  async createSession(userId: string) {
    await this.assertEligibleUser(userId);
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

    const providerSessionId = randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const updatedProfile = await this.profiles
      .findOneAndUpdate(
        { userId },
        {
          $set: {
            provider: 'python_internal',
            providerReferenceId: null,
            providerSessionId,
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
      expiresAt,
      profileId: updatedProfile.id,
      providerSessionId,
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
    file: Express.Multer.File,
  ) {
    const session = await this.activeSession(userId);
    this.logger.log(
      `[eKYC ${side} Upload] User ${userId} starting upload. SessionId: ${session.id}, originalName: ${file?.originalname}, size: ${file?.size} bytes`,
    );
    const stored = await this.storage.uploadEkycImage({
      file,
      sessionId: session.id,
      side,
      userId,
    });
    await this.documents.updateOne(
      { sessionId: session.id, side },
      {
        $set: {
          checksum: stored.checksum,
          contentType: stored.contentType,
          fileSize: stored.fileSize,
          storageReference: stored.objectKey,
        },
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
    this.logger.log(
      `[eKYC ${side} Upload] Success. SessionId: ${session.id}, storageReference: ${stored.objectKey}, checksum: ${stored.checksum}`,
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

  private async documentsForProfile(profileId: string) {
    const profileSessions = await this.sessions
      .find({ profileId })
      .select('id')
      .exec();
    return this.documents
      .find({
        sessionId: {
          $in: profileSessions.map((profileSession) => profileSession.id),
        },
      })
      .sort({ updatedAt: -1 })
      .exec();
  }

  async extractOcrFront(userId: string) {
    const session = await this.activeSession(userId);
    const documents = await this.documentsForProfile(session.profileId);
    const front = documents.find((document) => document.side === 'FRONT');
    if (!front) {
      throw new AppException(ErrorCode.EKYC_DOCUMENT_INVALID, {
        message: 'Cần tải mặt trước CCCD',
      });
    }
    this.logger.log(
      `[eKYC OCR Front] Starting OCR extraction for userId: ${userId}, session: ${session.id}, frontRef: ${front.storageReference}`,
    );
    const result = await this.provider.extractFrontDocumentData({
      frontDocumentReference: front.storageReference,
      providerSessionId: session.providerSessionId,
    });
    this.logger.log(
      `[eKYC OCR Front] Provider returned: ${JSON.stringify({
        ...result,
        citizenId: result.citizenId ? '[REDACTED]' : undefined,
      })}`,
    );

    const profile = await this.profiles.findOneAndUpdate(
      { userId },
      {
        $set: {
          citizenIdHash: result.citizenId
            ? this.hashCitizenId(result.citizenId)
            : undefined,
          citizenIdMasked: result.citizenId
            ? this.maskCitizenId(result.citizenId)
            : undefined,
          dateOfBirth: result.dateOfBirth,
          fullName: result.fullName,
          gender: result.gender,
          nationality: result.nationality,
          permanentAddress: result.permanentAddress,
        },
      },
      { new: true, runValidators: true },
    );

    if (!profile) throw new AppException(ErrorCode.EKYC_PROFILE_NOT_FOUND);

    return {
      ...this.safeProfile(profile),
      id: profile._id.toString(),
      citizenId: result.citizenId ?? profile.citizenIdMasked,
      userId: profile.userId.toString(),
      hasFrontDocument: true,
      hasBackDocument: Boolean(profile.issueDate),
    };
  }

  async extractOcrBack(userId: string) {
    const session = await this.activeSession(userId);
    const documents = await this.documentsForProfile(session.profileId);
    const back = documents.find((document) => document.side === 'BACK');
    if (!back) {
      throw new AppException(ErrorCode.EKYC_DOCUMENT_INVALID, {
        message: 'Cần tải mặt sau CCCD',
      });
    }
    this.logger.log(
      `[eKYC OCR Back] Starting OCR extraction for userId: ${userId}, session: ${session.id}, backRef: ${back.storageReference}`,
    );
    const result = await this.provider.extractBackDocumentData({
      backDocumentReference: back.storageReference,
      providerSessionId: session.providerSessionId,
    });
    this.logger.log(
      `[eKYC OCR Back] Provider returned: ${JSON.stringify({
        ...result,
        citizenId: result.citizenId ? '[REDACTED]' : undefined,
      })}`,
    );

    const profile = await this.profiles.findOneAndUpdate(
      { userId },
      {
        $set: {
          issueDate: result.issueDate,
          issuePlace: result.issuePlace,
        },
      },
      { new: true, runValidators: true },
    );

    if (!profile) throw new AppException(ErrorCode.EKYC_PROFILE_NOT_FOUND);

    return {
      ...this.safeProfile(profile),
      id: profile._id.toString(),
      citizenId: profile.citizenIdMasked,
      userId: profile.userId.toString(),
      hasFrontDocument: true,
      hasBackDocument: true,
    };
  }

  async extractOcr(userId: string) {
    const session = await this.activeSession(userId);
    const documents = await this.documentsForProfile(session.profileId);
    const front = documents.find((document) => document.side === 'FRONT');
    const back = documents.find((document) => document.side === 'BACK');
    if (!front || !back) {
      this.logger.warn(
        `[eKYC OCR] Missing documents for userId: ${userId}, session: ${session.id}. Front: ${Boolean(front)}, Back: ${Boolean(back)}`,
      );
      throw new AppException(ErrorCode.EKYC_DOCUMENT_INVALID, {
        message: 'Cần tải đủ mặt trước và mặt sau CCCD',
      });
    }
    this.logger.log(
      `[eKYC OCR] Starting OCR extraction for userId: ${userId}, session: ${session.id}, frontRef: ${front.storageReference}, backRef: ${back.storageReference}`,
    );
    const result = await this.provider.extractDocumentData({
      backDocumentReference: back.storageReference,
      frontDocumentReference: front.storageReference,
      providerSessionId: session.providerSessionId,
    });
    this.logger.log(
      `[eKYC OCR Data Extracted] userId: ${userId}, name: "${result.fullName}", citizenIdPresent: ${Boolean(result.citizenId)}, dob: "${result.dateOfBirth?.toISOString()}"`,
    );
    const profile = await this.profiles
      .findOneAndUpdate(
        { id: session.profileId },
        {
          $set: {
            citizenIdHash: result.citizenId
              ? this.hashCitizenId(result.citizenId)
              : null,
            citizenIdMasked: result.citizenId
              ? this.maskCitizenId(result.citizenId)
              : null,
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
    return {
      ...this.safeProfile(profile),
      citizenId: result.citizenId ?? profile.citizenIdMasked,
      hasFrontDocument: true,
      hasBackDocument: true,
    };
  }

  async updateProfile(userId: string, input: ProfileCorrectionDto) {
    const profile = await this.profileForUser(userId);
    if (!profile.fullName || !profile.citizenIdHash) {
      throw new AppException(ErrorCode.EKYC_SUBMISSION_INVALID, {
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

  async liveness(
    userId: string,
    inputFiles: Express.Multer.File | Express.Multer.File[],
  ) {
    const files = Array.isArray(inputFiles) ? inputFiles : [inputFiles];
    this.logger.log(
      `[eKYC liveness] upload started userId=${userId} photoCount=${files.length}`,
    );
    if (!files || !files.length) {
      throw new AppException(ErrorCode.EKYC_DOCUMENT_INVALID, {
        message: 'Cần tải ảnh khuôn mặt',
      });
    }
    const session = await this.activeSession(userId);
    // A new attempt invalidates any old success until the provider verifies this attempt.
    await this.profiles.updateOne(
      { id: session.profileId },
      { $set: { livenessResult: false } },
    );
    const additionalRefs: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const stored = await this.storage.uploadEkycImage({
        file: files[i],
        sessionId: session.id,
        side: 'SELFIE',
        userId,
      });
      additionalRefs.push(stored.objectKey);
      if (i === 0) {
        await this.documents.updateOne(
          { sessionId: session.id, side: 'SELFIE' },
          {
            $set: {
              checksum: stored.checksum,
              contentType: stored.contentType,
              fileSize: stored.fileSize,
              storageReference: stored.objectKey,
            },
            $setOnInsert: { sessionId: session.id, side: 'SELFIE' },
          },
          { runValidators: true, upsert: true },
        );
      }
    }

    // The mobile app can create a fresh active session after token/session expiry.
    // Reuse the verified front CCCD from an older session belonging to this profile,
    // while keeping the newly captured selfie attached to the current session.
    const documents = await this.documentsForProfile(session.profileId);
    const front = documents.find((document) => document.side === 'FRONT');
    if (!front || !additionalRefs.length) {
      throw new AppException(ErrorCode.EKYC_DOCUMENT_INVALID, {
        message: 'Cần tải mặt trước CCCD và ảnh khuôn mặt',
      });
    }
    this.logger.log(
      `[eKYC liveness] using front CCCD from session=${front.sessionId} for selfie session=${session.id}`,
    );
    const selfieReferences = additionalRefs;
    // The Python liveness service evaluates motion across the complete sequence.
    const results = [
      await this.provider.submitLiveness({
        frontDocumentReference: front.storageReference,
        providerSessionId: session.providerSessionId,
        selfieReference: selfieReferences[0],
        selfieReferences,
      }),
    ];
    const result = aggregateLivenessResults(results);
    this.logger.log(
      `[eKYC liveness] server response received userId=${userId}`,
    );
    this.logger.log(
      `[eKYC liveness] liveness ${result.livenessPassed ? 'passed' : 'failed'} userId=${userId}`,
    );
    this.logger.log(
      `[eKYC liveness] face matching ${result.faceMatched ? 'passed' : 'failed'} userId=${userId}`,
    );
    this.logger.log(
      `[eKYC liveness] verification completed userId=${userId} status=${result.verificationStatus} faceMatchScore=${result.faceMatchScore}`,
    );
    const profile = await this.profiles
      .findOneAndUpdate(
        { id: session.profileId },
        {
          $set: {
            faceMatchScore: toDecimal128(result.faceMatchScore, 4),
            livenessResult: result.passed,
          },
        },
        { returnDocument: 'after' },
      )
      .orFail()
      .exec();
    await this.audit(
      userId,
      'EKYC_LIVENESS_COMPLETED',
      profile.id,
      result.passed ? 'SUCCESS' : 'FAILED',
    );
    return {
      faceMatchScore: result.faceMatchScore,
      faceMatched: result.faceMatched,
      failureReasons: result.failureReasons,
      failedImageIndices: result.failedImageIndices,
      livenessPassed: result.livenessPassed,
      passed: result.passed,
      verificationStatus: result.verificationStatus,
    };
  }

  async uploadDocumentBase64(
    userId: string,
    side: EkycDocumentSide,
    image: string,
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
  ) {
    const encoded = image.replace(/^data:image\/(jpeg|png|webp);base64,/, '');
    const buffer = Buffer.from(encoded, 'base64');
    if (!buffer.length) {
      throw new AppException(ErrorCode.EKYC_FILE_INVALID, {
        message: 'Ảnh CCCD không hợp lệ',
      });
    }
    const extension =
      mimeType === 'image/png'
        ? 'png'
        : mimeType === 'image/webp'
          ? 'webp'
          : 'jpg';
    const file = {
      buffer,
      mimetype: mimeType,
      originalname: `document.${extension}`,
      size: buffer.length,
    } as Express.Multer.File;
    return this.uploadDocument(userId, side, file);
  }

  async livenessBase64(userId: string, images: string[]) {
    const files = images.map((image, index) => {
      const encoded = image.replace(/^data:image\/jpeg;base64,/, '');
      if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
        throw new AppException(ErrorCode.EKYC_FILE_INVALID, {
          message: `Ảnh khuôn mặt ${index + 1} không hợp lệ`,
        });
      }
      const buffer = Buffer.from(encoded, 'base64');
      if (!buffer.length || buffer.length > 10 * 1024 * 1024) {
        throw new AppException(ErrorCode.EKYC_FILE_INVALID, {
          message: `Ảnh khuôn mặt ${index + 1} vượt quá giới hạn`,
        });
      }
      return {
        buffer,
        encoding: '7bit',
        fieldname: 'images',
        mimetype: 'image/jpeg',
        originalname: `selfie_${index + 1}.jpg`,
        size: buffer.length,
      } as Express.Multer.File;
    });
    this.logger.log(
      `[eKYC liveness] Base64 payload decoded userId=${userId} photoCount=${files.length}`,
    );
    return this.liveness(userId, files);
  }

  async consent(userId: string, input: ConsentDto) {
    if (!input.accepted) {
      throw new AppException(ErrorCode.EKYC_CONSENT_REQUIRED);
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
    const submittedDocuments = await this.documentsForProfile(
      session.profileId,
    );
    const requiredSides: EkycDocumentSide[] = ['FRONT', 'BACK', 'SELFIE'];
    if (
      !profile.citizenIdHash ||
      !profile.livenessResult ||
      !profile.consentAcceptedAt ||
      !requiredSides.every((side) =>
        submittedDocuments.some((document) => document.side === side),
      )
    ) {
      throw new AppException(ErrorCode.EKYC_PREREQUISITES_INCOMPLETE);
    }
    const status: EkycStatus = 'SUBMITTED';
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
    return {
      approvedAt: this.approvalTimestamp(profile),
      status: profile.status,
      updatedAt: profile.updatedAt,
    };
  }

  async getProfile(userId: string) {
    const profile = await this.profileForUser(userId);
    const sessions = await this.sessions
      .find({ profileId: profile.id })
      .select('id')
      .exec();

    let hasFrontDocument = false;
    let hasBackDocument = false;
    let hasSelfieDocument = false;

    if (sessions.length) {
      const documents = await this.documents
        .find({ sessionId: { $in: sessions.map((session) => session.id) } })
        .select('side')
        .exec();
      for (const doc of documents) {
        if (doc.side === 'FRONT') hasFrontDocument = true;
        if (doc.side === 'BACK') hasBackDocument = true;
        if (doc.side === 'SELFIE') hasSelfieDocument = true;
      }
    }

    return {
      ...this.safeProfile(profile),
      hasBackDocument,
      hasFrontDocument,
      hasSelfieDocument,
    };
  }

  async streamDocument(
    userId: string,
    side: 'FRONT' | 'BACK' | 'SELFIE',
  ): Promise<{ body: Uint8Array; contentType: string }> {
    const profile = await this.profileForUser(userId);
    const sessions = await this.sessions
      .find({ profileId: profile.id })
      .select('id')
      .exec();
    if (!sessions.length) {
      throw this.sessionNotFound();
    }
    const doc = await this.documents
      .findOne({
        sessionId: { $in: sessions.map((session) => session.id) },
        side,
      })
      .sort({ updatedAt: -1 })
      .exec();
    if (!doc) {
      throw new AppException(ErrorCode.EKYC_DOCUMENT_NOT_FOUND, {
        message: `Không tìm thấy tài liệu eKYC phía ${side === 'FRONT' ? 'trước' : side === 'BACK' ? 'sau' : 'selfie'}`,
      });
    }
    this.logger.log(
      `[eKYC Stream] userId=${userId} side=${side} objectKey=${doc.storageReference}`,
    );
    return this.storage.readPrivateObject(doc.storageReference);
  }

  async adminList(status?: string) {
    const filter = status
      ? { status: status as EkycStatus }
      : {
          status: {
            $in: ['SUBMITTED', 'UNDER_REVIEW', 'NEEDS_UPDATE'] as EkycStatus[],
          },
        };
    const profiles = await this.profiles
      .find(filter)
      .sort({ submittedAt: 1 })
      .limit(200)
      .exec();
    return profiles.map((profile) => ({
      id: profile.id,
      fullName: profile.fullName,
      maskedCitizenId: profile.citizenIdMasked,
      reviewerId: profile.reviewerId,
      status: profile.status,
      submittedAt: profile.submittedAt,
      updatedAt: profile.updatedAt,
      version: profile.version,
    }));
  }

  async adminDetail(profileId: string) {
    const profile = await this.profiles
      .findOne({ id: profileId })
      .select('+citizenIdHash')
      .exec();
    if (!profile) throw new AppException(ErrorCode.EKYC_PROFILE_NOT_FOUND);
    const session = await this.sessions
      .findOne({ profileId: profile.id })
      .sort({ createdAt: -1 })
      .exec();
    const documents = session
      ? await this.documents.find({ sessionId: session.id }).exec()
      : [];
    const images = await Promise.all(
      documents.map(async (document) => ({
        side: document.side,
        url: await this.storage.createPrivateReadUrl(document.storageReference),
      })),
    );
    return {
      ...this.safeProfile(profile),
      id: profile.id,
      reviewerId: profile.reviewerId,
      updateRequestReason: profile.updateRequestReason,
      version: profile.version,
      images,
    };
  }

  /**
   * Staff loan review needs the same redacted profile and short-lived document
   * URLs as the eKYC admin workflow.  Reuse that projection instead of
   * leaking storage references through another module.
   */
  async adminDetailForUser(userId: string) {
    const profile = await this.profiles
      .findOne({ userId })
      .select('id')
      .lean()
      .exec();
    return profile ? this.adminDetail(profile.id) : null;
  }

  async startReview(profileId: string, reviewerId: string) {
    const profile = await this.profiles
      .findOneAndUpdate(
        {
          id: profileId,
          status: { $in: ['SUBMITTED', 'PENDING', 'MANUAL_REVIEW'] },
        },
        {
          $set: { reviewerId, reviewedAt: new Date(), status: 'UNDER_REVIEW' },
          $inc: { version: 1 },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!profile)
      throw new AppException(ErrorCode.EKYC_REVIEW_CONFLICT, {
        message: 'Há»“ sÆ¡ Ä‘Ã£ Ä‘Æ°á»£c xá»­ lÃ½ hoáº·c chÆ°a sáºµn sÃ ng',
      });
    await this.audit(reviewerId, 'EKYC_REVIEW_STARTED', profile.id, 'SUCCESS');
    return { status: profile.status, version: profile.version };
  }

  async decide(profileId: string, reviewerId: string, input: EkycDecisionDto) {
    const status: EkycStatus =
      input.action === 'APPROVE'
        ? 'APPROVED'
        : input.action === 'REJECT'
          ? 'REJECTED'
          : 'NEEDS_UPDATE';
    const filter: Record<string, unknown> = {
      id: profileId,
      reviewerId,
      status: 'UNDER_REVIEW',
    };
    if (input.expectedVersion !== undefined)
      filter.version = input.expectedVersion;
    const profile = await this.profiles
      .findOneAndUpdate(
        filter,
        {
          $set: {
            approvedAt: status === 'APPROVED' ? new Date() : null,
            rejectionCode: status === 'REJECTED' ? 'ADMIN_REJECTED' : null,
            rejectionReason: status === 'REJECTED' ? input.reason : null,
            status,
            updateRequestReason:
              status === 'NEEDS_UPDATE' ? input.reason : null,
          },
          $inc: { version: 1 },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!profile)
      throw new AppException(ErrorCode.EKYC_REVIEW_CONFLICT, {
        message:
          'Quyáº¿t Ä‘á»‹nh Ä‘Ã£ lá»—i thá»i hoáº·c khÃ´ng thuá»™c ngÆ°á»i xá»­ lÃ½',
      });
    await this.users.updateOne(
      { id: profile.userId },
      { $set: { ekycStatus: status } },
    );
    if (status === 'APPROVED') {
      await this.synchronizeVerifiedDateOfBirth(profile, reviewerId);
    }
    await this.audit(reviewerId, `EKYC_${status}`, profile.id, 'SUCCESS');
    const title =
      status === 'APPROVED'
        ? 'eKYC đã được duyệt'
        : status === 'REJECTED'
          ? 'eKYC bị từ chối'
          : 'Cần bổ sung eKYC';
    const body =
      input.reason ||
      (status === 'APPROVED'
        ? 'Hồ sơ eKYC của bạn đã được phê duyệt thành công.'
        : status === 'REJECTED'
          ? 'Hồ sơ eKYC của bạn đã bị từ chối.'
          : 'Hồ sơ eKYC của bạn cần bổ sung thêm thông tin.');
    await this.notifications.create(profile.userId, title, body, 'EKYC');
    return { status: profile.status, version: profile.version };
  }

  async retry(userId: string) {
    const profile = await this.profileForUser(userId);
    if (!['REJECTED', 'EXPIRED', 'NEEDS_UPDATE'].includes(profile.status)) {
      throw new AppException(ErrorCode.EKYC_SUBMISSION_INVALID, {
        message: 'Chỉ có thể thử lại khi eKYC bị từ chối hoặc hết hạn',
      });
    }
    await this.profiles.updateOne(
      { id: profile.id },
      { $inc: { retryCount: 1 }, $set: { status: 'NOT_STARTED' } },
    );
    return this.createSession(userId);
  }

  /**
   * Recovery path for the canonical DOB projection. It only ever reads an
   * approved eKYC profile and is safe to call repeatedly before an AI retry.
   */
  async ensureApprovedDateOfBirthProjection(userId: string): Promise<boolean> {
    const profile = await this.profiles
      .findOne({ userId, status: 'APPROVED' })
      .select('id userId dateOfBirth')
      .lean()
      .exec();
    if (!profile) return false;
    return this.synchronizeVerifiedDateOfBirth(profile, 'system');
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
      throw new AppException(ErrorCode.EKYC_SESSION_NOT_FOUND, {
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
      const approvalUpdate =
        status === 'APPROVED'
          ? profile.status === 'APPROVED'
            ? {}
            : { approvedAt: new Date() }
          : { approvedAt: null };
      await this.profiles.updateOne(
        { id: session.profileId },
        {
          $set: {
            ...rejection,
            ...approvalUpdate,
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
    if (status === 'APPROVED') {
      await this.synchronizeVerifiedDateOfBirth(profile, profile.userId);
    }
    return { accepted: true, duplicate: false };
  }

  private async assertEligibleUser(userId: string) {
    const user = await this.users.findOne({ id: userId }).exec();
    if (!user || !user.enabled || user.status !== 'ACTIVE') {
      throw new AppException(ErrorCode.ACCOUNT_DISABLED, {
        message: 'Tài khoản không thể thực hiện eKYC',
      });
    }
    return user;
  }

  private async activeSession(userId: string) {
    const profile = await this.profiles.findOne({ userId }).exec();
    if (!profile) throw this.sessionNotFound('Chưa có hồ sơ eKYC');

    let session = await this.sessions
      .findOne({
        expiresAt: { $gt: new Date() },
        profileId: profile.id,
        status: 'IN_PROGRESS',
      })
      .sort({ createdAt: -1 })
      .exec();

    if (!session) {
      const lastSession = await this.sessions
        .findOne({ profileId: profile.id })
        .sort({ createdAt: -1 })
        .exec();

      if (lastSession) {
        this.logger.log(
          `[eKYC activeSession] Session expired or missing for userId: ${userId}, profile: ${profile.id}. Auto-refreshing session.`,
        );
        const providerSessionId = randomUUID();
        const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
        session = await this.sessions.create({
          expiresAt,
          profileId: profile.id,
          providerSessionId,
          status: 'IN_PROGRESS',
        });
      }
    }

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
    return new AppException(ErrorCode.EKYC_SESSION_NOT_FOUND, { message });
  }

  /**
   * The approved eKYC document is the authoritative DOB source for product
   * decisions. User.dateOfBirth remains the canonical cross-module projection
   * so consumers never need to treat an unreviewed eKYC profile as verified.
   * If this projection fails, the approved eKYC decision remains valid but a
   * durable failure audit is written. It is never silently ignored, so staff
   * can repair the canonical User projection before an AI retry.
   */
  private async synchronizeVerifiedDateOfBirth(
    profile: Pick<EkycProfile, 'id' | 'userId' | 'dateOfBirth'>,
    actorUserId: string,
  ) {
    const dateOfBirth = this.validVerifiedDateOfBirth(profile.dateOfBirth);
    if (!dateOfBirth) {
      this.logger.warn(
        `[eKYC DOB Sync Skipped] profileId: ${profile.id}, reason: missing_or_invalid_dob`,
      );
      return false;
    }

    try {
      const updateResult = await this.users.updateOne(
        { id: profile.userId },
        { $set: { dateOfBirth } },
      );
      if ('matchedCount' in updateResult && updateResult.matchedCount !== 1) {
        throw new Error('canonical user record was not found');
      }
      await this.audit(
        actorUserId,
        'EKYC_VERIFIED_DOB_SYNCHRONIZED',
        profile.id,
        'SUCCESS',
      );
      return true;
    } catch (error) {
      await this.audit(
        actorUserId,
        'EKYC_VERIFIED_DOB_SYNC_FAILED',
        profile.id,
        'FAILURE',
      ).catch((auditError) => {
        this.logger.error(
          `[eKYC DOB Sync Failure Audit Failed] profileId: ${profile.id}, reason: ${auditError instanceof Error ? auditError.message : 'unknown'}`,
        );
      });
      this.logger.error(
        `[eKYC DOB Sync Failed] profileId: ${profile.id}, reason: ${error instanceof Error ? error.message : 'unknown'}`,
      );
      return false;
    }
  }

  private validVerifiedDateOfBirth(
    value: Date | null | undefined,
  ): Date | null {
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) return null;

    // Persist the calendar date at UTC midnight so time-zone serialization
    // cannot silently make the borrower a day older/younger for AI mapping.
    const normalized = new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
    );
    const today = new Date();
    let age = today.getUTCFullYear() - normalized.getUTCFullYear();
    const anniversaryHasPassed =
      today.getUTCMonth() > normalized.getUTCMonth() ||
      (today.getUTCMonth() === normalized.getUTCMonth() &&
        today.getUTCDate() >= normalized.getUTCDate());
    if (!anniversaryHasPassed) age -= 1;

    return age >= 18 && age <= 100 ? normalized : null;
  }

  private safeProfile(profile: EkycProfile) {
    return {
      approvedAt: this.approvalTimestamp(profile),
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
      livenessPassed: profile.livenessResult === true,
      faceMatchScore: profile.faceMatchScore
        ? Number(profile.faceMatchScore.toString())
        : null,
      status: profile.status,
    };
  }

  /**
   * Keep the persisted approval timestamp as the source of truth. Older
   * approved records may predate approvedAt; updatedAt is the safest existing
   * server timestamp available for those records and is never generated by a
   * read request.
   */
  private approvalTimestamp(profile: EkycProfile): Date | null {
    if (profile.approvedAt) return profile.approvedAt;
    const status = String(profile.status).toUpperCase();
    return status === 'APPROVED' || status === 'VERIFIED'
      ? (profile.updatedAt ?? null)
      : null;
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
    if (!value || value.length < 4) return '****';
    const visibleDigits = 4;
    const maskedLength = value.length - visibleDigits;
    return '*'.repeat(maskedLength) + value.slice(-visibleDigits);
  }

  private hashCitizenId(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private assertWebhookSignature(
    signature: string | undefined,
    payload: ProviderWebhookDto,
  ): void {
    const secret = process.env.EKYC_WEBHOOK_SECRET;
    if (!secret || !signature) {
      throw new AppException(ErrorCode.WEBHOOK_SIGNATURE_REQUIRED);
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
      throw new AppException(ErrorCode.WEBHOOK_SIGNATURE_INVALID);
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
