export const AUCTION_SOCKET_EVENTS = {
  join: 'auction:join',
  snapshot: 'auction:snapshot',
  resync: 'auction:resync',
  resyncRequired: 'auction:resync_required',
  resyncAck: 'auction:resync_ack',
  priceChanged: 'auction:price_changed',
  rankingChanged: 'auction:ranking_changed',
  countdownSync: 'auction:countdown_sync',
  statusChanged: 'auction:status_changed',
  bidSettled: 'auction:bid_settled',
  windowResults: 'auction:window_results',
  result: 'auction:result',
  commentAdded: 'auction:comment_added',
  likeChanged: 'auction:like_changed',
} as const;

export const AUCTION_UI = {
  quickBidMultipliers: [1, 2, 3, 5],
  maxComments: 50,
  defaultGiftList: [
    { name: '玫瑰礼盒', price: '¥ 99' },
    { name: '鎏金徽章', price: '¥ 299' },
    { name: '专场礼炮', price: '¥ 599' },
  ],
} as const;
