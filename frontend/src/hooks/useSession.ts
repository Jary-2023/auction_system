import { useEffect, useState } from 'react';
import { connectSocket, disconnectSocket } from '@/lib/socket';
import { clearSession, readSession, writeSession } from '@/lib/session';
import { getMe, login, register } from '@/lib/api-client';
import type { SessionPayload } from '@/types/auth';

export function useSession() {
  const [session, setSession] = useState<SessionPayload | null>(() => readSession());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function signIn(payload: { username: string; password: string }) {
    setLoading(true);
    setError('');
    try {
      const result = await login(payload);
      writeSession(result);
      setSession(result);
      connectSocket();
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed');
      throw err;
    } finally {
      setLoading(false);
    }
  }

  async function signUp(payload: { username: string; password: string; displayName: string }) {
    setLoading(true);
    setError('');
    try {
      const result = await register(payload);
      writeSession(result);
      setSession(result);
      connectSocket();
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Register failed');
      throw err;
    } finally {
      setLoading(false);
    }
  }

  function signOut() {
    clearSession();
    disconnectSocket();
    setSession(null);
  }

  async function refreshSession() {
    const current = readSession();
    if (!current?.token) {
      setSession(null);
      return null;
    }

    const account = await getMe();
    const next = {
      ...current,
      user: {
        ...current.user,
        role: account.role,
      },
      account,
    };
    writeSession(next);
    setSession(next);
    return next;
  }

  useEffect(() => {
    if (session?.token) {
      connectSocket();
    }
  }, [session]);

  return { session, loading, error, signIn, signUp, signOut, refreshSession };
}
