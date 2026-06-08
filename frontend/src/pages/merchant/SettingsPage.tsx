import { useEffect, useState } from 'react';
import { AppButton } from '@/components/common/AppButton';
import { AppCard } from '@/components/common/AppCard';
import { AppInput } from '@/components/common/AppInput';
import { SectionHeader } from '@/components/common/SectionHeader';
import { getMerchantSettings, updateMerchantSettings } from '@/lib/api-client';

export function SettingsPage() {
  const [form, setForm] = useState({
    storeName: '',
    avatarUrl: '',
    liveAnnouncement: '',
    depositRule: '',
    supportContact: '',
    companyName: '',
    storeIntro: '',
  });

  useEffect(() => {
    void getMerchantSettings().then(setForm);
  }, []);

  async function handleSave() {
    const next = await updateMerchantSettings(form);
    setForm(next);
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        eyebrow="Merchant Settings"
        title="设置中心"
        description="先以真实商家设置接口驱动店铺基础资料。通知、安全、支付、主题和成员权限区块先统一前端结构，待后端拆分接口。"
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <AppCard title="店铺信息">
          <div className="grid gap-4">
            <div className="grid gap-4 md:grid-cols-[1fr_160px]">
              <div className="grid gap-4">
                <label className="space-y-2 text-sm text-text-muted">
                  <span>店铺名称</span>
                  <AppInput value={form.storeName} onChange={(event) => setForm((prev) => ({ ...prev, storeName: event.target.value }))} />
                </label>
                <label className="space-y-2 text-sm text-text-muted">
                  <span>店铺简介</span>
                  <textarea
                    rows={4}
                    value={form.storeIntro}
                    onChange={(event) => setForm((prev) => ({ ...prev, storeIntro: event.target.value }))}
                    className="w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 py-3 text-text-main outline-none"
                  />
                </label>
                <label className="space-y-2 text-sm text-text-muted">
                  <span>联系方式</span>
                  <AppInput value={form.supportContact} onChange={(event) => setForm((prev) => ({ ...prev, supportContact: event.target.value }))} />
                </label>
              </div>
              <div className="space-y-3">
                <img src={form.avatarUrl || 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=160&q=80'} alt="店铺头像" className="h-32 w-full rounded-[16px] border border-border-soft object-cover" />
                <AppInput value={form.avatarUrl} onChange={(event) => setForm((prev) => ({ ...prev, avatarUrl: event.target.value }))} placeholder="店铺头像 URL" />
              </div>
            </div>
            <div className="flex justify-end">
              <AppButton onClick={handleSave}>保存店铺信息</AppButton>
            </div>
          </div>
        </AppCard>

        <AppCard title="直播间设置">
          <div className="grid gap-4">
            <label className="space-y-2 text-sm text-text-muted">
              <span>直播标题前缀</span>
              <AppInput value={form.companyName} onChange={(event) => setForm((prev) => ({ ...prev, companyName: event.target.value }))} />
            </label>
            <label className="space-y-2 text-sm text-text-muted">
              <span>直播公告</span>
              <textarea
                rows={4}
                value={form.liveAnnouncement}
                onChange={(event) => setForm((prev) => ({ ...prev, liveAnnouncement: event.target.value }))}
                className="w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 py-3 text-text-main outline-none"
              />
            </label>
            <div className="space-y-3 text-sm text-text-sub">
              {['显示拍品编号', '允许观众发言', '显示实时出价'].map((item) => (
                <label key={item} className="flex items-center justify-between rounded-[14px] bg-[#111827] px-4 py-3">
                  <span>{item}</span>
                  <input type="checkbox" defaultChecked />
                </label>
              ))}
            </div>
            <div className="flex justify-end">
              <AppButton onClick={handleSave}>保存直播设置</AppButton>
            </div>
          </div>
        </AppCard>

        <AppCard title="拍卖规则设置">
          <div className="grid gap-4">
            <div className="grid gap-3 md:grid-cols-2">
              <label className="space-y-2 text-sm text-text-muted">
                <span>默认加价幅度</span>
                <AppInput value={form.depositRule} onChange={(event) => setForm((prev) => ({ ...prev, depositRule: event.target.value }))} />
              </label>
              <label className="space-y-2 text-sm text-text-muted">
                <span>成交后付款时限</span>
                <AppInput placeholder="例如：24 小时" />
              </label>
            </div>
            <label className="space-y-2 text-sm text-text-muted">
              <span>规则说明</span>
              <textarea
                rows={5}
                className="w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 py-3 text-text-main outline-none"
                placeholder="用于补充默认拍卖规则说明"
              />
            </label>
            <div className="flex justify-end">
              <AppButton onClick={handleSave}>保存拍卖规则</AppButton>
            </div>
          </div>
        </AppCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <AppCard title="通知设置">
          <div className="space-y-3 text-sm text-text-sub">
            {['新出价通知', '拍品成交通知', '订单支付通知', '活动提醒通知', '系统公告通知'].map((item) => (
              <label key={item} className="flex items-center justify-between rounded-[14px] bg-[#111827] px-4 py-3">
                <span>{item}</span>
                <div className="flex items-center gap-3 text-xs">
                  <span>站内信</span><input type="checkbox" defaultChecked />
                  <span>短信</span><input type="checkbox" />
                  <span>邮件</span><input type="checkbox" />
                </div>
              </label>
            ))}
            <div className="flex justify-end">
              <AppButton onClick={handleSave}>保存通知设置</AppButton>
            </div>
          </div>
        </AppCard>

        <AppCard title="权限与账号">
          <div className="space-y-3">
            {['店主', '运营', '客服'].map((role, index) => (
              <div key={role} className="rounded-[14px] bg-[#111827] px-4 py-3 text-sm text-text-sub">
                <div className="flex items-center justify-between">
                  <span>成员账号 {index + 1}</span>
                  <span className="text-green">正常</span>
                </div>
                <p className="mt-1 text-xs text-text-muted">角色：{role}</p>
              </div>
            ))}
            <div className="flex justify-end gap-3">
              <AppButton variant="secondary">添加成员</AppButton>
              <AppButton onClick={handleSave}>保存权限设置</AppButton>
            </div>
          </div>
        </AppCard>

        <AppCard title="安全设置">
          <div className="space-y-3 text-sm text-text-sub">
            <div className="rounded-[14px] bg-[#111827] px-4 py-3">登录密码 <button type="button" className="ml-3 text-primary">修改密码</button></div>
            <div className="rounded-[14px] bg-[#111827] px-4 py-3">绑定手机 <button type="button" className="ml-3 text-primary">更换</button></div>
            <div className="rounded-[14px] bg-[#111827] px-4 py-3">绑定邮箱 <button type="button" className="ml-3 text-primary">更换</button></div>
            <label className="flex items-center justify-between rounded-[14px] bg-[#111827] px-4 py-3">两步验证 <input type="checkbox" defaultChecked /></label>
            <div className="flex justify-end">
              <AppButton onClick={handleSave}>保存安全设置</AppButton>
            </div>
          </div>
        </AppCard>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <AppCard title="支付与收款设置">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="space-y-2 text-sm text-text-muted">
              <span>收款账户</span>
              <select className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none">
                <option>收款账户待接入</option>
              </select>
            </label>
            <label className="space-y-2 text-sm text-text-muted">
              <span>结算周期</span>
              <select className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none">
                <option>结算周期待接入</option>
              </select>
            </label>
            <label className="space-y-2 text-sm text-text-muted">
              <span>手续费承担方</span>
              <div className="flex h-11 items-center gap-5 rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-sub">
                <label><input type="radio" name="fee" /> 平台承担</label>
                <label><input type="radio" name="fee" defaultChecked /> 商家承担</label>
              </div>
            </label>
            <label className="space-y-2 text-sm text-text-muted">
              <span>发票设置</span>
              <select className="h-11 w-full rounded-[14px] border border-border-soft bg-bg-card-soft px-3 text-text-main outline-none">
                <option>发票设置待接入</option>
              </select>
            </label>
          </div>
          <div className="mt-4 flex justify-end">
            <AppButton onClick={handleSave}>保存支付设置</AppButton>
          </div>
        </AppCard>

        <AppCard title="界面主题设置">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              {['#ff2d55', '#7c4dff', '#4f46e5', '#22c55e', '#f59e0b', '#0ea5e9'].map((color) => (
                <button key={color} type="button" className="h-7 w-7 rounded-full border-2 border-white/20" style={{ backgroundColor: color }} />
              ))}
            </div>
            <label className="flex items-center justify-between rounded-[14px] bg-[#111827] px-4 py-3 text-sm text-text-sub">深色模式 <input type="checkbox" defaultChecked /></label>
            <label className="flex items-center justify-between rounded-[14px] bg-[#111827] px-4 py-3 text-sm text-text-sub">紧凑模式 <input type="checkbox" defaultChecked /></label>
            <div className="rounded-[16px] bg-[#111827] p-4">
              <p className="text-sm text-text-muted">预览效果</p>
              <div className="mt-3 grid h-40 place-items-center rounded-[12px] border border-border-soft text-text-muted">主题预览待接入</div>
            </div>
            <div className="flex justify-end">
              <AppButton onClick={handleSave}>保存界面设置</AppButton>
            </div>
          </div>
        </AppCard>
      </div>
    </div>
  );
}

export default SettingsPage;
