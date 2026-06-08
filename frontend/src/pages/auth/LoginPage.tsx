import { useMemo } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { AuthPanel } from '@/components/auth/AuthPanel';
import { useSessionContext } from '@/components/auth/SessionProvider';

export function LoginPage() {
  const { session, loading, error, signIn, signUp } = useSessionContext();
  const location = useLocation();
  const sessionMessage = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('reason') === 'session-expired' ? '登录状态已失效，请重新登录。' : '';
  }, [location.search]);

  if (session) {
    const params = new URLSearchParams(location.search);
    const next = params.get('next');

    if (next) {
      return <Navigate to={next} replace />;
    }

    return <Navigate to={session.user.role === 'platform_admin' ? '/platform' : session.user.role === 'merchant_admin' ? '/merchant' : '/'} replace />;
  }

  return <AuthPanel loading={loading} error={error || sessionMessage} onLogin={signIn} onRegister={signUp} />;
}
