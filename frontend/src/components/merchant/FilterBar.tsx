import { Download, RotateCcw, Search } from 'lucide-react';
import { AppButton } from '@/components/common/AppButton';
import { AppInput } from '@/components/common/AppInput';

interface FilterBarProps {
  placeholder?: string;
}

export function FilterBar({ placeholder = '搜索【数据占位】' }: FilterBarProps) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-card bg-bg-card p-4 surface-border">
      <AppInput prefix={<Search className="h-4 w-4" />} placeholder={placeholder} className="w-72" />
      <select className="h-10 rounded-button border border-border-soft bg-bg-card-soft px-3 text-sm text-text-sub outline-none">
        <option>全部状态</option>
        <option>直播中</option>
        <option>竞拍中</option>
        <option>已成交</option>
      </select>
      <input className="h-10 rounded-button border border-border-soft bg-bg-card-soft px-3 text-sm text-text-sub outline-none" type="date" />
      <AppButton variant="secondary"><RotateCcw className="h-4 w-4" />重置</AppButton>
      <AppButton variant="outline"><Download className="h-4 w-4" />导出</AppButton>
    </div>
  );
}
