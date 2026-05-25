import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import './App.css';
import LoginPanel from './components/LoginPanel';
import AdminDashboard from './components/AdminDashboard';
import UserRoom from './components/UserRoom';
import LiveRoomList from './components/LiveRoomList';
import { useSession } from './hooks/useSession';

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
          path="/admin/*"
          element={(
            <ProtectedRoute session={session}>
              <AdminDashboard session={session} onLogout={signOut} />
            </ProtectedRoute>
          )}
        />
        <Route
          path="/rooms/:liveRoomId"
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
              <LiveRoomList session={session} onLogout={signOut} />
            </ProtectedRoute>
          )}
        />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
