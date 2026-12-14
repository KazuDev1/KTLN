import { investorAcceptanceHash } from './investor-acceptance-hash';

it('retains the original digest with and without a signature', () => {
  const position = {
    amount: 42000,
    investorId: 'I',
    loanId: 'L',
    id: 'P',
  } as any;
  const offer = { documentHash: 'H', id: 'O', version: 2 } as any;
  expect(investorAcceptanceHash(position, offer, new Date(0))).toBe(
    '2f66caa51734ab31c75d6b2396768e3cc193ff9006c4ab4e96fbdbd156bbb7e3',
  );
  expect(investorAcceptanceHash(position, offer, new Date(0), 'abc')).toBe(
    '175a77835dc93983515957ef331bcc68dcd41bee4b84778c1a2f3ade4e89f420',
  );
});
