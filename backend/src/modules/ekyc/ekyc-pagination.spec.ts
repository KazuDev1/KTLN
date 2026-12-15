import { createTestService } from '@common/service-test.fixture';
import { EkycService } from './ekyc.service';

it('returns the last of 201 profiles without leaking unselected fields', async () => {
  const rows = Array.from({ length: 201 }, (_, n) => ({
    id: String(n),
    fullName: 'A.B',
    privateValue: 'hidden',
  }));
  let start = 0,
    size = 0;
  const query = {
    select: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    skip(n: number) {
      start = n;
      return this;
    },
    limit(n: number) {
      size = n;
      return this;
    },
    exec: async () => rows.slice(start, start + size),
  };
  const profiles = {
    find: jest.fn(() => query),
    countDocuments: () => ({ exec: async () => rows.length }),
  };
  const service: EkycService = await createTestService(EkycService, {
    EkycProfile: profiles,
  });
  const page = await service.adminList('SUBMITTED', '21', '10', 'A.B');
  if (Array.isArray(page)) throw Error('missing pagination');
  expect(page.total).toBe(201);
  expect(page.items).toHaveLength(1);
  expect(page.items[0].id).toBe('200');
  expect(page.items[0]).not.toHaveProperty('privateValue');
  expect(profiles.find).toHaveBeenCalledWith(
    expect.objectContaining({
      $or: [{ fullName: /A\.B/i }, { citizenIdMasked: /A\.B/i }],
    }),
  );
  expect(await service.adminList()).toHaveLength(200);
  await expect(service.adminList(undefined, '0', '201')).rejects.toThrow();
});
