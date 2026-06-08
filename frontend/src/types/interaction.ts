export interface AuctionComment {
  id: string;
  content: string;
  createdAt: string;
  user: {
    id: string;
    name: string;
  } | null;
}

export interface AuctionInteractionState {
  auctionId: string;
  isFavorite: boolean;
  reminderEnabled: boolean;
  favoriteCount: number;
}
