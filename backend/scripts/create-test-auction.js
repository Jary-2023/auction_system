const { sequelize, User, AuctionItem, Auction, LiveRoom } = require('../src/models');
const { AUCTION_STATUS } = require('../src/constants');

async function main() {
  const seller = await User.findOne({ where: { username: 'merchant_1780046321583' } });
  if (!seller) {
    throw new Error('seller not found');
  }

  let room = await LiveRoom.findOne({ where: { sellerId: seller.id, roomKey: 'test-room' } });
  if (!room) {
    room = await LiveRoom.create({
      sellerId: seller.id,
      roomKey: 'test-room',
      title: 'Test Live Room',
      description: 'Test room for bidding',
      coverImageUrl: '',
      scheduledStartTime: new Date(Date.now() - 10 * 60 * 1000),
      scheduledEndTime: new Date(Date.now() + 2 * 60 * 60 * 1000),
      autoStartNextLotEnabled: true,
      autoStartNextLotDelaySeconds: 5,
      status: 'LIVE'
    });
  }

  const item = await AuctionItem.create({
    sellerId: seller.id,
    name: 'Test拍品',
    category: 'Test',
    imageUrl: 'https://images.unsplash.com/photo-1518544887879-7da5d3d6f0f4?auto=format&fit=crop&w=900&q=80',
    imageUrls: ['https://images.unsplash.com/photo-1518544887879-7da5d3d6f0f4?auto=format&fit=crop&w=900&q=80'],
    description: '用于竞拍测试的拍品'
  });

  const now = Date.now();
  const auction = await Auction.create({
    liveRoomId: room.roomKey,
    liveRoomTitle: room.title,
    autoStartNextLotEnabled: true,
    autoStartNextLotDelaySeconds: 5,
    lotOrder: 1,
    itemId: item.id,
    sellerId: seller.id,
    title: 'test',
    startingPrice: 100,
    incrementAmount: 10,
    ceilingPrice: 1000,
    startTime: new Date(now - 5 * 60 * 1000),
    endTime: new Date(now + 60 * 60 * 1000),
    extensionSeconds: 10,
    extensionTriggerSeconds: 20,
    status: AUCTION_STATUS.ACTIVE,
    currentPrice: 100,
    highestBidderId: null,
    resultMessage: '拍卖进行中'
  });

  console.log(JSON.stringify({
    id: auction.id,
    title: auction.title,
    status: auction.status,
    liveRoomId: auction.liveRoomId,
    currentPrice: auction.currentPrice,
    startTime: auction.startTime,
    endTime: auction.endTime
  }, null, 2));

  await sequelize.close();
}

main().catch(async (error) => {
  console.error(error);
  try {
    await sequelize.close();
  } catch (_err) {
    // ignore
  }
  process.exit(1);
});
