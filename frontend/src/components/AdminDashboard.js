import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  cancelAuction,
  createAuction,
  listLiveRooms,
  listOrders,
  payOrder,
  startAuction,
  updateAuction,
  updateLiveRoom,
  updateOrderFulfillment,
} from '../lib/api';
import AuctionForm from './AuctionForm';

function formatTime(value) {
  if (!value) {
    return '--';
  }
  return new Date(value).toLocaleString();
}

function formatCurrency(value) {
  return `¥${Number(value || 0).toLocaleString()}`;
}

function toDateTimeLocal(value) {
  if (!value) {
    return '';
  }
  const date = new Date(value);
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

function buildOrderSummary(orders) {
  const totalRevenue = orders.reduce((sum, order) => sum + Number(order.finalPrice || 0), 0);
  const paidCount = orders.filter((order) => order.paymentStatus === 'PAID').length;
  const pendingCount = orders.filter((order) => order.paymentStatus !== 'PAID').length;

  return {
    totalRevenue,
    totalOrders: orders.length,
    paidCount,
    pendingCount,
  };
}

function buildAuctionEditInitialValue(item, room) {
  return {
    liveRoomId: item.liveRoomId || room.id,
    liveRoomTitle: item.liveRoomTitle || room.title,
    autoStartNextLotEnabled: Boolean(item.autoStartNextLotEnabled),
    autoStartNextLotDelaySeconds: Number(item.autoStartNextLotDelaySeconds || 5),
    lotOrder: Number(item.lotOrder || 1),
    title: item.title || '',
    itemName: item.item?.name || '',
    imageUrl: item.item?.imageUrl || '',
    description: item.item?.description || '',
    startingPrice: Number(item.startingPrice || 0),
    incrementAmount: Number(item.incrementAmount || 0),
    ceilingPrice: Number(item.ceilingPrice || 0),
    startTime: toDateTimeLocal(item.startTime),
    endTime: toDateTimeLocal(item.endTime),
    extensionSeconds: Number(item.extensionSeconds || 15),
    extensionTriggerSeconds: Number(item.extensionTriggerSeconds || 20),
    status: item.status === 'DRAFT' ? 'DRAFT' : 'SCHEDULED',
  };
}

function FulfillmentEditor({ order, onSave, saving }) {
  const [form, setForm] = React.useState({
    shippingStatus: order.shippingStatus || 'PENDING',
    sellerNote: order.sellerNote || '',
    receiverName: order.receiverName || '',
    receiverPhone: order.receiverPhone || '',
    receiverAddress: order.receiverAddress || '',
  });

  React.useEffect(() => {
    setForm({
      shippingStatus: order.shippingStatus || 'PENDING',
      sellerNote: order.sellerNote || '',
      receiverName: order.receiverName || '',
      receiverPhone: order.receiverPhone || '',
      receiverAddress: order.receiverAddress || '',
    });
  }, [order]);

  const updateField = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  return (
    <div className="fulfillment-box">
      <div className="section-heading">
        <strong>履约信息</strong>
        <span className="muted">补充发货状态、卖家备注和模拟收货信息。</span>
      </div>

      <label>
        发货状态
        <select value={form.shippingStatus} onChange={(event) => updateField('shippingStatus', event.target.value)}>
          <option value="PENDING">待付款</option>
          <option value="PREPARING">备货中</option>
          <option value="SHIPPED">已发货</option>
          <option value="DELIVERED">已签收</option>
        </select>
      </label>

      <label>
        商家备注
        <textarea rows={3} value={form.sellerNote} onChange={(event) => updateField('sellerNote', event.target.value)} />
      </label>

      <label>
        收货人
        <input value={form.receiverName} onChange={(event) => updateField('receiverName', event.target.value)} />
      </label>

      <label>
        联系电话
        <input value={form.receiverPhone} onChange={(event) => updateField('receiverPhone', event.target.value)} />
      </label>

      <label>
        收货地址
        <textarea rows={3} value={form.receiverAddress} onChange={(event) => updateField('receiverAddress', event.target.value)} />
      </label>

      <button className="ghost-button" onClick={() => onSave(form)} disabled={saving}>
        {saving ? '保存中...' : '保存履约信息'}
      </button>
    </div>
  );
}

function AuctionEditModal({ room, auction, saving, onClose, onSave }) {
  if (!auction) {
    return null;
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(event) => event.stopPropagation()}>
        <div className="section-heading">
          <div>
            <p className="eyebrow">Lot Editor</p>
            <h3>编辑单个拍品规则</h3>
          </div>
          <button className="ghost-button" onClick={onClose}>
            关闭
          </button>
        </div>

        <AuctionForm
          initialValue={buildAuctionEditInitialValue(auction, room)}
          onSubmit={onSave}
          loading={saving}
          submitLabel="保存拍品规则"
        />
      </div>
    </div>
  );
}

