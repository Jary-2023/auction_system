import { readSession } from './session';

async function request(path, options = {}) {
  const session = readSession();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const rawText = await response.text();
  let data = null;

  if (rawText) {
    if (contentType.includes('application/json')) {
      data = JSON.parse(rawText);
    } else {
      try {
        data = JSON.parse(rawText);
      } catch (_error) {
        data = { rawText };
      }
    }
  }

  if (!response.ok) {
    const message = data?.error?.message || data?.rawText || `Request failed with status ${response.status}`;
    const error = new Error(message);
    error.code = data?.error?.code;
    error.status = response.status;
    error.details = data?.error?.details || null;
    throw error;
  }

  return data;
}

function login(payload) {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

function listAuctions() {
  return request('/api/auctions');
}

function listLiveRooms() {
  return request('/api/auctions/live-rooms');
}

function uploadImage(payload) {
  return request('/api/uploads/image', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

function getAuction(auctionId) {
  return request(`/api/auctions/${auctionId}`);
}

function getLiveRoom(liveRoomId) {
  return request(`/api/auctions/live-rooms/${liveRoomId}`);
}

function updateLiveRoom(liveRoomId, payload) {
  return request(`/api/auctions/live-rooms/${liveRoomId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

function createAuction(payload) {
  return request('/api/auctions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

function updateAuction(auctionId, payload) {
  return request(`/api/auctions/${auctionId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

function startAuction(auctionId) {
  return request(`/api/auctions/${auctionId}/start`, {
    method: 'POST',
  });
}

function cancelAuction(auctionId) {
  return request(`/api/auctions/${auctionId}/cancel`, {
    method: 'POST',
  });
}

function placeBid(auctionId, payload) {
  return request(`/api/auctions/${auctionId}/bids`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

function getRanking(auctionId) {
  return request(`/api/auctions/${auctionId}/ranking`);
}

function listOrders() {
  return request('/api/orders');
}

function payOrder(orderId) {
  return request(`/api/orders/${orderId}/pay`, {
    method: 'POST',
  });
}

function updateOrderFulfillment(orderId, payload) {
  return request(`/api/orders/${orderId}/fulfillment`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export {
  login,
  listAuctions,
  listLiveRooms,
  uploadImage,
  getAuction,
  getLiveRoom,
  updateLiveRoom,
  createAuction,
  updateAuction,
  startAuction,
  cancelAuction,
  placeBid,
  getRanking,
  listOrders,
  payOrder,
  updateOrderFulfillment,
};
