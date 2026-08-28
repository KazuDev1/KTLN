import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Model } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import { BorrowerProfile } from './modules/borrower/schemas/borrower-profile.schema';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const profileModel = app.get<Model<BorrowerProfile>>(
    getModelToken(BorrowerProfile.name),
  );

  const result = await profileModel.updateMany(
    {
      $or: [
        { creditScore: { $lt: 403 } },
        { creditScore: { $gt: 706 } },
        { creditScore: null },
      ],
    },
    {
      $set: { creditScore: 500 },
    },
  );

  console.log(
    `Migration completed. Modified ${result.modifiedCount} profiles.`,
  );
  await app.close();
}

bootstrap();
