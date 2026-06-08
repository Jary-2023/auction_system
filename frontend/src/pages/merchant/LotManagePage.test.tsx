import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LotManagePage } from '@/pages/merchant/LotManagePage';
import { useMerchantWorkspaceStore } from '@/stores/useMerchantWorkspaceStore';

vi.mock('@/services/lotService', () => ({
  lotService: {
    listMerchantItems: vi.fn(),
    listMerchantLiveRooms: vi.fn(),
    uploadMerchantImage: vi.fn(),
    createMerchantItem: vi.fn(),
    updateMerchantItem: vi.fn(),
    createMerchantAuction: vi.fn(),
    updateMerchantAuction: vi.fn(),
    updateMerchantLiveRoom: vi.fn(),
    cancelMerchantAuction: vi.fn(),
  },
}));

import { lotService } from '@/services/lotService';

describe('LotManagePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useMerchantWorkspaceStore.getState().reset();

    vi.mocked(lotService.listMerchantItems).mockResolvedValue({
      data: [{
        id: 'item-1',
        name: '拍品A',
        category: '玉器',
        imageUrl: '',
        imageUrls: [],
        description: '',
        source: '',
        era: '',
        specification: '',
        inventory: 1,
        reviewStatus: 'draft',
        usageCount: 0,
        liveRooms: [],
      }],
    } as never);

    vi.mocked(lotService.listMerchantLiveRooms).mockResolvedValue({
      data: [{
        id: 'room-1',
        liveRoomId: 'room-1',
        title: '场次A',
        description: '',
        coverImageUrl: '',
        welcomeMessage: '',
        ruleSummary: '',
        depositRule: '',
        shareTitle: '',
        autoStartNextLotEnabled: false,
        autoStartNextLotDelaySeconds: 0,
        status: 'READY',
        auctionCount: 1,
        auctions: [{
          id: 'auction-1',
          itemId: 'item-1',
          liveRoomId: 'room-1',
          liveRoomTitle: '场次A',
          title: '竞拍A',
          startingPrice: 100,
          currentPrice: 100,
          incrementAmount: 10,
          startTime: new Date().toISOString(),
          endTime: new Date().toISOString(),
          extensionSeconds: 10,
          extensionTriggerSeconds: 20,
          lotOrder: 1,
          status: 'SCHEDULED',
        }],
      }],
    } as never);
  });

  it('loads merchant workspace data into store', async () => {
    render(<LotManagePage />);

    await waitFor(() => {
      expect(screen.getByText('拍品管理')).toBeInTheDocument();
    });

    expect(useMerchantWorkspaceStore.getState().items).toHaveLength(1);
    expect(useMerchantWorkspaceStore.getState().rooms).toHaveLength(1);
    expect(useMerchantWorkspaceStore.getState().queue).toHaveLength(1);
  });

  it('opens create modal', async () => {
    const user = userEvent.setup();
    render(<LotManagePage />);

    await waitFor(() => {
      expect(screen.getAllByText('新增拍品')[0]).toBeInTheDocument();
    });

    await user.click(screen.getAllByText('新增拍品')[0]);
    expect(await screen.findByText('商品名称')).toBeInTheDocument();
    expect(screen.getByText('创建后立即上架到直播间')).toBeInTheDocument();
  });
});
