const React = require('react');
const { BrowserRouter, Navigate, Route, Routes } = require('react-router-dom');
require('./App.css');
const LoginPanel = require('./components/LoginPanel');
const AdminDashboard = require('./components/AdminDashboard');
const UserRoom = require('./components/UserRoom');
const { useSession } = require('./hooks/useSession');

function ProtectedRoute({ session, children }) {
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

function App() {
  const { session, loading, error, signIn, signOut } = useSession();

  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="/login"
          element={session ? <Navigate to={session.user.role === 'admin' ? '/admin' : '/'} replace /> : (
            <div className="login-shell">
              <LoginPanel onLogin={signIn} loading={loading} error={error} />
            </div>
          )}
        />
        <Route
          path="/admin"
          element={(
            <ProtectedRoute session={session}>
              <AdminDashboard session={session} onLogout={signOut} />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/room/:auctionId"
          element={(
            <ProtectedRoute session={session}>
              <UserRoom session={session} onLogout={signOut} />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/"
          element={(
            <ProtectedRoute session={session}>
              <UserRoom session={session} onLogout={signOut} />
            </ProtectedRoute>
          )}
        />
      </Routes>
    </BrowserRouter>
  );
}

module.exports = App;
