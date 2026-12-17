import { ClientSession, Model } from 'mongoose';
import {
  decimalToScaledInteger,
  scaledIntegerToDecimal,
} from '@common/utils/decimal.util';
import { AutoInvestConfig } from './schemas/auto-invest-config.schema';

/** Atomically releases activePrincipal when an Auto-Invest funding position is refunded. */
export async function releaseAutoInvestRefundExposure(
  configs: Model<AutoInvestConfig> | undefined,
  investment: {
    id: string;
    autoInvestConfigId?: string | null;
    amount: unknown;
  },
  session?: ClientSession,
) {
  if (!configs || !investment.autoInvestConfigId) return;
  const key = `INVESTMENT_REFUND:${investment.id}`;
  const amountCents = decimalToScaledInteger(investment.amount as any);
  if (amountCents <= 0n) return;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const query = configs.findOne({
      id: investment.autoInvestConfigId,
    });
    if (session) query.session(session);
    const config = await query.exec();
    if (!config || config.refundExposureAppliedKeys?.includes(key)) return;

    const currentCents = decimalToScaledInteger(config.activePrincipal);
    const nextCents =
      currentCents > amountCents ? currentCents - amountCents : 0n;
    const result = await configs
      .updateOne(
        {
          id: config.id,
          activePrincipal: config.activePrincipal,
          refundExposureAppliedKeys: { $ne: key },
        },
        {
          $set: { activePrincipal: scaledIntegerToDecimal(nextCents) },
          $addToSet: { refundExposureAppliedKeys: key },
        },
        session ? { session } : undefined,
      )
      .exec();
    if (result.modifiedCount) return;
  }
}
