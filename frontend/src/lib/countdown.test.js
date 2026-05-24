import { formatRemaining, getRemainingMs } from './countdown';

test('formats remaining time into mm:ss', () => {
  expect(formatRemaining(65000)).toBe('01:05');
});

test('calculates client countdown from server drift', () => {
  const now = Date.now();
  jest.spyOn(Date, 'now').mockReturnValue(now + 1000);
  expect(getRemainingMs(new Date(now + 5000).toISOString(), now, 5000)).toBe(4000);
  Date.now.mockRestore();
});
