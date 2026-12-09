import { InvestmentService } from './investment.service';
describe('staff funding retry guards', () => {
  function setup(
    investmentStatus: string,
    loanStatus: string,
    options?: { fundingState?: string; refundState?: string },
  ) {
    const requeue = jest.fn(); const createPending = jest.fn();
    const service = Object.assign(Object.create(InvestmentService.prototype) as object, {
      investments: {
        findOne: () => ({
          exec: async () => ({
            id: 'investment-1',
            loanId: 'loan-1',
            status: investmentStatus,
            fundingState: options?.fundingState ?? 'CONFIRMED',
            refundState: options?.refundState ?? 'NONE',
            fundingIdempotencyKey: 'key-1',
            sourceSavingsAccountId: 'savings-1',
          }),
        }),
      },
      loans: { findOne: () => ({ exec: async () => ({ id: 'loan-1', status: loanStatus }) }) },
      financialMovements: { createPending }, requeueFailedFunding: requeue,
    }) as unknown as InvestmentService;
    return { service, requeue, createPending };
  }
  it.each(['CANCELLED', 'TRANSFERRED'])('does not retry a %s position', async (status) => {
    const { service, requeue, createPending } = setup(status, 'FUNDING');
    await expect(service.retryFunding('investment-1', 'staff-1')).rejects.toThrow();
    expect(requeue).not.toHaveBeenCalled(); expect(createPending).not.toHaveBeenCalled();
  });
  it.each(['STOPPED', 'COMPLETED'])('does not requeue failed funding on a %s loan', async (status) => {
    const { service, requeue, createPending } = setup('CANCELLED', status, { fundingState: 'FAILED' });
    await expect(service.retryFunding('investment-1', 'staff-1')).rejects.toThrow();
    expect(requeue).not.toHaveBeenCalled(); expect(createPending).not.toHaveBeenCalled();
  });
  it('keeps confirmed-funding retries idempotent after loan activation', async () => {
    const { service, createPending } = setup('CONFIRMED', 'ACTIVE', { fundingState: 'CONFIRMED' });
    await expect(service.retryFunding('investment-1', 'staff-1')).resolves.toMatchObject({ status: 'CONFIRMED' });
    expect(createPending).not.toHaveBeenCalled();
  });
});
