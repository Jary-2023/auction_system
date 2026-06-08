import type { SessionPayload } from '@/types/auth';

const STORAGE_KEY = 'live-auction-session';

export function readSession(): SessionPayload | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as SessionPayload;
  } catch {
    return null;
  }
}

export function writeSession(session: SessionPayload) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(STORAGE_KEY);
}
