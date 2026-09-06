import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { FineractModule } from '@modules/fineract/fineract.module';
import { FinancialMovementService } from './financial-movement.service';
import {
  FinancialMovement,
  FinancialMovementSchema,
} from './schemas/financial-movement.schema';

@Module({
  exports: [FinancialMovementService],
  imports: [
    FineractModule,
    MongooseModule.forFeature([
      { name: FinancialMovement.name, schema: FinancialMovementSchema },
    ]),
  ],
  providers: [FinancialMovementService],
})
export class FinancialMovementModule {}
