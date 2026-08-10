import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  BadRequestException,
  Injectable,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';

import { createLogger } from '@common/logger';

const ALLOWED_IMAGE_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

@Injectable()
export class ObjectStorageService implements OnModuleInit {
  private readonly logger = createLogger(ObjectStorageService);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly maxFileSize: number;
  private readonly signedUrlTtlSeconds: number;

  constructor(private readonly config: ConfigService) {
    this.bucket = this.config.getOrThrow<string>('storage.ekycBucket');
    this.maxFileSize = this.config.getOrThrow<number>(
      'storage.maxEkycFileSizeBytes',
    );
    this.signedUrlTtlSeconds = this.config.getOrThrow<number>(
      'storage.signedUrlTtlSeconds',
    );
    this.client = new S3Client({
      credentials: {
        accessKeyId: this.config.getOrThrow<string>('storage.accessKey'),
        secretAccessKey: this.config.getOrThrow<string>('storage.secretKey'),
      },
      endpoint: this.config.getOrThrow<string>('storage.endpoint'),
      forcePathStyle: true,
      region: 'us-east-1',
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error) {
      if (!this.isNotFound(error)) throw this.unavailable();
      try {
        await this.client.send(
          new CreateBucketCommand({ Bucket: this.bucket }),
        );
      } catch (createError) {
        if (!this.isAlreadyOwned(createError)) throw this.unavailable();
      }
    }
  }

  async uploadEkycImage(input: {
    file: Express.Multer.File;
    sessionId: string;
    side: 'FRONT' | 'BACK' | 'SELFIE';
    userId: string;
  }): Promise<{
    checksum: string;
    contentType: string;
    fileSize: number;
    objectKey: string;
  }> {
    const extension = this.validateImage(input.file);
    const objectKey = `ekyc/${input.userId}/${input.sessionId}/${input.side.toLowerCase()}-${randomUUID()}.${extension}`;
    const checksum = createHash('sha256')
      .update(input.file.buffer)
      .digest('hex');
    try {
      await this.client.send(
        new PutObjectCommand({
          Body: input.file.buffer,
          Bucket: this.bucket,
          ContentLength: input.file.size,
          ContentType: input.file.mimetype,
          Key: objectKey,
          Metadata: {
            checksum,
            sessionid: input.sessionId,
            side: input.side,
            userid: input.userId,
          },
        }),
      );
    } catch (error) {
      this.logger.error(
        `[MinIO/S3 Storage] Failed to upload eKYC image (Bucket: ${this.bucket}, Key: ${objectKey}):`,
        error instanceof Error ? error.stack : String(error),
      );
      throw this.unavailable();
    }
    return {
      checksum,
      contentType: input.file.mimetype,
      fileSize: input.file.size,
      objectKey,
    };
  }

  async readPrivateObject(
    objectKey: string,
  ): Promise<{ body: Uint8Array; contentType: string }> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: objectKey }),
      );
      if (!result.Body) throw this.unavailable();
      return {
        body: await result.Body.transformToByteArray(),
        contentType: result.ContentType ?? 'application/octet-stream',
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.logger.error(
        `[MinIO/S3 Storage] Failed to read private eKYC object (Key: ${objectKey}):`,
        error instanceof Error ? error.stack : String(error),
      );
      throw this.unavailable();
    }
  }

  async createPrivateReadUrl(objectKey: string): Promise<string> {
    try {
      return await getSignedUrl(
        this.client,
        new GetObjectCommand({ Bucket: this.bucket, Key: objectKey }),
        { expiresIn: this.signedUrlTtlSeconds },
      );
    } catch {
      throw this.unavailable();
    }
  }

  private validateImage(file: Express.Multer.File): string {
    const extension = ALLOWED_IMAGE_TYPES.get(file.mimetype);
    if (
      !extension ||
      !file.buffer?.length ||
      file.size > this.maxFileSize ||
      !this.hasExpectedMagicBytes(file.buffer, file.mimetype)
    ) {
      throw new BadRequestException({
        error: 'EKYC_FILE_INVALID',
        message: 'Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP hợp lệ, tối đa 10MB',
      });
    }
    return extension;
  }

  private hasExpectedMagicBytes(buffer: Buffer, type: string): boolean {
    if (type === 'image/jpeg')
      return (
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff
      );
    if (type === 'image/png')
      return (
        buffer.length >= 8 &&
        buffer
          .subarray(0, 8)
          .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      );
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  private isAlreadyOwned(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      ['BucketAlreadyExists', 'BucketAlreadyOwnedByYou'].includes(
        String((error as { name?: string }).name),
      )
    );
  }

  private isNotFound(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      ['NotFound', 'NoSuchBucket', 'UnknownEndpoint'].includes(
        String((error as { name?: string }).name),
      )
    );
  }

  private unavailable(): ServiceUnavailableException {
    return new ServiceUnavailableException({
      error: 'EKYC_STORAGE_UNAVAILABLE',
      message: 'Không thể truy cập kho lưu trữ eKYC riêng tư',
    });
  }
}
