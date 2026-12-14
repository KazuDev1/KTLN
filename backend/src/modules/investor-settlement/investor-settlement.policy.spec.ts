import {
  buildCurrentOwnershipSnapshot,
  ownershipSnapshotMatches,
  resolveInvestorVoteState,
  uniqueEligibleInvestorIds,
  votingSummary,
  investorSettlementCreateWindow,
} from './investor-settlement.policy';

describe('investor settlement ownership and consent policy', () => {
  it('aggregates 70/20/10 ownership, excludes the transferred seller and requires exact cents', () => {
    const snapshot = buildCurrentOwnershipSnapshot([
      { id: 'a1', investorId: 'a', status: 'ACTIVE', amount: 40 },
      { id: 'a2', investorId: 'a', status: 'ACTIVE', amount: 30 },
      { id: 'b', investorId: 'b', status: 'ACTIVE', amount: 20 },
      {
        id: 'seller',
        investorId: 'seller',
        status: 'ACTIVE',
        amount: 10,
        transferredPrincipal: 10,
      },
      { id: 'buyer', investorId: 'c', status: 'ACTIVE', amount: 10 },
    ]);
    const votes = [
      { investorId: 'a', decision: 'APPROVED' },
      { investorId: 'b', decision: 'APPROVED' },
    ];
    expect(votingSummary(snapshot, votes)).toMatchObject({
      approvedVotingPowerPercent: 90,
      unanimouslyApproved: false,
    });
    expect(votingSummary(snapshot, votes).investors[0]).toMatchObject({
      investmentIds: ['a1', 'a2'],
      votingPowerPercent: 70,
      outstandingOwnershipCents: '7000',
    });
    expect(
      resolveInvestorVoteState(
        [...votes, { investorId: 'c', decision: 'APPROVED' }],
        snapshot,
      ),
    ).toBe('WAITING_BORROWER');
    const odd = snapshot.map((row, i) => ({
      ...row,
      outstandingOwnershipCents: i === 3 ? '1' : '99999999999999999',
    }));
    expect(votingSummary(odd, votes).unanimouslyApproved).toBe(false);
    expect(
      votingSummary(odd, [...votes, { investorId: 'c', decision: 'APPROVED' }])
        .unanimouslyApproved,
    ).toBe(true);
  });
  it('snapshots only active positions with outstanding principal and sorts them deterministically', () => {
    const snapshot = buildCurrentOwnershipSnapshot([
      {
        id: 'position-z',
        investorId: 'investor-b',
        status: 'ACTIVE',
        amount: '25.00',
      },
      {
        id: 'position-pending',
        investorId: 'investor-a',
        status: 'PENDING',
        amount: '99.00',
      },
      {
        id: 'position-repaid',
        investorId: 'investor-c',
        status: 'CONFIRMED',
        amount: '10.00',
        principalReturned: '10.00',
      },
      {
        id: 'position-a2',
        investorId: 'investor-a',
        status: 'CONFIRMED',
        amount: '12.50',
        transferredPrincipal: '2.50',
      },
      {
        id: 'position-a1',
        investorId: 'investor-a',
        status: 'ACTIVE',
        amount: '8.00',
      },
    ]);

    expect(snapshot).toEqual([
      {
        investmentId: 'position-a1',
        investorId: 'investor-a',
        status: 'ACTIVE',
        outstandingOwnershipCents: '800',
      },
      {
        investmentId: 'position-a2',
        investorId: 'investor-a',
        status: 'CONFIRMED',
        outstandingOwnershipCents: '1000',
      },
      {
        investmentId: 'position-z',
        investorId: 'investor-b',
        status: 'ACTIVE',
        outstandingOwnershipCents: '2500',
      },
    ]);
    expect(uniqueEligibleInvestorIds(snapshot)).toEqual([
      'investor-a',
      'investor-b',
    ]);
  });

  it('requires unanimous approval and rejects the proposal as soon as any investor rejects', () => {
    const snapshot = buildCurrentOwnershipSnapshot(
      ['a', 'b'].map((id) => ({
        id,
        investorId: `investor-${id}`,
        status: 'ACTIVE',
        amount: 10,
      })),
    );
    const resolve = (voters: Array<{ investorId: string; decision: string }>) =>
      resolveInvestorVoteState(voters, snapshot);
    expect(resolve([])).toBe('INVESTOR_VOTING');
    expect(
      resolve([
        { investorId: 'investor-a', decision: 'APPROVED' },
        { investorId: 'investor-b', decision: 'PENDING' },
      ]),
    ).toBe('INVESTOR_VOTING');
    expect(
      resolve([
        { investorId: 'investor-a', decision: 'APPROVED' },
        { investorId: 'investor-b', decision: 'APPROVED' },
      ]),
    ).toBe('WAITING_BORROWER');
    expect(
      resolve([
        { investorId: 'investor-a', decision: 'APPROVED' },
        { investorId: 'investor-b', decision: 'REJECTED' },
        { investorId: 'investor-c', decision: 'PENDING' },
      ]),
    ).toBe('REJECTED_BY_INVESTORS');
  });

  it('treats reordered, timestamp-only snapshots as equal but detects ownership changes', () => {
    const frozen = [
      {
        investmentId: 'p2',
        investorId: 'b',
        status: 'ACTIVE',
        outstandingOwnershipCents: '200',
        snapshotAt: '2026-01-01T00:00:00.000Z',
      },
      {
        investmentId: 'p1',
        investorId: 'a',
        status: 'CONFIRMED',
        outstandingOwnershipCents: '100',
        snapshotAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const current = [
      {
        investmentId: 'p1',
        investorId: 'a',
        status: 'CONFIRMED',
        outstandingOwnershipCents: '100',
      },
      {
        investmentId: 'p2',
        investorId: 'b',
        status: 'ACTIVE',
        outstandingOwnershipCents: '200',
      },
    ];

    expect(ownershipSnapshotMatches(current, frozen)).toBe(true);
    expect(
      ownershipSnapshotMatches(current, [
        ...frozen.slice(0, 1),
        { ...frozen[1], outstandingOwnershipCents: '101' },
      ]),
    ).toBe(false);
  });
});

describe('original term create window', () => {
  const start = Date.parse('2026-01-01T00:00:00.000Z');
  const end = Date.parse('2027-01-01T00:00:00.000Z');
  const loan = {
    status: 'ACTIVE',
    actualDisbursementDate: new Date(start),
    originalTermSnapshot: {
      actualDisbursementAt: new Date(start).toISOString(),
      originalMaturityAt: new Date(end).toISOString(),
    },
  };
  it.each([0.00001, 25, 49.999, 50, 50.001, 75])(
    'checks the exact %s percent boundary',
    (percent) => {
      const window = investorSettlementCreateWindow(
        loan,
        new Date(start + ((end - start) * percent) / 100),
      );
      expect(window.canCreateRequest).toBe(percent < 50);
      if (percent >= 50)
        expect(window.reasonCode).toBe(
          'INVESTOR_SETTLEMENT_CREATE_WINDOW_EXPIRED',
        );
    },
  );
  it('ignores restructured maturity and refuses missing original evidence', () => {
    expect(
      investorSettlementCreateWindow(
        { ...loan, maturityDate: '2030-01-01' },
        new Date((start + end) / 2),
      ).canCreateRequest,
    ).toBe(false);
    expect(
      investorSettlementCreateWindow(
        { ...loan, originalTermSnapshot: null },
        new Date(start + 1),
      ).reasonCode,
    ).toBe('INVESTOR_SETTLEMENT_ORIGINAL_TERM_UNAVAILABLE');
  });
  it.each([
    { status: 'OVERDUE' },
    { defaultedAt: new Date() },
    { repaymentStatus: 'OVERDUE' },
  ])('blocks noneligible loans %j', (flags) => {
    expect(
      investorSettlementCreateWindow({ ...loan, ...flags }, new Date(start + 1))
        .canCreateRequest,
    ).toBe(false);
  });
});
