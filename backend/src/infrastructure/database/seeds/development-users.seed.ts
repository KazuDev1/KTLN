import { Model } from 'mongoose';
import type { PasswordHasher } from '@common/utils/password-hasher.interface';
import {
  BorrowerProfile,
  InvestorProfile,
  P2pDevelopmentCredential,
  P2pUser,
} from '../schemas/database.schemas';

export type DevelopmentUserSeedConfig = {
  adminEmail: string;
  adminPassword: string;
  borrowerEmail: string;
  borrowerPassword: string;
  investorEmail: string;
  investorPassword: string;
};

export type DevelopmentUserSeedModels = {
  borrowerProfiles: Model<BorrowerProfile>;
  credentials: Model<P2pDevelopmentCredential>;
  investorProfiles: Model<InvestorProfile>;
  users: Model<P2pUser>;
};

type DevelopmentUser = {
  email: string;
  fullName: string;
  password: string;
  phoneNumber: string;
  role: 'ADMIN' | 'BORROWER' | 'INVESTOR';
  username: string;
};

export async function seedDevelopmentUsers(
  models: DevelopmentUserSeedModels,
  passwordHasher: PasswordHasher,
  config: DevelopmentUserSeedConfig,
): Promise<{ createdOrUpdated: number }> {
  const users: DevelopmentUser[] = [
    {
      email: config.adminEmail,
      fullName: 'Fusion Dream Admin',
      password: config.adminPassword,
      phoneNumber: '+84900000001',
      role: 'ADMIN',
      username: 'admin',
    },
    {
      email: config.borrowerEmail,
      fullName: 'Nguyễn Văn Người Vay',
      password: config.borrowerPassword,
      phoneNumber: '+84900000002',
      role: 'BORROWER',
      username: 'borrower',
    },
    {
      email: config.investorEmail,
      fullName: 'Trần Thị Nhà Đầu Tư',
      password: config.investorPassword,
      phoneNumber: '+84900000003',
      role: 'INVESTOR',
      username: 'investor',
    },
  ];

  for (const definition of users) {
    const existing = await models.users
      .findOne({
        $or: [
          { email: definition.email.toLowerCase() },
          { phoneNumber: definition.phoneNumber },
        ],
      })
      .exec();
    const user = existing
      ? await models.users
          .findOneAndUpdate(
            { id: existing.id },
            {
              $set: {
                email: definition.email.toLowerCase(),
                emailVerified: true,
                enabled: true,
                ekycStatus: 'NOT_STARTED',
                fullName: definition.fullName,
                phoneNumber: definition.phoneNumber,
                phoneVerified: true,
                primaryRole: definition.role,
                roles: [definition.role],
                status: 'ACTIVE',
                username: definition.username,
              },
            },
            { returnDocument: 'after', runValidators: true },
          )
          .orFail()
          .exec()
      : await models.users.create({
          email: definition.email.toLowerCase(),
          emailVerified: true,
          enabled: true,
          ekycStatus: 'NOT_STARTED',
          fullName: definition.fullName,
          phoneNumber: definition.phoneNumber,
          phoneVerified: true,
          primaryRole: definition.role,
          roles: [definition.role],
          status: 'ACTIVE',
          username: definition.username,
        });

    await models.credentials.updateOne(
      { userId: user.id },
      {
        $set: { passwordHash: await passwordHasher.hash(definition.password) },
      },
      { runValidators: true, upsert: true },
    );

    if (definition.role === 'BORROWER') {
      await models.borrowerProfiles.updateOne(
        { userId: user.id },
        { $setOnInsert: { userId: user.id } },
        { runValidators: true, upsert: true },
      );
    }
    if (definition.role === 'INVESTOR') {
      await models.investorProfiles.updateOne(
        { userId: user.id },
        { $setOnInsert: { userId: user.id } },
        { runValidators: true, upsert: true },
      );
    }
  }

  return { createdOrUpdated: users.length };
}
