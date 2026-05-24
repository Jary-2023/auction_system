import { render, waitFor } from '@testing-library/react';
import App from './App';

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({
    json: async () => [],
  });
});

afterEach(() => {
  jest.resetAllMocks();
});

test('renders without crashing', async () => {
  render(<App />);
  await waitFor(() => {
    expect(global.fetch).toHaveBeenCalledWith('/api/auctions');
  });
});
