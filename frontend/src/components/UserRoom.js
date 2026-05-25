import React from 'react';
import { Link, useParams } from 'react-router-dom';
import { getLiveRoom, listOrders, payOrder, placeBid } from '../lib/api';
import { useAuctionRoom } from '../hooks/useAuctionRoom';
import { useBidCooldown } from '../hooks/useBidCooldown';
import { formatRemaining } from '../lib/countdown';
import { connectSocket } from '../lib/socket';
import { getMinimumBid, validateBidInput } from '../lib/bid';

const MAX_MESSAGES = 6;

function formatTime(value) {
  if (!value) {
    return '--';
  }
  return new Date(value).toLocaleString();
}

function formatBidTime(value) {
  if (!value) {
    return '--';
  }

  const date = new Date(value);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function formatCurrency(value) {
  return `¥${Number(value || 0).toLocaleString()}`;
}

function prependMessage(current, text) {
  return [text, ...current].slice(0, MAX_MESSAGES);
}

function buildRealtimeBadge(socketMeta) {
  if (!socketMeta?.connected) {
    return '连接中断';
  }
  return '实时同步中';
}

function displayEndedPriceLabel(status) {
  if (status === 'SOLD') {
    return '落槌价';
  }
  if (status === 'CANCELLED') {
    return '截断价';
  }
  return '起拍价';
}

function UserRoom({ session, onLogout }) {
  const { liveRoomId } = useParams();
  const bidCooldown = useBidCooldown(1000);

  const [roomDetail, setRoomDetail] = React.useState(null);
  const [messages, setMessages] = React.useState([]);
  const [bidPrice, setBidPrice] = React.useState('');
  const [suggestedBid, setSuggestedBid] = React.useState(null);
  const [soundOn, setSoundOn] = React.useState(false);
  const [submittingBid, setSubmittingBid] = React.useState(false);
  const [selectedPreviewId, setSelectedPreviewId] = React.useState(null);
  const [soldOverlay, setSoldOverlay] = React.useState(null);

  const activeAuctionId = roomDetail?.currentAuction?.id ? String(roomDetail.currentAuction.id) : null;

  const reloadRoom = React.useCallback(async () => {
    if (!liveRoomId) {
      return null;
    }

    const detail = await getLiveRoom(liveRoomId);
    setRoomDetail(detail);
    return detail;
  }, [liveRoomId]);

  const room = useAuctionRoom(activeAuctionId, {
    snapshot: (payload) => {
      setMessages((current) => prependMessage(current, `房间快照已同步，版本 ${payload.version}`));
    },
    bidPending: (payload) => {
      setMessages((current) => prependMessage(current, `报价已进入结算窗口: ${formatCurrency(payload.bidPrice)}`));
    },
    bidSettled: (payload) => {
      setMessages((current) => prependMessage(current, `窗口已结算，当前最高价 ${formatCurrency(payload.currentPrice)}`));
      reloadRoom();
    },
    windowResults: (payload) => {
      const mineInvalid = (payload.invalidBids || []).find((entry) => entry.userId === session.user.id);
      const mineOutbid = (payload.outbidBids || []).find((entry) => entry.userId === session.user.id);
      const mineAccepted = payload.accepted?.userId === session.user.id;

      if (mineAccepted) {
        setMessages((current) => prependMessage(current, `本轮出价成功，你当前领先 ${formatCurrency(payload.accepted.bidPrice)}`));
        return;
      }

      if (mineOutbid) {
        setMessages((current) => prependMessage(current, `你的报价已入窗口，但被更高价格压过: ${formatCurrency(mineOutbid.bidPrice)}`));
        return;
      }

      if (mineInvalid) {
        setMessages((current) => prependMessage(current, `本轮报价未生效，金额未达到窗口最低有效价: ${formatCurrency(mineInvalid.bidPrice)}`));
      }
    },
    overbid: (payload) => {
      setMessages((current) => prependMessage(current, `你已被超越，当前最高价 ${formatCurrency(payload.currentPrice)}`));
    },
    result: async (payload) => {
      setMessages((current) => prependMessage(current, `竞拍结束: ${payload.resultMessage || payload.status}`));
      const detail = await reloadRoom();
      if (!detail) {
        return;
      }

      if (payload.status === 'SOLD' && String(payload.highestBidderId) === String(session.user.id)) {
        setSoldOverlay({
          itemName: detail.endedAuctions.find((item) => String(item.id) === String(payload.auctionId))?.item?.name || '当前拍品',
          price: payload.currentPrice,
        });
        window.setTimeout(async () => {
          setSoldOverlay(null);
          await reloadRoom();
        }, 5000);
        return;
      }

      if (detail.currentAuction?.id && String(detail.currentAuction.id) !== String(payload.auctionId)) {
        setMessages((current) => prependMessage(current, `已自动切换到下一件拍品: ${detail.currentAuction.item?.name}`));
      }
    },
    error: (payload) => {
      setMessages((current) => prependMessage(
        current,
        payload.details?.nextMinimumBid
          ? `出价失败: ${payload.message}，建议出价 ${formatCurrency(payload.details.nextMinimumBid)}`
          : `出价失败: ${payload.message}`,
      ));
    },
  });

  React.useEffect(() => {
    connectSocket();
  }, []);

  React.useEffect(() => {
    reloadRoom().catch((error) => {
      setMessages((current) => prependMessage(current, error.message || '加载直播间失败'));
    });
  }, [reloadRoom]);

  React.useEffect(() => {
    if (roomDetail?.upcomingAuctions?.length && !selectedPreviewId) {
      setSelectedPreviewId(roomDetail.upcomingAuctions[0].id);
    }
  }, [roomDetail, selectedPreviewId]);

  const auction = room.auction || roomDetail?.currentAuction || null;
  const ranking = room.ranking;
  const countdownEnded = room.remainingMs !== null && room.remainingMs <= 0;
  const quickPrice = getMinimumBid(auction);

  React.useEffect(() => {
    if (!auction) {
      return;
    }
    setSuggestedBid(quickPrice);
    setBidPrice((current) => (current ? current : String(quickPrice)));
  }, [auction, quickPrice]);

  if (!roomDetail) {
    return (
      <div className="page-shell">
        <div className="panel empty-state">
          <h2>正在加载直播间</h2>
          <p className="muted">请稍候...</p>
        </div>
      </div>
    );
  }

  const myRank = ranking.find((entry) => entry.userId === session.user.id);
  const canBid = auction && ['ACTIVE', 'EXTENDED'].includes(auction.status) && !countdownEnded && !bidCooldown.isCoolingDown && !soldOverlay;
  const bidValidation = validateBidInput(auction, bidPrice || suggestedBid || quickPrice);
  const isBidTooLow = !bidValidation.ok;
  const bidButtonDisabled = submittingBid || !canBid || isBidTooLow;
  const currentStatusLabel = buildRealtimeBadge(room.socketMeta);
  const previewAuction = selectedPreviewId
    ? roomDetail.upcomingAuctions.find((item) => String(item.id) === String(selectedPreviewId))
    : roomDetail.upcomingAuctions[0] || null;

  async function handleBidSubmit() {
    if (!auction) {
      return;
    }

    const numeric = Number(bidPrice || suggestedBid || quickPrice);

    if (!canBid) {
      if (bidCooldown.isCoolingDown) {
        setMessages((current) => prependMessage(current, `出价过快，请在 ${(bidCooldown.remainingMs / 1000).toFixed(1)}s 后再试`));
        return;
      }

      setMessages((current) => prependMessage(
        current,
        countdownEnded ? '竞拍已结束，等待成交结果。' : '当前拍品未开放竞拍，请等待开始。',
      ));
      return;
    }

    if (!bidValidation.ok) {
      setSuggestedBid(bidValidation.minimumBid);
      setBidPrice(String(bidValidation.minimumBid));
      setMessages((current) => prependMessage(current, bidValidation.message));
      return;
    }

    setSubmittingBid(true);
    try {
      const result = await placeBid(auction.id, {
        bidPrice: numeric,
        idempotencyKey: `${session.user.id}-${Date.now()}`,
      });
      const nextBid = result?.recommendedBid || (numeric + Number(auction.incrementAmount || 0));
      bidCooldown.startCooldown();
      setSuggestedBid(nextBid);
      setBidPrice(String(nextBid));
      setMessages((current) => prependMessage(current, `已提交出价 ${formatCurrency(numeric)}，进入窗口等待结算`));
      if (soundOn) {
        window.navigator.vibrate?.(80);
      }
    } catch (error) {
      const nextBid = error.details?.nextMinimumBid || suggestedBid || quickPrice;
      setSuggestedBid(nextBid);
      setBidPrice(String(nextBid));
      setMessages((current) => prependMessage(current, `出价失败: ${error.message}，建议出价 ${formatCurrency(nextBid)}`));
    } finally {
      setSubmittingBid(false);
    }
  }

  return (
    <div className="page-shell">
      {soldOverlay ? (
        <div className="sold-overlay">
          <div className="sold-overlay-card">
            <p className="eyebrow">Sold</p>
            <h2>已成交</h2>
            <p>{soldOverlay.itemName}</p>
            <p className="muted">成交价: {formatCurrency(soldOverlay.price)}</p>
            <p className="muted">5 秒后自动返回直播间</p>
          </div>
        </div>
      ) : null}

      <header className="hero hero-user">
        <div className="stack gap-sm">
          <p className="eyebrow">Live Room</p>
          <h1>{roomDetail.title}</h1>
          <p className="muted">
            账号: {session.user.username} | 房间状态: {roomDetail.status} | 我的排名: {myRank?.rank || '未上榜'}
          </p>
        </div>

        <div className="hero-actions">
          <Link className="ghost-button" to="/">
            返回直播列表
          </Link>
          <Link className="ghost-button" to="/admin">
            后台端
          </Link>
          <button className="ghost-button" onClick={onLogout}>
            退出
          </button>
        </div>
      </header>

      <main className="room-layout">
        <section className="video-panel">
          <div className="video-frame">
            <div className="video-glow" />
            <div>
              <p className="eyebrow">Live Preview</p>
              <h3>当前直播拍卖画面</h3>
              <p className="muted">一场直播可以串行拍卖多件商品。只有当前拍品支持实时出价。</p>
            </div>
          </div>

          <div className={`countdown-card ${room.remainingMs !== null && room.remainingMs < 15000 ? 'danger' : ''}`}>
            <div className="stack gap-sm">
              <span>当前拍品剩余时间</span>
              <small className="muted">{currentStatusLabel}</small>
            </div>
            <strong>{room.remainingMs !== null ? formatRemaining(room.remainingMs) : '--:--'}</strong>
          </div>

          <div className="panel">
            <h3>实时消息流</h3>
            <div className="message-feed">
              {messages.length
                ? messages.map((message, index) => <p key={`${message}-${index}`}>{message}</p>)
                : <p className="muted">等待竞拍动态...</p>}
            </div>
          </div>
        </section>

        <section className="panel info-panel">
          {auction ? (
            <>
              <div className="product-card">
                <img src={auction.item?.imageUrl || 'https://dummyimage.com/640x360/e7d7b1/1f1711&text=Auction+Item'} alt={auction.item?.name} />
                <div className="stack gap-sm">
                  <p className="eyebrow">当前拍卖商品</p>
                  <h2>{auction.item?.name}</h2>
                  <p>{auction.item?.description}</p>
                  <p className="muted">开始时间: {formatTime(auction.startTime)}</p>
                  <p className="muted">结束时间: {formatTime(auction.endTime)}</p>
                </div>
              </div>

              <div className="stats-grid">
                <article>
                  <span>当前最高价</span>
                  <strong>{formatCurrency(auction.currentPrice)}</strong>
                </article>
                <article>
                  <span>加价幅度</span>
                  <strong>{formatCurrency(auction.incrementAmount)}</strong>
                </article>
                <article>
                  <span>封顶价</span>
                  <strong>{formatCurrency(auction.ceilingPrice)}</strong>
                </article>
                <article>
                  <span>状态</span>
                  <strong>{auction.status}</strong>
                </article>
              </div>

              <div className="bid-box">
                <div className="bid-box-header">
                  <div>
                    <p className="eyebrow">Bid Action</p>
                    <h3>{auction.highestBidderId === session.user.id ? '当前领先' : '准备出价'}</h3>
                    <p className="muted bid-hint">当前建议出价: {formatCurrency(suggestedBid || quickPrice)}</p>
                    {isBidTooLow ? <p className="muted bid-hint">{bidValidation.message}</p> : null}
                    {bidCooldown.isCoolingDown ? (
                      <p className="muted bid-hint">成功出价后冷却中: {(bidCooldown.remainingMs / 1000).toFixed(1)}s</p>
                    ) : null}
                  </div>

                  <label className="toggle">
                    <input type="checkbox" checked={soundOn} onChange={(event) => setSoundOn(event.target.checked)} />
                    <span>提示反馈</span>
                  </label>
                </div>

                <div className="bid-actions">
                  <input
                    type="number"
                    min={quickPrice}
                    value={bidPrice}
                    onChange={(event) => setBidPrice(event.target.value)}
                    placeholder={`至少 ${formatCurrency(quickPrice)}`}
                    disabled={!canBid || submittingBid}
                  />
                  <button className="ghost-button" onClick={() => setBidPrice(String(quickPrice))} disabled={!canBid || submittingBid}>
                    快捷加价
                  </button>
                  <button className="ghost-button" onClick={() => setBidPrice(String(suggestedBid || quickPrice))} disabled={!canBid || submittingBid}>
                    一键采用推荐价
                  </button>
                  <button className="primary-button" onClick={handleBidSubmit} disabled={bidButtonDisabled}>
                    {canBid
                      ? (submittingBid ? '提交中...' : '立即出价')
                      : (soldOverlay
                        ? '已成交'
                        : (countdownEnded
                          ? '竞拍已结束'
                          : (bidCooldown.isCoolingDown ? `冷却中 ${((bidCooldown.remainingMs || 0) / 1000).toFixed(1)}s` : '等待开拍')))}
                  </button>
                </div>
              </div>

              <div className="ranking-panel">
                <div className="row-between">
                  <h3>实时排行榜</h3>
                  <p className="muted">仅显示前 10 位，时间戳精确到毫秒。</p>
                </div>
                <div className="stack gap-sm">
                  {ranking.slice(0, 10).map((entry) => (
                    <article key={`${entry.userId}-${entry.rank}`} className={`ranking-row ${entry.userId === session.user.id ? 'mine' : ''}`}>
                      <span>#{entry.rank}</span>
                      <span>
                        {entry.displayName || entry.username}
                        <small className="ranking-time">{formatBidTime(entry.bidAt)}</small>
                      </span>
                      <strong>{formatCurrency(entry.bidPrice)}</strong>
                    </article>
                  ))}
                  {!ranking.length ? <p className="muted">暂无出价</p> : null}
                </div>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <h3>当前没有正在拍卖的商品</h3>
              <p className="muted">你仍然可以先查看本直播间待开拍的商品信息。</p>
            </div>
          )}

          <div className="panel sub-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Coming Next</p>
                <h3>即将开拍</h3>
              </div>
              <span className="muted">{roomDetail.upcomingAuctions.length} 件待拍商品</span>
            </div>

            <div className="stack gap-sm">
              {roomDetail.upcomingAuctions.map((item) => (
                <article key={item.id} className={`auction-row stacked-card ${String(selectedPreviewId || previewAuction?.id || '') === String(item.id) ? 'active-preview' : ''}`}>
                  <div className="auction-main">
                    <h4>{item.item?.name}</h4>
                    <p className="muted">预计开始: {formatTime(item.startTime)}</p>
                    <p className="muted">起拍价: {formatCurrency(item.startingPrice)}</p>
                  </div>
                  <div className="row-actions">
                    <button className="ghost-button" onClick={() => setSelectedPreviewId(item.id)}>
                      去看看
                    </button>
                  </div>
                </article>
              ))}
              {!roomDetail.upcomingAuctions.length ? <p className="muted">暂无待拍商品</p> : null}
            </div>

            {previewAuction ? (
              <div className="preview-card">
                <div className="product-card">
                  <img src={previewAuction.item?.imageUrl || 'https://dummyimage.com/640x360/e7d7b1/1f1711&text=Upcoming'} alt={previewAuction.item?.name} />
                  <div className="stack gap-sm">
                    <p className="eyebrow">Preview</p>
                    <h3>{previewAuction.item?.name}</h3>
                    <p>{previewAuction.item?.description}</p>
                    <p className="muted">预计开拍: {formatTime(previewAuction.startTime)}</p>
                    <p className="muted">封顶价: {formatCurrency(previewAuction.ceilingPrice)}</p>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className="panel sub-panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Ended Lots</p>
                <h3>已结束拍品</h3>
              </div>
              <span className="muted">{roomDetail.endedAuctions.length} 件</span>
            </div>

            <div className="stack gap-sm">
              {roomDetail.endedAuctions.map((item) => (
                <article key={item.id} className="auction-row ended-card">
                  <div className="auction-main">
                    <div className="row-between">
                      <h4>{item.item?.name}</h4>
                      <span className="status-pill status-ended">已结束</span>
                    </div>
                    <p className="muted">{displayEndedPriceLabel(item.status)}: {formatCurrency(item.displayPrice)}</p>
                    <p className="muted">结果: {item.resultMessage || item.status}</p>
                  </div>
                </article>
              ))}
              {!roomDetail.endedAuctions.length ? <p className="muted">暂无已结束拍品</p> : null}
            </div>
          </div>

          {auction?.status === 'SOLD' ? (
            <div className="result-panel">
              <h3>当前拍品竞拍结束</h3>
              <p>{auction.resultMessage || '竞拍已成交'}</p>
              <button
                className="primary-button"
                onClick={async () => {
                  try {
                    const orders = await listOrders();
                    const order = orders.find((item) => item.auctionId === auction.id);
                    if (order && order.buyerId === session.user.id) {
                      await payOrder(order.id);
                      setMessages((current) => prependMessage(current, '支付完成'));
                    }
                  } catch (error) {
                    setMessages((current) => prependMessage(current, `支付失败: ${error.message}`));
                  }
                }}
              >
                去支付
              </button>
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}

export default UserRoom;
