import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DatabaseModule } from '@infra/database/database.module';
import { Investment, InvestmentSchema } from './schemas/investment.schema';
import { AuthModule } from '@modules/auth/auth.module';
import { LoanModule } from '@modules/loan/loan.module';
import { InvestmentController } from './investment.controller';
import { InvestmentService } from './investment.service';

@Module({
  controllers: [InvestmentController],
  exports: [InvestmentService],
  imports: [
    AuthModule,
    DatabaseModule,
    LoanModule,
    MongooseModule.forFeature([
      { name: Investment.name, schema: InvestmentSchema },
    ]),
  ],
  providers: [InvestmentService],
})
export class InvestmentModule {}
