const React = require('react');
const { Link, useParams } = require('react-router-dom');
const { getAuction, listAuctions, placeBid, payOrder, listOrders } = require('../lib/api');
const { useAuctionRoom } = require('../hooks/useAuctionRoom');
const { formatRemaining } = require('../lib/countdown');
const { connectSocket } = require('../lib/socket');

function UserRoom({ session, onLogout }) {
  const { auctionId } = useParams();
  const [auctions, setAuctions] = React.useState([]);
  const [auction, setAuction] = React.useState(null);
  const [ranking, setRanking] = React.useState([]);
  const [messages, setMessages] = React.useState([]);
  const [bidPrice, setBidPrice] = React.useState('');
  const [soundOn, setSoundOn] = React.useState(false);

  React.useEffect(() => {
    Promise.resolve(typeof listAuctions === 'function' ? listAuctions() : []).then((data) => {
      setAuctions(Array.isArray(data) ? data : []);
    });
  }, []);

  React.useEffect(() => {
    if (!auctionId && auctions.length) {
      setAuction(auctions[0]);
      return;
    }
    if (auctionId) {
      Promise.resolve(typeof getAuction === 'function' ? getAuction(auctionId) : null).then((data) => {
        if (!data) {
          return;
        }
        setAuction(data);
        setRanking(data.ranking || []);
      });
    }
  }, [auctionId, auctions]);

  const room = useAuctionRoom(auctionId || auction?.id, {
    update: (payload) => {
      setAuction((current) => current ? {
        ...current,
        status: payload.status,
        currentPrice: payload.currentPrice,
        highestBidderId: payload.highestBidderId,
        endTime: payload.endTime,
        resultMessage: payload.resultMessage,
      } : current);
    },
    ranking: (payload) => {
      setRanking(payload.ranking);
    },
    result: (payload) => {
      setMessages((current) => [`竞拍结果：${payload.resultMessage || payload.status}`, ...current].slice(0, 6));
    },
    overbid: () => {
      setMessages((current) => ['⚡ 你已被超越', ...current].slice(0, 6));
    },
    extended: () => {
      setMessages((current) => ['⏱️ 竞拍已延时', ...current].slice(0, 6));
    },
    error: (payload) => {
      setMessages((current) => [`错误：${payload.message}`, ...current].slice(0, 6));
    },
  });

  React.useEffect(() => {
    connectSocket();
  }, []);

  if (!auction) {
    return <div className="page-shell"><p>加载直播间中...</p></div>;
  }

  const myRank = ranking.find((entry) => entry.userId === session.user.id);
  const quickPrice = Number(auction.currentPrice || auction.startingPrice) + Number(auction.incrementAmount || 0);

  return (
    <div className="page-shell">
      <header className="hero hero-user">
        <div>
          <p className="eyebrow">用户端 H5</p>
          <h1>{auction.title}</h1>
          <p className="muted">账号：{session.user.username} | 我的排名：{myRank?.rank || '未上榜'}</p>
        </div>
        <div className="hero-actions">
          <Link className="ghost-button" to="/admin">后台端</Link>
          <button className="ghost-button" onClick={onLogout}>退出</button>
        </div>
      </header>

      <main className="room-layout">
        <section className="video-panel">
          <div className="video-frame">
            <div className="video-glow" />
            <div>
              <p className="eyebrow">Live Preview</p>
              <h3>直播画面占位区</h3>
              <p className="muted">答辩时可替换为固定视频、HLS 地址或录屏演示。</p>
            </div>
          </div>

          <div className={`countdown-card ${room.remainingMs !== null && room.remainingMs < 15000 ? 'danger' : ''}`}>
            <span>剩余时间</span>
            <strong>{room.remainingMs !== null ? formatRemaining(room.remainingMs) : '--:--'}</strong>
          </div>

          <div className="panel">
            <h3>实时消息流</h3>
            <div className="message-feed">
              {messages.length ? messages.map((message, index) => <p key={`${message}-${index}`}>{message}</p>) : <p className="muted">等待竞拍动态...</p>}
            </div>
          </div>
        </section>

        <section className="panel info-panel">
          <div className="product-card">
            <img src={auction.item?.imageUrl || 'https://dummyimage.com/640x360/e7d7b1/1f1711&text=Auction+Item'} alt={auction.item?.name} />
            <div>
              <p className="eyebrow">竞拍商品</p>
              <h2>{auction.item?.name}</h2>
              <p>{auction.item?.description}</p>
            </div>
          </div>

          <div className="stats-grid">
            <article>
              <span>当前最高价</span>
              <strong>¥{auction.currentPrice}</strong>
            </article>
            <article>
              <span>加价幅度</span>
              <strong>¥{auction.incrementAmount}</strong>
            </article>
            <article>
              <span>封顶价</span>
              <strong>¥{auction.ceilingPrice}</strong>
            </article>
            <article>
              <span>状态</span>
              <strong>{auction.status}</strong>
            </article>
          </div>

          <div className="bid-box">
            <div className="bid-box-header">
              <div>
                <p className="eyebrow">实时出价</p>
                <h3>{auction.highestBidderId === session.user.id ? '🎉 领先中' : '准备出价'}</h3>
              </div>
              <label className="toggle">
                <input type="checkbox" checked={soundOn} onChange={(event) => setSoundOn(event.target.checked)} />
                <span>提示音</span>
              </label>
            </div>
            <div className="bid-actions">
              <input
                type="number"
                min={quickPrice}
                value={bidPrice}
                onChange={(event) => setBidPrice(event.target.value)}
                placeholder={`至少 ¥${quickPrice}`}
              />
              <button
                className="ghost-button"
                onClick={() => setBidPrice(String(quickPrice))}
              >
                快捷加价
              </button>
              <button
                className="primary-button"
                onClick={async () => {
                  const numeric = Number(bidPrice || quickPrice);
                  await placeBid(auction.id, {
                    bidPrice: numeric,
                    idempotencyKey: `${session.user.id}-${Date.now()}`,
                  });
                  setBidPrice('');
                  setMessages((current) => [`已提交出价 ¥${numeric}`, ...current].slice(0, 6));
                  if (soundOn) {
                    window.navigator.vibrate?.(80);
                  }
                }}
              >
                立即出价
              </button>
            </div>
          </div>

          <div className="ranking-panel">
            <div className="row-between">
              <h3>实时排行榜</h3>
              <p className="muted">房间隔离广播</p>
            </div>
            <div className="stack gap-sm">
              {ranking.map((entry) => (
                <article key={entry.userId} className={`ranking-row ${entry.userId === session.user.id ? 'mine' : ''}`}>
                  <span>#{entry.rank}</span>
                  <span>{entry.displayName || entry.username}</span>
                  <strong>¥{entry.bidPrice}</strong>
                </article>
              ))}
              {!ranking.length ? <p className="muted">暂无出价</p> : null}
            </div>
          </div>

          {auction.status === 'SOLD' ? (
            <div className="result-panel">
              <h3>竞拍结束</h3>
              <p>{auction.resultMessage || '竞拍成交'}</p>
              <button className="primary-button" onClick={async () => {
                const orders = await listOrders();
                const order = orders.find((item) => item.auctionId === auction.id);
                if (order && order.buyerId === session.user.id) {
                  await payOrder(order.id);
                  setMessages((current) => ['模拟支付完成', ...current].slice(0, 6));
                }
              }}>模拟支付</button>
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}

module.exports = UserRoom;
