import { Injectable } from '@nestjs/common';

export interface HealthStatus {
  environment: string;
  service: string;
  status: 'ok';
  timestamp: string;
}

@Injectable()
export class HealthService {
  getHealth(): HealthStatus {
    return {
      environment: process.env.NODE_ENV ?? 'development',
      service: 'backend',
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }
}
