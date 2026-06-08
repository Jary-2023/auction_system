import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BidHistoryPanel } from '@/components/user/live/BidHistoryPanel';

describe('BidHistoryPanel', () => {
  it('renders leading badge', () => {
    render(
      <BidHistoryPanel
        bidHistory={[
          { id: '1', bidPrice: '1000', createdAt: new Date().toISOString(), user: { id: 'u1', name: '张三' } },
          { id: '2', bidPrice: '900', createdAt: new Date().toISOString(), user: { id: 'u2', name: '李四' } },
        ]}
      />,
    );

    expect(screen.getByText('领先')).toBeInTheDocument();
    expect(screen.getByText('张三')).toBeInTheDocument();
  });

  it('renders empty state', () => {
    render(<BidHistoryPanel bidHistory={[]} />);
    expect(screen.getByText('暂无出价记录')).toBeInTheDocument();
  });
});
