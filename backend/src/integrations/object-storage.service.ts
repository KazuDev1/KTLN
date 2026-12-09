import { acceptanceMode } from '@config/admin-acceptance';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListBucketsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';

import { createLogger } from '@common/logger';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

const ALLOWED_IMAGE_TYPES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const IMAGE_KEY_EXTENSIONS = new Set(['gif', 'jpeg', 'jpg', 'png', 'webp']);

function toTimestamp(value: string | null): number {
  if (!value) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

function compareByLastModifiedDesc(
  a: { key: string; lastModified: string | null },
  b: { key: string; lastModified: string | null },
): number {
  const timeA = toTimestamp(a.lastModified);
  const timeB = toTimestamp(b.lastModified);
  if (timeA !== timeB) return timeB > timeA ? 1 : -1;
  return a.key.localeCompare(b.key);
}

export interface StaffStorageObjectView {
  isImage: boolean;
  key: string;
  lastModified: string | null;
  sizeBytes: number;
  viewUrl: string | null;
}

export interface StaffStorageBucketView {
  creationDate: string | null;
  name: string;
  objectCount: number;
  objects: StaffStorageObjectView[];
  totalSizeBytes: number;
}

@Injectable()
export class ObjectStorageService implements OnModuleInit {
  private readonly logger = createLogger(ObjectStorageService);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly contractBucket: string;
  private readonly supportingDocumentBucket: string;
  private readonly maxSupportingDocumentSize: number;
  private readonly maxFileSize: number;
  private readonly signedUrlTtlSeconds: number;

  constructor(private readonly config: ConfigService) {
    this.bucket = this.config.getOrThrow<string>('storage.ekycBucket');
    this.contractBucket = this.config.getOrThrow<string>(
      'storage.contractBucket',
    );
    this.supportingDocumentBucket = this.config.getOrThrow<string>(
      'storage.supportingDocumentBucket',
    );
    this.maxSupportingDocumentSize = this.config.getOrThrow<number>(
      'storage.maxSupportingDocumentSizeBytes',
    );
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
    if (acceptanceMode() !== 'off') return;
    await this.ensurePrivateBucket(this.bucket);
    await this.ensurePrivateBucket(this.contractBucket);
    await this.ensurePrivateBucket(this.supportingDocumentBucket);
  }

  async uploadLoanSupportingDocument(input: {
    body: Buffer;
    documentId: string;
    loanId: string;
    mimeType: string;
    objectKey: string;
    originalFileName: string;
    sha256: string;
  }): Promise<{ contentType: string; fileSize: number; objectKey: string }> {
    if (
      !input.body.length ||
      input.body.length > this.maxSupportingDocumentSize
    ) {
      throw new AppException(ErrorCode.LOAN_SUPPORTING_DOCUMENT_TOO_LARGE);
    }
    try {
      await this.client.send(
        new PutObjectCommand({
          Body: input.body,
          Bucket: this.supportingDocumentBucket,
          ContentLength: input.body.length,
          ContentType: input.mimeType,
          Key: input.objectKey,
          Metadata: {
            documentid: input.documentId,
            loanid: input.loanId,
            // S3 sends custom metadata in HTTP headers, where Unicode can fail.
            originalfilename: encodeURIComponent(input.originalFileName),
            sha256: input.sha256,
          },
        }),
      );
    } catch (error) {
      this.logger.error(
        `[MinIO/S3 Storage] Failed to upload loan supporting document (Bucket: [redacted], Key: [redacted]): ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
    return {
      contentType: input.mimeType,
      fileSize: input.body.length,
      objectKey: input.objectKey,
    };
  }

  async createLoanSupportingDocumentReadUrl(
    objectKey: string,
    filename: string,
    mimeType: string,
  ): Promise<string> {
    try {
      return await getSignedUrl(
        this.client,
        new GetObjectCommand({
          Bucket: this.supportingDocumentBucket,
          Key: objectKey,
          ResponseContentDisposition: `inline; filename=\"${filename.replace(/[\"\r\n]/g, '')}\"`,
          ResponseContentType: mimeType,
        }),
        { expiresIn: this.signedUrlTtlSeconds },
      );
    } catch {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
  }

  async deleteLoanSupportingDocument(objectKey: string): Promise<boolean> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.supportingDocumentBucket,
          Key: objectKey,
        }),
      );
      return true;
    } catch {
      this.logger.warn(
        '[MinIO/S3 Storage] Failed to delete loan supporting document (Bucket: [redacted], Key: [redacted]): [redacted]',
      );
      return false;
    }
  }

  async uploadLoanContractPdf(input: {
    body: Buffer;
    documentHash: string;
    loanId: string;
    objectKey: string;
    version: number;
  }): Promise<{ contentType: string; fileSize: number; objectKey: string }> {
    try {
      await this.client.send(
        new PutObjectCommand({
          Body: input.body,
          Bucket: this.contractBucket,
          ContentLength: input.body.length,
          ContentType: 'application/pdf',
          Key: input.objectKey,
          Metadata: {
            documenthash: input.documentHash,
            loanid: input.loanId,
            version: String(input.version),
          },
        }),
      );
    } catch {
      this.logger.error(
        '[MinIO/S3 Storage] Failed to upload loan contract (Bucket: [redacted], Key: [redacted]):',
      );
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }

    return {
      contentType: 'application/pdf',
      fileSize: input.body.length,
      objectKey: input.objectKey,
    };
  }

  async createLoanContractReadUrl(
    objectKey: string,
    filename: string,
  ): Promise<string> {
    try {
      return await getSignedUrl(
        this.client,
        new GetObjectCommand({
          Bucket: this.contractBucket,
          Key: objectKey,
          ResponseContentDisposition: `inline; filename=\"${filename}\"`,
          ResponseContentType: 'application/pdf',
        }),
        { expiresIn: this.signedUrlTtlSeconds },
      );
    } catch {
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
  }

  async readLoanContractObject(
    objectKey: string,
  ): Promise<{ body: Uint8Array; contentType: string }> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.contractBucket, Key: objectKey }),
      );
      if (!result.Body)
        throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
      return {
        body: await result.Body.transformToByteArray(),
        contentType: result.ContentType ?? 'application/pdf',
      };
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        '[MinIO/S3 Storage] Failed to read loan contract (Bucket: [redacted], Key: [redacted]):',
      );
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
  }

  async uploadLoanContractSignature(input: {
    body: Buffer;
    contractId: string;
    loanId: string;
    objectKey: string;
    signatureHash: string;
    version: number;
  }): Promise<{ contentType: string; fileSize: number; objectKey: string }> {
    if (!input.body.length || input.body.length > 2 * 1024 * 1024) {
      throw new AppException(ErrorCode.SIGNATURE_UPLOAD_FAILED);
    }
    try {
      await this.client.send(
        new PutObjectCommand({
          Body: input.body,
          Bucket: this.contractBucket,
          ContentLength: input.body.length,
          ContentType: 'image/png',
          Key: input.objectKey,
          Metadata: {
            contractid: input.contractId,
            loanid: input.loanId,
            signaturehash: input.signatureHash,
            version: String(input.version),
          },
        }),
      );
    } catch {
      this.logger.error(
        '[MinIO/S3 Storage] Failed to upload loan signature (Bucket: [redacted], Key: [redacted]):',
      );
      throw new AppException(ErrorCode.SIGNATURE_UPLOAD_FAILED);
    }
    return {
      contentType: 'image/png',
      fileSize: input.body.length,
      objectKey: input.objectKey,
    };
  }

  async uploadSmartCaSignedContract(input: {
    body: Buffer;
    contractId: string;
    documentHash: string;
    loanId: string;
    objectKey: string;
    providerTransactionId: string;
    version: number;
  }): Promise<{ contentType: string; fileSize: number; objectKey: string }> {
    if (!input.body.length || input.body.length > 15 * 1024 * 1024) {
      throw new AppException(ErrorCode.SIGNATURE_UPLOAD_FAILED);
    }
    try {
      await this.client.send(
        new PutObjectCommand({
          Body: input.body,
          Bucket: this.contractBucket,
          ContentLength: input.body.length,
          ContentType: 'application/pdf',
          Key: input.objectKey,
          Metadata: {
            contractid: input.contractId,
            documenthash: input.documentHash,
            loanid: input.loanId,
            providertransactionid: input.providerTransactionId,
            version: String(input.version),
          },
        }),
      );
      return {
        contentType: 'application/pdf',
        fileSize: input.body.length,
        objectKey: input.objectKey,
      };
    } catch {
      this.logger.error(
        '[MinIO/S3 Storage] Failed to upload SmartCA signed contract (Bucket: [redacted], Key: [redacted]):',
      );
      throw new AppException(ErrorCode.SIGNATURE_UPLOAD_FAILED);
    }
  }

  async readLoanContractSignature(
    objectKey: string,
  ): Promise<{ body: Uint8Array; contentType: string }> {
    try {
      const result = await this.client.send(
        new GetObjectCommand({ Bucket: this.contractBucket, Key: objectKey }),
      );
      if (!result.Body)
        throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
      return {
        body: await result.Body.transformToByteArray(),
        contentType: result.ContentType ?? 'image/png',
      };
    } catch (error) {
      if (error instanceof AppException) throw error;
      this.logger.error(
        '[MinIO/S3 Storage] Failed to read loan signature (Bucket: [redacted], Key: [redacted]):',
      );
      throw new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE);
    }
  }

  async deleteLoanContractSignature(objectKey: string): Promise<boolean> {
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.contractBucket, Key: objectKey }),
      );
      return true;
    } catch {
      this.logger.warn(
        '[MinIO/S3 Storage] Failed to delete loan signature (Bucket: [redacted], Key: [redacted]): [redacted]',
      );
      return false;
    }
  }

  private async ensurePrivateBucket(bucket: string): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch (error) {
      if (!this.isNotFound(error)) throw this.unavailableForBucket(bucket);
      try {
        await this.client.send(new CreateBucketCommand({ Bucket: bucket }));
      } catch (createError) {
        if (!this.isAlreadyOwned(createError)) {
          throw this.unavailableForBucket(bucket);
        }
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
    } catch {
      this.logger.error('[MinIO/S3 Storage] Failed to upload eKYC image');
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
      if (error instanceof AppException) throw error;
      this.logger.error(
        '[MinIO/S3 Storage] Failed to read private eKYC object',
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

  async listBucketsWithObjects(): Promise<StaffStorageBucketView[]> {
    let bucketNames: Array<{ name: string; creationDate: string | null }>;
    try {
      const response = await this.client.send(new ListBucketsCommand({}));
      bucketNames = (response.Buckets ?? [])
        .map((bucket) => ({
          creationDate: bucket.CreationDate
            ? bucket.CreationDate.toISOString()
            : null,
          name: bucket.Name,
        }))
        .filter(
          (bucket): bucket is { creationDate: string | null; name: string } =>
            Boolean(bucket.name),
        );
    } catch {
      this.logger.error('[MinIO/S3 Storage] Failed to list buckets:');
      throw this.unavailable();
    }

    return Promise.all(
      bucketNames.map(({ creationDate, name }) =>
        this.listBucketObjects(name).then((view) => ({
          ...view,
          creationDate,
        })),
      ),
    );
  }

  private async listBucketObjects(
    bucket: string,
  ): Promise<StaffStorageBucketView> {
    try {
      const entries: Array<{
        key: string;
        lastModified: string | null;
        sizeBytes: number;
      }> = [];
      let continuationToken: string | undefined;

      do {
        const response = await this.client.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            ContinuationToken: continuationToken,
          }),
        );
        for (const entry of response.Contents ?? []) {
          if (!entry.Key) continue;
          entries.push({
            key: entry.Key,
            lastModified: entry.LastModified
              ? entry.LastModified.toISOString()
              : null,
            sizeBytes: entry.Size ?? 0,
          });
        }
        const nextToken = response.IsTruncated
          ? response.NextContinuationToken
          : undefined;
        continuationToken =
          nextToken && nextToken !== continuationToken ? nextToken : undefined;
      } while (continuationToken);

      entries.sort(compareByLastModifiedDesc);

      const objects: StaffStorageObjectView[] = await Promise.all(
        entries.map(async (entry) => {
          const extension = entry.key.split('.').pop()?.toLowerCase() ?? '';
          return {
            isImage: IMAGE_KEY_EXTENSIONS.has(extension),
            key: entry.key,
            lastModified: entry.lastModified,
            sizeBytes: entry.sizeBytes,
            viewUrl: await this.createObjectReadUrl(bucket, entry.key),
          };
        }),
      );

      return {
        creationDate: null,
        name: bucket,
        objectCount: objects.length,
        objects,
        totalSizeBytes: objects.reduce(
          (total, object) => total + object.sizeBytes,
          0,
        ),
      };
    } catch {
      this.logger.error(
        '[MinIO/S3 Storage] Failed to list objects (Bucket: [redacted]):',
      );
      throw this.unavailable();
    }
  }

  private async createObjectReadUrl(
    bucket: string,
    key: string,
  ): Promise<string | null> {
    try {
      return await getSignedUrl(
        this.client,
        new GetObjectCommand({ Bucket: bucket, Key: key }),
        { expiresIn: this.signedUrlTtlSeconds },
      );
    } catch {
      return null;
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
      throw new AppException(ErrorCode.EKYC_FILE_INVALID);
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

  private unavailable(): AppException {
    return new AppException(ErrorCode.EKYC_STORAGE_UNAVAILABLE);
  }

  private unavailableForBucket(bucket: string): AppException {
    return bucket === this.contractBucket ||
      bucket === this.supportingDocumentBucket
      ? new AppException(ErrorCode.LOAN_DOCUMENT_UNAVAILABLE)
      : this.unavailable();
  }
}
