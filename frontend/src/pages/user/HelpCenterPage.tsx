import { useEffect, useState } from 'react';
import { AppCard } from '@/components/common/AppCard';
import { EmptyState } from '@/components/common/EmptyState';
import { SectionHeader } from '@/components/common/SectionHeader';
import { getUserHelpArticles } from '@/lib/api-client';

export function HelpCenterPage() {
  const [articles, setArticles] = useState<Array<{ id: string; title: string; description: string; content: string }>>([]);

  useEffect(() => {
    void getUserHelpArticles().then(setArticles);
  }, []);

  return (
    <div className="space-y-4">
      <SectionHeader eyebrow="Help" title="帮助中心" description="围绕观看、出价、成交和售后设计的移动端帮助入口。" />
      {articles.length ? (
        <div className="grid grid-cols-1 gap-4">
          {articles.map((item) => (
            <AppCard key={item.id} className="rounded-[22px]">
              <h3 className="text-base font-semibold text-text-main">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-text-sub">{item.description}</p>
            </AppCard>
          ))}
        </div>
      ) : <EmptyState />}
    </div>
  );
}