function AuctionLotCard({
  item,
  onStart,
  onCancel,
  onPreview,
  onEdit,
  draggable,
  onDragStart,
  onDragOver,
  onDrop,
}) {
  const canStart = ['DRAFT', 'SCHEDULED'].includes(item.status);
  const canCancel = ['DRAFT', 'SCHEDULED', 'ACTIVE', 'EXTENDED'].includes(item.status);
  const canEdit = ['DRAFT', 'SCHEDULED'].includes(item.status);

  return (
    <article
      className={`auction-row stacked-card ${item.isEnded ? 'ended-card' : ''}`}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <div className="auction-main">
        <div className="row-between">
          <div>
            <h4>第 {item.lotOrder} 件: {item.item?.name || item.title}</h4>
            <p className="muted">{item.title}</p>
          </div>
          <span className={`status-pill status-${String(item.status || '').toLowerCase()}`}>{item.status}</span>
        </div>

        <div className="auction-meta-grid">
          <span>{item.displayLabel || '当前价'}: {formatCurrency(item.displayPrice ?? item.currentPrice)}</span>
          <span>加价幅度: {formatCurrency(item.incrementAmount)}</span>
          <span>开始时间: {formatTime(item.startTime)}</span>
          <span>结束时间: {formatTime(item.endTime)}</span>
        </div>
      </div>

      <div className="row-actions">
        <button className="ghost-button" onClick={() => onPreview(item.liveRoomId)}>
          预览直播间
        </button>
        <button className="ghost-button" onClick={() => onEdit(item)} disabled={!canEdit}>
          编辑规则
        </button>
        <button className="primary-button" onClick={() => onStart(item.id)} disabled={!canStart}>
          开始本拍品
        </button>
        <button className="danger-button" onClick={() => onCancel(item.id)} disabled={!canCancel}>
          取消本拍品
        </button>
      </div>
    </article>
  );
}

