import { ArrowRight, Radio, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppButton } from '@/components/common/AppButton';

interface HeroBannerProps {
  featuredLotId?: string;
  liveRoomCount: number;
  lotCount: number;
}

export function HeroBanner({ featuredLotId, liveRoomCount, lotCount }: HeroBannerProps) {
  return (
    <section className="relative overflow-hidden rounded-[28px] bg-bg-card p-5 surface-border shadow-card">
      <div className="absolute inset-0">
        <img
          src="https://images.unsplash.com/photo-1519608487953-e999c86e7455?auto=format&fit=crop&w=1200&q=80"
          alt="直播拍卖"
          className="h-full w-full object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-bg-card/35 to-bg-card" />
      </div>

      <div className="relative z-10 space-y-5">
        <div>
          <p className="mb-3 inline-flex items-center gap-2 rounded-full bg-primary/15 px-3 py-1 text-xs text-primary">
            <Radio className="h-4 w-4" />
            正在直播拍卖
          </p>
          <h1 className="text-3xl font-bold leading-tight text-text-main">掌上直播拍卖</h1>
          <p className="mt-3 text-sm leading-7 text-text-sub">
            随时进入直播间、快速出价、查看竞价记录和拍卖提醒，适合移动端浏览与操作。
          </p>
        </div>

        <div className="rounded-[22px] bg-black/30 p-4 backdrop-blur surface-border">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="inline-flex items-center gap-2 text-xs text-primary">
                <Sparkles className="h-4 w-4" />
                当前看点
              </p>
              <p className="mt-2 text-lg font-semibold text-text-main">
                {featuredLotId ? '当前有直播拍卖进行中' : '直播专场已就绪，等待拍品开拍'}
              </p>
              <p className="mt-2 text-sm text-text-sub">
                直接关注直播状态、专场数量和拍品规模，不再把倒计时作为首页首要信息。
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 text-center">
            {[
              { label: '专场', value: String(liveRoomCount) },
              { label: '拍品', value: String(lotCount) },
              { label: '状态', value: featuredLotId ? '直播中' : '待开拍' },
            ].map((item) => (
              <div key={item.label} className="rounded-2xl bg-white/[0.06] p-3">
                <p className="text-lg font-bold text-text-main">{item.value}</p>
                <p className="mt-1 text-[11px] text-text-muted">{item.label}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="flex gap-3">
          <Link to={featuredLotId ? `/live/${featuredLotId}` : '/lots'} className="flex-1">
            <AppButton className="h-12 w-full rounded-2xl text-base">
              {featuredLotId ? '进入直播间' : '查看拍品'}
              <ArrowRight className="h-4 w-4" />
            </AppButton>
          </Link>
          <Link to="/lots" className="flex-1">
            <AppButton variant="secondary" className="h-12 w-full rounded-2xl">
              全部拍品
            </AppButton>
          </Link>
        </div>
      </div>
    </section>
  );
}
