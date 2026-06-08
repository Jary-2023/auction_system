export interface MerchantItem {
  id: string;
  name: string;
  category: string;
  imageUrl: string;
  imageUrls: string[];
  description: string;
  source: string;
  era: string;
  specification: string;
  inventory: number;
  reviewStatus: string;
  usageCount: number;
  liveRooms: Array<{
    liveRoomId: string;
    liveRoomTitle: string;
    lotCount: number;
    statuses: string[];
  }>;
}

export interface MerchantAuction {
  id: string;
  itemId: string;
  liveRoomId: string;
  liveRoomTitle: string;
  autoStartNextLotEnabled?: boolean;
  autoStartNextLotDelaySeconds?: number;
  title: string;
  startingPrice: number;
  currentPrice: number;
  incrementAmount: number;
  ceilingPrice?: number;
  startTime: string;
  endTime: string;
  durationMinutes?: number;
  extensionSeconds: number;
  extensionTriggerSeconds: number;
  lotOrder: number;
  status: string;
  item?: {
    id: string;
    name?: string;
    title?: string;
    imageUrl?: string;
    imageUrls?: string[];
    description?: string;
    source?: string;
    era?: string;
    specification?: string;
    inventory?: number;
  } | null;
  highestBidder?: {
    id: string;
    username?: string;
    displayName?: string;
  } | null;
}

export interface MerchantLiveRoom {
  id: string;
  liveRoomId: string;
  title: string;
  description: string;
  coverImageUrl: string;
  welcomeMessage: string;
  ruleSummary: string;
  depositRule: string;
  shareTitle: string;
  scheduledStartTime?: string | null;
  scheduledEndTime?: string | null;
  autoStartNextLotEnabled: boolean;
  autoStartNextLotDelaySeconds: number;
  status: string;
  realtime: {
    onlineCount: number;
    likes: number;
    status: string;
  };
  auctionCount: number;
  currentAuction?: MerchantAuction | null;
  upcomingAuctions?: MerchantAuction[];
  endedAuctions?: MerchantAuction[];
  auctions?: MerchantAuction[];
}