function LiveRoomManager({ room, onStart, onCancel, onPreview, onAddMore, onRefresh, onEditAuction }) {
  const [editingTitle, setEditingTitle] = React.useState(room.title);
  const [autoStartNextLotEnabled, setAutoStartNextLotEnabled] = React.useState(Boolean(room.autoStartNextLotEnabled));
  const [autoStartNextLotDelaySeconds, setAutoStartNextLotDelaySeconds] = React.useState(Number(room.autoStartNextLotDelaySeconds || 5));
  const [lotItems, setLotItems] = React.useState(room.auctions);
  const [draggingId, setDraggingId] = React.useState(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setEditingTitle(room.title);
    setAutoStartNextLotEnabled(Boolean(room.autoStartNextLotEnabled));
    setAutoStartNextLotDelaySeconds(Number(room.autoStartNextLotDelaySeconds || 5));
    setLotItems(room.auctions);
  }, [room]);

  const moveItem = (fromId, toId) => {
    if (!fromId || fromId === toId) {
      return;
    }

    const next = [...lotItems];
    const fromIndex = next.findIndex((item) => String(item.id) === String(fromId));
    const toIndex = next.findIndex((item) => String(item.id) === String(toId));
    if (fromIndex < 0 || toIndex < 0) {
      return;
    }

    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setLotItems(next.map((item, index) => ({ ...item, lotOrder: index + 1 })));
  };

  const persistRoom = async () => {
    setSaving(true);
    try {
      await updateLiveRoom(room.id, {
        liveRoomTitle: editingTitle,
        auctionOrder: lotItems.map((item) => item.id),
        autoStartNextLotEnabled,
        autoStartNextLotDelaySeconds: Number(autoStartNextLotDelaySeconds),
      });
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel live-room-admin-card">
      <div className="section-heading room-heading">
        <div className="stack gap-sm room-heading-main">
          <p className="eyebrow">Live Room</p>
          <input className="room-title-input" value={editingTitle} onChange={(event) => setEditingTitle(event.target.value)} />
          <div className="room-settings-grid">
            <label className="toggle">
              <input
                type="checkbox"
                checked={autoStartNextLotEnabled}
                onChange={(event) => setAutoStartNextLotEnabled(event.target.checked)}
              />
              <span>当前拍品结束后自动开始下一件</span>
            </label>

            <label>
              串场间隔秒数
              <input
                type="number"
                min="1"
                max="60"
                value={autoStartNextLotDelaySeconds}
                onChange={(event) => setAutoStartNextLotDelaySeconds(event.target.value)}
              />
            </label>
          </div>
          <span className="muted">可拖拽调整拍品顺序。保存后会更新整场直播的队列和自动串场配置。</span>
        </div>

        <div className="row-actions">
          <span className={`status-pill status-${String(room.status || '').toLowerCase()}`}>{room.status}</span>
          <button className="ghost-button" onClick={() => onAddMore(room)}>
            + 新增拍品
          </button>
          <button className="ghost-button" onClick={() => onPreview(room.id)}>
            打开直播间
          </button>
          <button className="primary-button" onClick={persistRoom} disabled={saving}>
            {saving ? '保存中...' : '保存直播间'}
          </button>
        </div>
      </div>

      <div className="stack gap-sm">
        {lotItems.map((item) => (
          <AuctionLotCard
            key={item.id}
            item={item}
            onStart={onStart}
            onCancel={onCancel}
            onPreview={onPreview}
            onEdit={(auction) => onEditAuction(room, auction)}
            draggable
            onDragStart={() => setDraggingId(item.id)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => {
              moveItem(draggingId, item.id);
              setDraggingId(null);
            }}
          />
        ))}
      </div>
    </section>
  );
}

