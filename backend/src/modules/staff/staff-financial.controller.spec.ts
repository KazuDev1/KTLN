import { PERMISSIONS_KEY } from '@common/decorators/permissions.decorator';
import { STAFF_ONLY_KEY } from '@common/decorators/staff-only.decorator';
import { Permission } from '@common/constants/permission.constant';
import type { FineractService } from '@modules/fineract/fineract.service';
import type { FineractLoanProduct } from '@integrations/integration.types';
import { StaffFinancialController } from './staff-financial.controller';

describe('StaffFinancialController', () => {
  it('is staff-only and requires financial read permission', () => {
    expect(Reflect.getMetadata(STAFF_ONLY_KEY, StaffFinancialController)).toBe(
      true,
    );
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, StaffFinancialController),
    ).toEqual([Permission.FINANCIAL_DATA_READ]);
  });

  it('lists and maps Fineract loan products with pagination', async () => {
    const sampleProduct: FineractLoanProduct = {
      id: 1,
      name: 'Vay tiêu dùng P2P',
      shortName: 'VTDP',
      description: 'Sản phẩm vay tiêu dùng',
      currency: { code: 'VND', name: 'Vietnamese Dong', decimalPlaces: 0 },
      principal: 50_000_000,
      minPrincipal: 5_000_000,
      maxPrincipal: 200_000_000,
      numberOfRepayments: 12,
      minNumberOfRepayments: 3,
      maxNumberOfRepayments: 36,
      repaymentEvery: 1,
      repaymentFrequencyType: {
        id: 2,
        code: 'repaymentFrequency.periodFrequencyType.months',
        value: 'Months',
      },
      interestRatePerPeriod: 12,
      minInterestRatePerPeriod: 8,
      maxInterestRatePerPeriod: 20,
      interestRateFrequencyType: {
        id: 3,
        code: 'interestRateFrequency.periodFrequencyType.years',
        value: 'Per year',
      },
      interestCalculationPeriodType: {
        id: 1,
        code: 'interestCalculationPeriodType.same.as.repayment.period',
        value: 'Same as repayment period',
      },
      amortizationType: {
        id: 1,
        code: 'amortizationType.equal.installments',
        value: 'Equal installments',
      },
      interestType: {
        id: 0,
        code: 'interestType.declining.balance',
        value: 'Declining Balance',
      },
      charges: [
        {
          id: 10,
          name: 'Phí nền tảng',
          amountOrPercentage: 2,
          penalty: false,
          chargeTimeType: { value: 'Disbursement' },
          chargeCalculationType: { value: '% Amount' },
        },
      ],
      status: 'loanProduct.active',
    };
    const fineract = {
      listLoanProducts: jest.fn().mockResolvedValue([sampleProduct]),
      listSavingsAccounts: jest.fn().mockResolvedValue([]),
    } as unknown as FineractService;

    const controller = new StaffFinancialController(fineract);
    const result = await controller.listLoanProducts({ page: 1, size: 20 });

    expect(fineract.listLoanProducts).toHaveBeenCalledTimes(1);
    expect(result.pagination).toEqual({
      page: 1,
      size: 20,
      total: 1,
      totalPages: 1,
    });
    expect(result.data).toEqual([
      {
        id: 1,
        name: 'Vay tiêu dùng P2P',
        shortName: 'VTDP',
        description: 'Sản phẩm vay tiêu dùng',
        currencyCode: 'VND',
        principal: 50_000_000,
        minPrincipal: 5_000_000,
        maxPrincipal: 200_000_000,
        numberOfRepayments: 12,
        minNumberOfRepayments: 3,
        maxNumberOfRepayments: 36,
        repaymentEvery: 1,
        repaymentFrequency: 'Months',
        interestRatePerPeriod: 12,
        minInterestRatePerPeriod: 8,
        maxInterestRatePerPeriod: 20,
        interestRateFrequency: 'Per year',
        amortizationType: 'Equal installments',
        interestType: 'Declining Balance',
        interestCalculationPeriodType: 'Same as repayment period',
        charges: [
          {
            id: 10,
            name: 'Phí nền tảng',
            amount: 2,
            penalty: false,
            chargeTimeType: 'Disbursement',
            chargeCalculationType: '% Amount',
          },
        ],
        status: 'loanProduct.active',
      },
    ]);
  });
});
