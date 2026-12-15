import { HttpException } from '@nestjs/common';
import express, { type ErrorRequestHandler } from 'express';
import request from 'supertest';
import { requestBodyParser } from './request-body-parser';

describe('request size by operation', () => {
  const app = express();
  app.use(requestBodyParser());
  app.use((_req, res) => res.sendStatus(200));
  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    res.sendStatus(error instanceof HttpException ? error.getStatus() : 500);
  };
  app.use(errors);
  const large = 'a'.repeat(300_000);
  const selfie = '/api/v1/ekyc/selfie/base64';
  const attachment =
    '/api/v1/borrower/loans/loan-1/supporting-documents/base64';

  it('parses normal bodies and rejects malformed JSON', async () => {
    await request(app)
      .post('/api/v1/auth/login')
      .send({ data: 'ok' })
      .expect(200);
    await request(app)
      .post('/api/v1/auth/login')
      .type('json')
      .send('{')
      .expect(400);
  });

  it('restricts large bodies to the intended POST routes and JSON content type', async () => {
    await request(app)
      .post('/api/v1/auth/login')
      .send({ data: large })
      .expect(413);
    await request(app)
      .post(selfie + '/extra')
      .send({ images: [large] })
      .expect(413);
    await request(app)
      .put(selfie)
      .send({ images: [large] })
      .expect(413);
    await request(app)
      .post(selfie)
      .type('form')
      .send({ data: 'a'.repeat(70_000) })
      .expect(413);
    await request(app)
      .post(attachment)
      .attach('file', Buffer.alloc(300_000), 'sample.png')
      .expect(200);
  });

  it('accepts the three selfie frames and caps the total request', async () => {
    await request(app)
      .post(selfie)
      .send({ images: Array(3).fill('a'.repeat(3_000_000)) })
      .expect(200);
    await request(app)
      .post(selfie)
      .send({ images: Array(3).fill('a'.repeat(3_010_000)) })
      .expect(413);
  });

  it('keeps the mobile 10 MiB Base64 file fallback working', async () => {
    const contentBase64 = Buffer.alloc(10 * 1024 * 1024).toString('base64');
    await request(app)
      .post(attachment)
      .send({
        contentBase64,
        fileName: 'file.pdf',
        mimeType: 'application/pdf',
      })
      .expect(200);
    await request(app)
      .post('/api/v1/ekyc/documents/front/base64')
      .send({ image: contentBase64, mimeType: 'image/jpeg' })
      .expect(200);
    await request(app)
      .post('/api/v1/ekyc/documents/back/base64')
      .send({ image: contentBase64 + large })
      .expect(413);
  });

  it.each([
    'borrower/loans/l1/application-contract/sign',
    'borrower/loans/l1/contract/sign',
    'investor/loans/l1/investments',
    'investor/investments',
  ])('accepts handwritten signatures on %s', async (path) => {
    await request(app)
      .post('/api/v1/' + path)
      .send({ signatureData: large })
      .expect(200);
    await request(app)
      .post('/api/v1/' + path)
      .send({ signatureData: large.repeat(11) })
      .expect(413);
  });
});
