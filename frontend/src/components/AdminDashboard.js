const React = require('react');
const { Link, useNavigate } = require('react-router-dom');
const { listAuctions, createAuction, startAuction, cancelAuction, listOrders } = require('../lib/api');
const AuctionForm = require('./AuctionForm');

function AdminDashboard({ session, onLogout }) {
  const [auctions, setAuctions] = React.useState([]);
  const [orders, setOrders] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const navigate = useNavigate();

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [auctionData, orderData] = await Promise.all([listAuctions(), listOrders()]);
      setAuctions(auctionData);
      setOrders(orderData);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (payload) => {
    setSaving(true);
    setMessage('');
    try {
      const created = await createAuction(payload);
      setMessage('竞拍创建成功');
      setAuctions((current) => [created, ...current]);
    } catch (error) {
      setMessage(error.message || '创建失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-shell">
      <header className="hero hero-admin">
        <div>
          <p className="eyebrow">主播 / 商家后台</p>
          <h1>竞拍发布与监控大屏</h1>
          <p className="muted">账号：{session.user.username}，可直接创建、开始、取消竞拍并查看成交订单。</p>
        </div>
        <div className="hero-actions">
          <Link className="ghost-button" to="/">切换用户端</Link>
          <button className="ghost-button" onClick={onLogout}>退出</button>
        </div>
      </header>

      <main className="layout-two">
        <AuctionForm onSubmit={handleCreate} loading={saving} />

        <section className="panel">
          <h3>竞拍商品列表</h3>
          {message ? <p className="info-text">{message}</p> : null}
          {loading ? <p>加载中...</p> : (
            <div className="stack gap-md">
              {auctions.map((auction) => (
                <article className="auction-row" key={auction.id}>
                  <div>
                    <h4>{auction.title}</h4>
                    <p>{auction.item?.name}</p>
                    <p className="muted">状态：{auction.status} | 当前价：¥{auction.currentPrice}</p>
                  </div>
                  <div className="row-actions">
                    <button className="ghost-button" onClick={() => navigate(`/room/${auction.id}`)}>用户端预览</button>
                    <button
                      className="primary-button"
                      onClick={async () => {
                        await startAuction(auction.id);
                        await load();
                      }}
                    >
                      开始
                    </button>
                    <button
                      className="danger-button"
                      onClick={async () => {
                        await cancelAuction(auction.id);
                        await load();
                      }}
                    >
                      取消
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="panel span-all">
          <h3>成交订单列表</h3>
          <div className="order-grid">
            {orders.map((order) => (
              <article className="order-card" key={order.id}>
                <p className="eyebrow">订单 #{order.id}</p>
                <h4>{order.item?.name}</h4>
                <p>成交价：¥{order.finalPrice}</p>
                <p>买家：{order.buyer?.displayName || order.buyer?.username}</p>
                <p className="muted">支付状态：{order.paymentStatus}</p>
              </article>
            ))}
            {!orders.length ? <p className="muted">暂无成交订单</p> : null}
          </div>
        </section>
      </main>
    </div>
  );
}

module.exports = AdminDashboard;
