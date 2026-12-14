import { formatFineractDate } from './fineract-date';

it('keeps local calendar dates for loan operations and UTC dates for charges', () => {
  expect(formatFineractDate(new Date(2024, 1, 29))).toBe('29 February 2024');
  expect(formatFineractDate(new Date(2024, 2, 1))).toBe('1 March 2024');
  expect(formatFineractDate(new Date('2024-03-01T00:00:00+07:00'), 'UTC')).toBe(
    '29 February 2024',
  );
});
