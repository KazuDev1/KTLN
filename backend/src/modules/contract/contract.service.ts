import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Contract } from '@infra/database/schemas/database.schemas';

@Injectable()
export class ContractService {
  constructor(
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
  ) {}

  listForUser(userId: string) {
    return this.contracts.find({ userId }).sort({ createdAt: -1 }).exec();
  }
}
