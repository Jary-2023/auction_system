import { render, screen } from '@testing-library/react';
import App from './App';

jest.mock('./hooks/useSession', () => ({
  useSession: () => ({
    session: null,
    loading: false,
    error: '',
    signIn: jest.fn(),
    signOut: jest.fn(),
  }),
}));

test('renders login entry when there is no session', () => {
  render(<App />);
  expect(screen.getByText(/登录演示系统/i)).toBeInTheDocument();
});
