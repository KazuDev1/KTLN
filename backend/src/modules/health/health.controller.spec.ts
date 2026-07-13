import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';

describe('HealthController', () => {
  let healthController: HealthController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [HealthService],
    }).compile();

    healthController = app.get<HealthController>(HealthController);
  });

  it('should return health status', () => {
    const result = healthController.getHealth();

    expect(typeof result.environment).toBe('string');
    expect(result.service).toBe('backend');
    expect(result.status).toBe('ok');
    expect(typeof result.timestamp).toBe('string');
  });
});