function AdminDashboard({ session, onLogout }) {
  const [liveRooms, setLiveRooms] = React.useState([]);
  const [orders, setOrders] = React.useState([]);
  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState('');
  const [showCreateForm, setShowCreateForm] = React.useState(false);
  const [formInitialValue, setFormInitialValue] = React.useState(null);
  const [editingAuctionContext, setEditingAuctionContext] = React.useState(null);
  const [editingAuctionSaving, setEditingAuctionSaving] = React.useState(false);
  const [fulfillmentSavingId, setFulfillmentSavingId] = React.useState(null);

  const navigate = useNavigate();
  const location = useLocation();
  const currentView = location.pathname.startsWith('/admin/orders') ? 'orders' : 'auctions';
  const orderSummary = React.useMemo(() => buildOrderSummary(orders), [orders]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [roomData, orderData] = await Promise.all([listLiveRooms(), listOrders()]);
      setLiveRooms(roomData || []);
      setOrders(orderData || []);
    } catch (error) {
      setMessage(error.message || '加载后台数据失败');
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
      await createAuction(payload);
      setMessage('拍品已创建并加入直播间');
      setShowCreateForm(false);
      setFormInitialValue(null);
      await load();
    } catch (error) {
      setMessage(error.message || '创建拍品失败');
    } finally {
      setSaving(false);
    }
  };

  const handleStart = async (auctionId) => {
    setMessage('');
    try {
      await startAuction(auctionId);
      setMessage('拍品竞拍已开始');
      await load();
    } catch (error) {
      setMessage(`开始失败: ${error.message}`);
    }
  };

  const handleCancel = async (auctionId) => {
    setMessage('');
    try {
      await cancelAuction(auctionId);
      setMessage('拍品竞拍已取消');
      await load();
    } catch (error) {
      setMessage(`取消失败: ${error.message}`);
    }
  };

  const handlePay = async (orderId) => {
    setMessage('');
    try {
      await payOrder(orderId);
      setMessage('订单已标记为已支付');
      await load();
    } catch (error) {
      setMessage(`更新支付状态失败: ${error.message}`);
    }
  };

  const handleFulfillmentSave = async (orderId, payload) => {
    setMessage('');
    setFulfillmentSavingId(orderId);
    try {
      await updateOrderFulfillment(orderId, payload);
      setMessage('履约信息已更新');
      await load();
    } catch (error) {
      setMessage(`更新履约信息失败: ${error.message}`);
    } finally {
      setFulfillmentSavingId(null);
    }
  };

  const handleEditAuctionSave = async (payload) => {
    if (!editingAuctionContext) {
      return;
    }

    setEditingAuctionSaving(true);
    setMessage('');
    try {
      await updateAuction(editingAuctionContext.auction.id, payload);
      setEditingAuctionContext(null);
      setMessage('拍品规则已更新');
      await load();
    } catch (error) {
      setMessage(`更新拍品失败: ${error.message}`);
    } finally {
      setEditingAuctionSaving(false);
    }
  };

  return (
    <div className="page-shell">
      <header className="hero hero-admin">
        <div className="stack gap-sm">
          <p className="eyebrow">Merchant Console</p>
          <h1>直播间与拍品管理</h1>
          <p className="muted">当前账号: {session.user.username}。商家只能管理自己创建的直播间和拍品。</p>
        </div>

        <div className="hero-actions">
          <Link className="ghost-button" to="/">
            去用户端
          </Link>
          <button className="ghost-button" onClick={onLogout}>
            退出登录
          </button>
        </div>
      </header>

      <nav className="panel admin-nav">
        <div className="admin-nav-links">
          <button className={currentView === 'auctions' ? 'primary-button' : 'ghost-button'} onClick={() => navigate('/admin')}>
            直播间管理
          </button>
          <button className={currentView === 'orders' ? 'primary-button' : 'ghost-button'} onClick={() => navigate('/admin/orders')}>
            成交订单
          </button>
        </div>

        {currentView === 'auctions' ? (
          <button
            className="primary-button"
            onClick={() => {
              setShowCreateForm((value) => !value);
              if (!showCreateForm) {
                setFormInitialValue(null);
              }
            }}
          >
            {showCreateForm ? '收起新增面板' : '+ 新增拍品'}
          </button>
        ) : null}
      </nav>

      {message ? <p className="panel info-text">{message}</p> : null}

      {editingAuctionContext ? (
        <AuctionEditModal
          room={editingAuctionContext.room}
          auction={editingAuctionContext.auction}
          saving={editingAuctionSaving}
          onClose={() => setEditingAuctionContext(null)}
          onSave={handleEditAuctionSave}
        />
      ) : null}

      {currentView === 'auctions' ? (
        <main className="stack gap-md">
          {showCreateForm ? (
            <div className="admin-form-wrap">
              <AuctionForm
                initialValue={formInitialValue}
                onSubmit={handleCreate}
                loading={saving}
                submitLabel={formInitialValue ? '继续加入当前直播间' : '创建拍品并加入直播间'}
              />
            </div>
          ) : null}

          <section className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">My Live Rooms</p>
                <h3>直播间管理页</h3>
              </div>
              <span className="muted">共 {liveRooms.length} 个直播间</span>
            </div>

            {loading ? (
              <p>加载中...</p>
            ) : liveRooms.length ? (
              <div className="stack gap-md">
                {liveRooms.map((room) => (
                  <LiveRoomManager
                    key={room.id}
                    room={room}
                    onStart={handleStart}
                    onCancel={handleCancel}
                    onPreview={(roomId) => navigate(`/rooms/${roomId}`)}
                    onRefresh={load}
                    onEditAuction={(targetRoom, auction) => setEditingAuctionContext({ room: targetRoom, auction })}
                    onAddMore={(targetRoom) => {
                      setFormInitialValue({
                        liveRoomId: targetRoom.id,
                        liveRoomTitle: targetRoom.title,
                        autoStartNextLotEnabled: Boolean(targetRoom.autoStartNextLotEnabled),
                        autoStartNextLotDelaySeconds: Number(targetRoom.autoStartNextLotDelaySeconds || 5),
                        lotOrder: (targetRoom.auctions?.length || 0) + 1,
                        title: '',
                        itemName: '',
                        imageUrl: '',
                        description: '',
                        startingPrice: 0,
                        incrementAmount: 10,
                        ceilingPrice: 200,
                        startTime: '',
                        endTime: '',
                        extensionSeconds: 15,
                        extensionTriggerSeconds: 20,
                        status: 'DRAFT',
                      });
                      setShowCreateForm(true);
                    }}
                  />
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <h4>还没有直播间</h4>
                <p className="muted">点击右上角“新增拍品”创建直播间和第一件拍品，后续可继续往同一直播间追加商品。</p>
              </div>
            )}
          </section>
        </main>
      ) : (
        <main className="stack gap-md">
          <section className="stats-grid">
            <article>
              <span className="muted">成交订单数</span>
              <strong>{orderSummary.totalOrders}</strong>
            </article>
            <article>
              <span className="muted">成交总额</span>
              <strong>{formatCurrency(orderSummary.totalRevenue)}</strong>
            </article>
            <article>
              <span className="muted">已支付</span>
              <strong>{orderSummary.paidCount}</strong>
            </article>
            <article>
              <span className="muted">待付款 / 待发货</span>
              <strong>{orderSummary.pendingCount}</strong>
            </article>
          </section>

          <section className="panel">
            <div className="section-heading">
              <div>
                <p className="eyebrow">Order Board</p>
                <h3>成交订单</h3>
              </div>
              <span className="muted">自动记录成交时间、价格、买家账号和用户 ID，便于后续付款与发货。</span>
            </div>

            {loading ? (
              <p>加载中...</p>
            ) : orders.length ? (
              <div className="order-grid">
                {orders.map((order) => (
                  <article className="order-card order-card-visual" key={order.id}>
                    <p className="eyebrow">订单 #{order.id}</p>
                    <h4>{order.item?.name || order.auction?.title || '成交拍品'}</h4>
                    <p>成交时间: {formatTime(order.createdAt)}</p>
                    <p>成交价格: {formatCurrency(order.finalPrice)}</p>
                    <p>买家账号: {order.buyer?.username || '--'}</p>
                    <p>买家用户 ID: {order.buyer?.id || '--'}</p>
                    <p className="muted">支付状态: {order.paymentStatus}</p>

                    <div className="row-actions">
                      <button className="primary-button" onClick={() => handlePay(order.id)} disabled={order.paymentStatus === 'PAID'}>
                        {order.paymentStatus === 'PAID' ? '已支付' : '标记付款'}
                      </button>
                    </div>

                    <FulfillmentEditor
                      order={order}
                      saving={fulfillmentSavingId === order.id}
                      onSave={(payload) => handleFulfillmentSave(order.id, payload)}
                    />
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <h4>暂无成交订单</h4>
                <p className="muted">当直播间中的拍品成交后，系统会自动生成订单并同步到这里。</p>
              </div>
            )}
          </section>
        </main>
      )}
    </div>
  );
}

export default AdminDashboard;
