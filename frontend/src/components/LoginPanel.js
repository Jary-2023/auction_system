const React = require('react');

function LoginPanel({ onLogin, loading, error }) {
  const [username, setUsername] = React.useState('admin-demo');
  const [role, setRole] = React.useState('admin');

  return (
    <section className="auth-card">
      <div>
        <p className="eyebrow">实时竞拍大师</p>
        <h1>登录演示系统</h1>
        <p className="muted">使用 Mock 账号进入后台或用户端，JWT 与 Socket 会自动建立。</p>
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
            <option value="admin">主播 / 商家</option>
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

module.exports = LoginPanel;
