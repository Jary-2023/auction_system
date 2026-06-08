import { createContext, useContext } from 'react';
import type { SessionPayload } from '@/types/auth';
import { useSession as useSessionState } from '@/hooks/useSession';

interface SessionContextValue {
  session: SessionPayload | null;
  loading: boolean;
  error: string;
  signIn: ReturnType<typeof useSessionState>['signIn'];
  signUp: ReturnType<typeof useSessionState>['signUp'];
  signOut: ReturnType<typeof useSessionState>['signOut'];
  refreshSession: ReturnType<typeof useSessionState>['refreshSession'];
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const value = useSessionState();
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSessionContext() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('SessionProvider is missing');
  }
  return context;
}
