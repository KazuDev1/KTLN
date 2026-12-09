import {
  ListBucketsCommand,
  ListObjectsV2Command,
  S3Client,
} from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { ObjectStorageService } from './object-storage.service';

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(
    (_client: unknown, command: { input: { Bucket: string; Key: string } }) =>
      Promise.resolve(
        `https://signed.local/${command.input.Bucket}/${command.input.Key}`,
      ),
  ),
}));

describe('ObjectStorageService.listBucketsWithObjects', () => {
  const createConfig = (): ConfigService => {
    const values: Record<string, string | number> = {
      'storage.ekycBucket': 'ekyc-private',
      'storage.contractBucket': 'loan-contract-private',
      'storage.supportingDocumentBucket': 'loan-document-private',
      'storage.maxSupportingDocumentSizeBytes': 10 * 1024 * 1024,
      'storage.maxEkycFileSizeBytes': 10 * 1024 * 1024,
      'storage.signedUrlTtlSeconds': 300,
      'storage.accessKey': 'minioadmin',
      'storage.secretKey': 'minioadmin',
      'storage.endpoint': 'http://127.0.0.1:9005',
    };
    return {
      getOrThrow: (key: string) => values[key],
    } as unknown as ConfigService;
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('paginates all ListObjectsV2 pages and sorts objects descending by lastModified', async () => {
    const sendSpy = jest.spyOn(S3Client.prototype, 'send').mockImplementation(((
      command: unknown,
    ) => {
      if (command instanceof ListBucketsCommand) {
        return Promise.resolve({
          Buckets: [
            {
              Name: 'ekyc-private',
              CreationDate: new Date('2026-06-30T01:00:00.000Z'),
            },
          ],
        });
      }
      if (command instanceof ListObjectsV2Command) {
        if (!command.input.ContinuationToken) {
          return Promise.resolve({
            Contents: [
              {
                Key: 'ekyc/u1/s1/front-1.jpg',
                LastModified: new Date('2026-06-30T01:42:00.000Z'),
                Size: 100,
              },
              {
                Key: 'ekyc/u2/s1/unknown.jpg',
                LastModified: undefined,
                Size: 50,
              },
              {
                Key: 'ekyc/u3/s1/back-1.jpg',
                LastModified: new Date('2026-11-30T14:04:00.000Z'),
                Size: 200,
              },
            ],
            IsTruncated: true,
            NextContinuationToken: 'page-2',
          });
        }
        if (command.input.ContinuationToken === 'page-2') {
          return Promise.resolve({
            Contents: [
              {
                Key: 'ekyc/u4/s1/selfie-latest.jpg',
                LastModified: new Date('2026-12-08T06:15:00.000Z'),
                Size: 300,
              },
              {
                Key: 'ekyc/u3/s1/a-same-time.jpg',
                LastModified: new Date('2026-11-30T14:04:00.000Z'),
                Size: 150,
              },
            ],
            IsTruncated: false,
          });
        }
      }
      return Promise.reject(new Error('Unexpected S3 command'));
    }) as never);

    const service = new ObjectStorageService(createConfig());
    const [bucket] = await service.listBucketsWithObjects();

    expect(sendSpy).toHaveBeenCalledTimes(3);
    expect(bucket.objectCount).toBe(5);
    expect(bucket.totalSizeBytes).toBe(800);
    expect(bucket.objects.map((item) => item.key)).toEqual([
      'ekyc/u4/s1/selfie-latest.jpg',
      'ekyc/u3/s1/a-same-time.jpg',
      'ekyc/u3/s1/back-1.jpg',
      'ekyc/u1/s1/front-1.jpg',
      'ekyc/u2/s1/unknown.jpg',
    ]);
  });

  it('stops cleanly if S3 repeats the same continuation token', async () => {
    const sendSpy = jest.spyOn(S3Client.prototype, 'send').mockImplementation(((
      command: unknown,
    ) => {
      if (command instanceof ListBucketsCommand) {
        return Promise.resolve({ Buckets: [{ Name: 'ekyc-private' }] });
      }
      if (command instanceof ListObjectsV2Command) {
        return Promise.resolve({
          Contents: [
            {
              Key: 'ekyc/u1/s1/front.jpg',
              LastModified: new Date('2026-12-01T00:00:00.000Z'),
              Size: 10,
            },
          ],
          IsTruncated: true,
          NextContinuationToken: 'stuck-token',
        });
      }
      return Promise.reject(new Error('Unexpected S3 command'));
    }) as never);

    const service = new ObjectStorageService(createConfig());
    const [bucket] = await service.listBucketsWithObjects();

    expect(sendSpy).toHaveBeenCalledTimes(3);
    expect(bucket.objectCount).toBe(2);
  });
});
