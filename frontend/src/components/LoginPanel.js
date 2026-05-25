import React from 'react';

function LoginPanel({ onLogin, loading, error }) {
  const [username, setUsername] = React.useState('admin');
  const [role, setRole] = React.useState('admin');

  return (
    <section className="auth-card">
      <div className="stack gap-sm">
        <p className="eyebrow">Real-Time Auction</p>
        <h1>登录系统</h1>
        <p className="muted">
          使用账号进入商家后台或用户端。登录成功后会自动建立 JWT 会话，并接入实时竞拍连接。
        </p>
      </div>

      <form
        className="stack gap-md"
        onSubmit={(event) => {
          event.preventDefault();
          onLogin({ username, role });
        }}
      >
        <label>
          用户名
          <input value={username} onChange={(event) => setUsername(event.target.value)} />
        </label>

        <label>
          身份
          <select value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="admin">商家 / 运营</option>
            <option value="user">竞拍用户</option>
          </select>
        </label>

        {error ? <p className="error-text">{error}</p> : null}

        <button className="primary-button" type="submit" disabled={loading}>
          {loading ? '登录中...' : '进入系统'}
        </button>
      </form>
    </section>
  );
}

export default LoginPanel;
