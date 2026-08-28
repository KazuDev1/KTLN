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

  const profiles = await profileModel.find({}).lean().exec();
  console.log('All profiles:');
  console.dir(profiles, { depth: null });

  await app.close();
}

bootstrap();
