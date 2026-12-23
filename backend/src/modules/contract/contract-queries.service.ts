import { signingView, type SigningSource } from './signing-view';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, type PipelineStage } from 'mongoose';
import type { ContractStaffQueryDto } from './dto/contract-staff-query.dto';
import { Contract } from './schemas/contract.schema';

type StaffContractRow = SigningSource &
  Pick<
    Contract,
    | 'userId'
    | 'type'
    | 'scope'
    | 'signatureMethod'
    | 'smartCaTransactionId'
    | 'smartCaProviderTransactionId'
    | 'smartCaCertificateStatus'
    | 'documentSizeBytes'
  > & {
    borrowerName?: string;
    borrowerEmail?: string;
    loanStatus?: string;
    canViewSignedPdf: boolean;
    createdAt: Date;
  };

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
@Injectable()
export class ContractQueriesService {
  constructor(
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
  ) {}

  async listForStaff(query: ContractStaffQueryDto) {
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const match: Record<string, unknown> = {};
    if (query.signingStatus) match.signingStatus = query.signingStatus;
    if (query.status) match.status = query.status;
    if (query.type) match.type = query.type;
    if (query.scope) match.scope = query.scope;
    if (query.loanId) match.loanId = query.loanId;
    if (query.fromDate || query.toDate) {
      const createdAt: Record<string, Date> = {};
      if (query.fromDate) createdAt.$gte = new Date(query.fromDate);
      if (query.toDate) {
        const to = new Date(query.toDate);
        to.setUTCHours(23, 59, 59, 999);
        createdAt.$lte = to;
      }
      match.createdAt = createdAt;
    }
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      match.$or = [
        { userId: pattern },
        { loanId: pattern },
        { id: pattern },
        { smartCaTransactionId: pattern },
      ];
    }

    const pipeline: PipelineStage[] = [
      { $match: match },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: 'id',
          as: 'borrower',
        },
      },
      {
        $lookup: {
          from: 'loans',
          localField: 'loanId',
          foreignField: 'id',
          as: 'loan',
        },
      },
      {
        $set: {
          borrower: { $arrayElemAt: ['$borrower', 0] },
          loan: { $arrayElemAt: ['$loan', 0] },
        },
      },
      {
        $project: {
          _id: 0,
          id: 1,
          userId: 1,
          borrowerName: '$borrower.fullName',
          borrowerEmail: '$borrower.email',
          loanId: 1,
          loanStatus: '$loan.status',
          type: 1,
          scope: 1,
          version: 1,
          status: 1,
          signatureMethod: {
            $ifNull: [
              '$signatureMethod',
              '$borrowerAcceptance.signatureMethod',
            ],
          },
          smartCaTransactionId: 1,
          smartCaProviderTransactionId: 1,
          smartCaCertificateStatus: 1,
          documentHash: 1,
          receiptHash: 1,
          documentSizeBytes: 1,
          canViewSignedPdf: {
            $and: [
              { $eq: ['$status', 'ACTIVE'] },
              {
                $or: [
                  {
                    $and: [
                      { $eq: ['$scope', 'APPLICATION'] },
                      { $ne: [{ $ifNull: ['$signedAt', null] }, null] },
                      {
                        $or: [
                          {
                            $and: [
                              { $eq: ['$signatureMethod', 'HANDWRITTEN'] },
                              {
                                $ne: [
                                  { $ifNull: ['$signatureObjectKey', ''] },
                                  '',
                                ],
                              },
                            ],
                          },
                          {
                            $and: [
                              { $eq: ['$signatureMethod', 'SMART_CA'] },
                              {
                                $ne: [
                                  { $ifNull: ['$smartCaTransactionId', ''] },
                                  '',
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                  {
                    $and: [
                      { $eq: ['$scope', 'FUNDED'] },
                      {
                        $ne: [
                          { $ifNull: ['$finalizedAt', '$signedAt', null] },
                          null,
                        ],
                      },
                      { $ne: [{ $ifNull: ['$documentObjectKey', ''] }, ''] },
                      { $eq: ['$documentMimeType', 'application/pdf'] },
                    ],
                  },
                ],
              },
            ],
          },
          generatedAt: 1,
          flowVersion: 1,
          referenceCode: 1,
          signers: 1,
          signingStatus: 1,
          deadlineAt: 1,
          cancelledAt: 1,
          termsSnapshot: 1,
          createdAt: 1,
        },
      },
      { $sort: { createdAt: -1 } },
      { $skip: (page - 1) * limit },
      { $limit: limit },
    ];

    const [items, totalDocuments, statusBreakdown, signedCount] =
      await Promise.all([
        this.contracts.aggregate<StaffContractRow>(pipeline).exec(),
        this.contracts.countDocuments(match).exec(),
        this.contracts
          .aggregate<{ _id: string; count: number }>([
            { $match: match },
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ])
          .exec(),
        this.contracts
          .countDocuments({
            $and: [
              match,
              { status: 'ACTIVE' },
              {
                $or: [
                  { signedAt: { $ne: null } },
                  { scope: 'FUNDED', finalizedAt: { $ne: null } },
                ],
              },
            ],
          })
          .exec(),
      ]);

    const total = totalDocuments ?? 0;
    return {
      items: items.map(({ signers, termsSnapshot, ...rest }) => {
        const signing = signingView({ ...rest, signers, termsSnapshot });
        return {
          ...rest,
          signing,
          canViewSignedPdf: !!signing || rest.canViewSignedPdf,
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      summary: {
        signedCount,
        statusBreakdown: Object.fromEntries(
          statusBreakdown.map((row) => [row._id, row.count]),
        ),
      },
    };
  }
}
