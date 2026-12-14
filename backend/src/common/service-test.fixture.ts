import { Provider, Type } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';

export async function createTestService<T extends object>(
  service: Type<T>,
  models: Record<string, unknown> = {},
  providers: Provider[] = [],
) {
  const module = await Test.createTestingModule({
    providers: [
      service,
      ...Object.entries(models).map(([name, useValue]) => ({
        provide: getModelToken(name),
        useValue,
      })),
      ...providers,
    ],
  })
    .useMocker(() => ({}))
    .compile();
  return module.get(service);
}
