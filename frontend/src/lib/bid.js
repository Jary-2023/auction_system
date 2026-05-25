export function getMinimumBid(auction) {
  if (!auction) {
    return 0;
  }

  const startingPrice = Number(auction.startingPrice || 0);
  const currentPrice = Number(auction.currentPrice ?? startingPrice);
  const incrementAmount = Number(auction.incrementAmount || 0);
  const hasLeader = Boolean(auction.highestBidderId);

  if (!hasLeader && currentPrice === startingPrice) {
    return startingPrice;
  }

  return currentPrice + incrementAmount;
}

export function validateBidInput(auction, rawBidPrice) {
  const minimumBid = getMinimumBid(auction);
  const numeric = Number(rawBidPrice);

  if (Number.isNaN(numeric)) {
    return {
      ok: false,
      minimumBid,
      message: `请输入有效金额，当前至少需要 ¥${minimumBid}`,
    };
  }

  if (numeric < minimumBid) {
    return {
      ok: false,
      minimumBid,
      message: `金额过小，当前至少需要 ¥${minimumBid}`,
    };
  }

  return {
    ok: true,
    minimumBid,
    message: '',
  };
}
