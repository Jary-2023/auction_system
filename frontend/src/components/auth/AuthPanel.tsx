import { useState } from 'react';
import { ArrowRight, LockKeyhole, UserRound } from 'lucide-react';
import { AppButton } from '@/components/common/AppButton';
import { AppInput } from '@/components/common/AppInput';

interface AuthPanelProps {
  loading: boolean;
  error: string;
  onLogin: (payload: { username: string; password: string }) => Promise<unknown>;
  onRegister: (payload: { username: string; password: string; displayName: string }) => Promise<unknown>;
}

export function AuthPanel({ loading, error, onLogin, onRegister }: AuthPanelProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [localError, setLocalError] = useState('');

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError('');

    if (!username.trim()) {
      setLocalError('请输入用户名。');
      return;
    }

    if (password.trim().length < 6) {
      setLocalError('密码至少需要 6 位。');
      return;
    }

    if (mode === 'register' && !displayName.trim()) {
      setLocalError('请输入显示名称。');
      return;
    }

    try {
      if (mode === 'login') {
        await onLogin({ username: username.trim(), password });
        return;
      }

      await onRegister({
        username: username.trim(),
        password,
        displayName: displayName.trim(),
      });
    } catch {
      return;
    }
  }

  const panelError = localError || error;

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_10%_20%,rgba(255,45,85,0.22),transparent_28%),radial-gradient(circle_at_85%_10%,rgba(34,197,94,0.16),transparent_22%),linear-gradient(180deg,#080b12,#0b0f18)] px-4 py-6">
      <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-md flex-col justify-between">
        <section className="pt-6">
          <p className="mb-3 text-xs uppercase tracking-[0.22em] text-primary">Live Auction</p>
          <h1 className="text-3xl font-bold leading-tight text-text-main">直播拍卖平台</h1>
          <p className="mt-3 text-sm leading-7 text-text-sub">
            观看直播、参与竞拍、收藏拍品、申请商家权限，所有核心链路已经接入真实后端接口。
          </p>
          <div className="mt-5 grid grid-cols-3 gap-3">
            {['实时出价', '直播专场', '订单售后'].map((item) => (
              <div key={item} className="rounded-2xl bg-white/[0.04] p-3 surface-border">
                <p className="text-sm font-medium text-text-main">{item}</p>
                <p className="mt-1 text-[11px] text-text-muted">移动端可用</p>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-[24px] bg-bg-card/92 p-5 shadow-card backdrop-blur-xl surface-border">
          <div className="mb-5 flex rounded-2xl bg-bg-card-soft p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setLocalError('');
              }}
              className={`flex-1 rounded-[14px] px-4 py-2.5 text-sm transition ${mode === 'login' ? 'bg-primary text-white' : 'text-text-sub'}`}
            >
              登录
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setLocalError('');
              }}
              className={`flex-1 rounded-[14px] px-4 py-2.5 text-sm transition ${mode === 'register' ? 'bg-primary text-white' : 'text-text-sub'}`}
            >
              注册
            </button>
          </div>

          <h2 className="text-2xl font-semibold text-text-main">{mode === 'login' ? '账户登录' : '创建账户'}</h2>
          <p className="mt-2 text-sm text-text-muted">
            {mode === 'login' ? '使用现有账号进入平台。' : '注册后默认是普通用户，可继续申请商家权限。'}
          </p>

          <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
            <AppInput
              prefix={<UserRound className="h-4 w-4" />}
              placeholder="用户名"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              className="h-12 rounded-2xl"
            />
            {mode === 'register' ? (
              <AppInput
                prefix={<UserRound className="h-4 w-4" />}
                placeholder="显示名称"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                className="h-12 rounded-2xl"
              />
            ) : null}
            <AppInput
              prefix={<LockKeyhole className="h-4 w-4" />}
              type="password"
              placeholder="密码"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              className="h-12 rounded-2xl"
            />
            {panelError ? <p className="text-sm text-danger">{panelError}</p> : null}
            <AppButton className="h-12 w-full rounded-2xl text-base" type="submit" disabled={loading}>
              {loading ? '提交中...' : mode === 'login' ? '进入平台' : '注册并进入'}
              {!loading ? <ArrowRight className="h-4 w-4" /> : null}
            </AppButton>
          </form>
        </section>
      </div>
    </div>
  );
}
