import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { StaffGlobalSearchDto } from './dto/staff-global-search.dto';

const RESULT_LIMIT = 5;

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const VIETNAMESE_NAME_CHARACTERS: Record<string, string> = {
  a: 'aàáạảãâầấậẩẫăằắặẳẵ',
  e: 'eèéẹẻẽêềếệểễ',
  i: 'iìíịỉĩ',
  o: 'oòóọỏõôồốộổỗơờớợởỡ',
  u: 'uùúụủũưừứựửữ',
  y: 'yỳýỵỷỹ',
  d: 'dđ',
};

function buildNamePrefixRegex(value: string) {
  const pattern = [...value]
    .map((character) => {
      const variants = VIETNAMESE_NAME_CHARACTERS[character.toLowerCase()];
      if (!variants) return escapeRegex(character);
      return `[${variants}]`;
    })
    .join('');

  return new RegExp(`^${pattern}`, 'i');
}

@Injectable()
export class StaffGlobalSearchService {
  constructor(
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
  ) {}

  async search(query: StaffGlobalSearchDto) {
    const normalizedQuery = query.q.trim();
    const prefix = new RegExp(`^${escapeRegex(normalizedQuery)}`, 'i');
    const namePrefix = buildNamePrefixRegex(normalizedQuery);
    const matchingBorrowers = await this.users
      .find({
        $and: [
          { $or: [{ roles: 'BORROWER' }, { primaryRole: 'BORROWER' }] },
          { fullName: namePrefix },
        ],
      })
      .select('id')
      .limit(RESULT_LIMIT * 20)
      .lean()
      .exec();
    const borrowerIds = matchingBorrowers.map((user) => user.id);

    const [borrowers, loans, transactions] = await Promise.all([
      this.users
        .find({
          $and: [
            { $or: [{ roles: 'BORROWER' }, { primaryRole: 'BORROWER' }] },
            {
              $or: [
                { id: prefix },
                { fullName: namePrefix },
                { email: prefix },
                { phoneNumber: prefix },
              ],
            },
          ],
        })
        .select('id fullName email')
        .sort({ createdAt: -1, _id: -1 })
        .limit(RESULT_LIMIT)
        .lean()
        .exec(),
      this.loans
        .find({
          $or: [
            { id: prefix },
            { referenceCode: prefix },
            ...(borrowerIds.length ? [{ borrowerId: { $in: borrowerIds } }] : []),
          ],
        })
        .select('id referenceCode borrowerId status')
        .sort({ createdAt: -1, _id: -1 })
        .limit(RESULT_LIMIT)
        .lean()
        .exec(),
      this.payments
        .find({
          $or: [
            { id: prefix },
            { referenceCode: prefix },
            { loanId: prefix },
          ],
        })
        .select('id referenceCode loanId type status')
        .sort({ createdAt: -1, _id: -1 })
        .limit(RESULT_LIMIT)
        .lean()
        .exec(),
    ]);

    const loanBorrowerIds = [...new Set(loans.map((loan) => loan.borrowerId))];
    const loanBorrowers = loanBorrowerIds.length
      ? await this.users
          .find({ id: { $in: loanBorrowerIds } })
          .select('id fullName')
          .lean()
          .exec()
      : [];
    const names = new Map(
      loanBorrowers.map((borrower) => [borrower.id, borrower.fullName]),
    );

    return {
      borrowers: borrowers.map((borrower) => ({
        id: borrower.id,
        name: borrower.fullName,
        email: borrower.email ?? null,
      })),
      loans: loans.map((loan) => ({
        id: loan.id,
        reference: loan.referenceCode ?? loan.id,
        borrowerName: names.get(loan.borrowerId) ?? loan.borrowerId,
        status: loan.status,
      })),
      transactions: transactions.map((payment) => ({
        id: payment.id,
        reference: payment.referenceCode ?? payment.id,
        loanId: payment.loanId ?? null,
        type: payment.type,
        status: payment.status,
      })),
    };
  }
}
