import { Navigate } from 'react-router-dom';
import { useSessionContext } from './SessionProvider';

interface AuthGuardProps {
  children: React.ReactNode;
  role?: 'user' | 'merchant_admin' | 'platform_admin';
}

export function AuthGuard({ children, role }: AuthGuardProps) {
  const { session } = useSessionContext();

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  if (role && session.user.role !== role) {
    return <Navigate to={session.user.role === 'platform_admin' ? '/platform' : session.user.role === 'merchant_admin' ? '/merchant' : '/'} replace />;
  }

  return <>{children}</>;
}
