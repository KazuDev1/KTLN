import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { json, urlencoded, type RequestHandler } from 'express';

// Base64 expands every three input bytes to four JSON characters. Keep a
// small allowance for the file name, MIME type and the rest of the DTO.
const metadataBytes = 16 * 1024;
const upload = (characters: number) =>
  json({ limit: characters + metadataBytes });

export function requestBodyParser(
  maxDocumentBytes = 10 * 1024 * 1024,
): RequestHandler {
  if (!Number.isSafeInteger(maxDocumentBytes) || maxDocumentBytes <= 0) {
    throw new Error('Invalid supporting document size limit');
  }
  const normal = json({ limit: '256kb' });
  const form = urlencoded({
    extended: true,
    limit: '64kb',
    parameterLimit: 200,
  });
  const routes: [RegExp, RequestHandler][] = [
    [
      /^\/api\/v1\/ekyc\/documents\/(front|back)\/base64\/?$/i,
      upload(14_000_000),
    ],
    [/^\/api\/v1\/ekyc\/selfie\/base64\/?$/i, upload(3 * 3_000_000)],
    [
      /^\/api\/v1\/borrower\/loans\/[^/]+\/supporting-documents\/base64\/?$/i,
      upload(4 * Math.ceil(maxDocumentBytes / 3)),
    ],
    [
      /^\/api\/v1\/borrower\/loans\/[^/]+\/(application-)?contract\/sign\/?$/i,
      upload(3_000_000),
    ],
    [
      /^\/api\/v1\/investor\/(loans\/[^/]+\/)?investments\/?$/i,
      upload(3_000_000),
    ],
  ];

  return (req, res, next) => {
    const special =
      req.method === 'POST' && routes.find(([path]) => path.test(req.path));
    const parse = req.is('application/x-www-form-urlencoded')
      ? form
      : special
        ? special[1]
        : normal;
    parse(req, res, (error?: unknown) => {
      const failure = error as { status?: number; type?: string } | undefined;
      if (failure?.status === 413) return next(new PayloadTooLargeException());
      if (failure?.type === 'entity.parse.failed')
        return next(new BadRequestException());
      next(error);
    });
  };
}
