import type { AuctionStatus } from './common';

export interface Lot {
  id: string;
  lotNo: string;
  title: string;
  category: string;
  image: string;
  currentPrice: string;
  startPrice: string;
  status: AuctionStatus;
  bidCount: string;
  watchCount: string;
  startTime: string;
  sellerName: string;
  isFavorite?: boolean;
  reminderEnabled?: boolean;
  favoriteCount?: number;
  incrementAmount?: string;
  ceilingPrice?: string;
  endTime?: string;
  livePlaybackUrl?: string;
}

export interface LiveRoom {
  id: string;
  title: string;
  cover: string;
  anchor: string;
  status: AuctionStatus;
  viewers: string;
  lotCount: string;
  likes?: string;
  currentAuctionId?: string;
}
