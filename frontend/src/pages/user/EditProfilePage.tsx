import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSessionContext } from '@/components/auth/SessionProvider';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { AppInput } from '@/components/common/AppInput';
import { SectionHeader } from '@/components/common/SectionHeader';
import { accountService } from '@/services/accountService';

const DEFAULT_AVATAR = 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=120&q=80';

export function EditProfilePage() {
  const navigate = useNavigate();
  const { session, refreshSession } = useSessionContext();
  const account = session?.account;
  const [displayName, setDisplayName] = useState(account?.displayName || '');
  const [avatarUrl, setAvatarUrl] = useState(account?.avatarUrl || DEFAULT_AVATAR);
  const [phone, setPhone] = useState(account?.phone || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const previewAvatar = useMemo(() => avatarUrl || DEFAULT_AVATAR, [avatarUrl]);

  async function handleSave() {
    setBusy(true);
    setError('');

    try {
      await accountService.updateProfile({ displayName, avatarUrl, phone });
      await refreshSession();
      navigate('/me', { replace: true });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : '保存失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader eyebrow="Profile" title="编辑账号信息" description="修改昵称、头像和联系方式。" />
      <AppCard className="rounded-[22px]">
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <img className="h-20 w-20 rounded-full object-cover" src={previewAvatar} alt="头像预览" />
            <div className="min-w-0">
              <p className="text-base font-semibold text-text-main">头像预览</p>
              <p className="mt-1 text-xs text-text-muted">支持填写头像图片地址，用于 H5 页面展示。</p>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-sm text-text-muted">昵称</label>
            <AppInput className="h-12 rounded-2xl" value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
          </div>

          <div>
            <label className="mb-2 block text-sm text-text-muted">头像地址</label>
            <AppInput className="h-12 rounded-2xl" value={avatarUrl} onChange={(event) => setAvatarUrl(event.target.value)} />
          </div>

          <div>
            <label className="mb-2 block text-sm text-text-muted">联系方式</label>
            <AppInput className="h-12 rounded-2xl" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="手机号或常用联系方式" />
          </div>

          {error ? <p className="text-sm text-danger">{error}</p> : null}

          <AppButton className="h-12 w-full rounded-2xl text-base" onClick={() => void handleSave()} disabled={busy}>
            {busy ? '保存中...' : '保存修改'}
          </AppButton>
        </div>
      </AppCard>
    </div>
  );
}
