const React = require('react');
const { login } = require('../lib/api');
const { readSession, writeSession, clearSession } = require('../lib/session');
const { connectSocket, disconnectSocket } = require('../lib/socket');

function useSession() {
  const [session, setSession] = React.useState(() => readSession());
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState('');

  const signIn = React.useCallback(async ({ username, role }) => {
    setLoading(true);
    setError('');
    try {
      const result = await login({ username, role });
      writeSession(result);
      setSession(result);
      connectSocket();
      return result;
    } catch (err) {
      setError(err.message || '登录失败');
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  const signOut = React.useCallback(() => {
    clearSession();
    disconnectSocket();
    setSession(null);
  }, []);

  React.useEffect(() => {
    if (session?.token) {
      connectSocket();
    }
  }, [session]);

  return {
    session,
    loading,
    error,
    signIn,
    signOut,
  };
}

module.exports = { useSession };
