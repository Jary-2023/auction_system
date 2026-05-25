import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { listLiveRooms } from '../lib/api';

function formatCurrency(value) {
  return `¥${Number(value || 0).toLocaleString()}`;
}

function LiveRoomList({ session, onLogout }) {
  const navigate = useNavigate();
  const [rooms, setRooms] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [message, setMessage] = React.useState('');

  React.useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const data = await listLiveRooms();
        setRooms(Array.isArray(data) ? data : []);
      } catch (error) {
        setMessage(error.message || '加载直播间列表失败');
      } finally {
        setLoading(false);
      }
    }

    load();
  }, []);

  return (
    <div className="page-shell">
      <header className="hero hero-user">
        <div className="stack gap-sm">
          <p className="eyebrow">Live Rooms</p>
          <h1>待直播与正在直播的竞拍列表</h1>
          <p className="muted">账号: {session.user.username}。先进入直播间，再查看当前拍品、待拍商品和已结束结果。</p>
        </div>

        <div className="hero-actions">
          <Link className="ghost-button" to="/admin">
            后台端
          </Link>
          <button className="ghost-button" onClick={onLogout}>
            退出
          </button>
        </div>
      </header>

      {message ? <p className="panel error-text">{message}</p> : null}

      <section className="panel">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Room Queue</p>
            <h3>直播间列表</h3>
          </div>
          <span className="muted">共 {rooms.length} 个直播间</span>
        </div>

        {loading ? (
          <p>加载中...</p>
        ) : (
          <div className="compact-auction-grid live-room-grid">
            {rooms.map((room) => (
              <article key={room.id} className={`compact-auction-card live-room-card ${room.status === 'ENDED' ? 'ended' : ''}`}>
                <div className="stack gap-sm">
                  <div className="row-between">
                    <h4>{room.title}</h4>
                    <span className={`status-pill status-${String(room.status || '').toLowerCase()}`}>{room.status}</span>
                  </div>

                  <p className="muted">拍品数量: {room.auctionCount}</p>

                  {room.currentAuction ? (
                    <div className="room-card-block">
                      <strong>当前拍品</strong>
                      <p>{room.currentAuction.item?.name}</p>
                      <p className="muted">当前价: {formatCurrency(room.currentAuction.currentPrice)}</p>
                    </div>
                  ) : (
                    <div className="room-card-block">
                      <strong>待直播</strong>
                      <p className="muted">
                        {room.upcomingAuctions.length
                          ? `即将拍卖 ${room.upcomingAuctions[0].item?.name || room.upcomingAuctions[0].title}`
                          : '本直播间暂无待拍商品'}
                      </p>
                    </div>
                  )}

                  {room.upcomingAuctions.length ? (
                    <p className="muted">即将开拍: {room.upcomingAuctions.length} 件</p>
                  ) : null}

                  <button className="primary-button" onClick={() => navigate(`/rooms/${room.id}`)}>
                    进入直播间
                  </button>
                </div>
              </article>
            ))}

            {!rooms.length ? (
              <div className="empty-state">
                <h4>暂无直播间</h4>
                <p className="muted">商家发布新的直播竞拍后，这里会自动出现。</p>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}

export default LiveRoomList;
