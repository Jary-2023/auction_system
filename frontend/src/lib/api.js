const { readSession } = require('./session');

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

  const data = await response.json();
  if (!response.ok) {
    const message = data?.error?.message || 'Request failed';
    const error = new Error(message);
    error.code = data?.error?.code;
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

function getAuction(auctionId) {
  return request(`/api/auctions/${auctionId}`);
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

module.exports = {
  login,
  listAuctions,
  getAuction,
  createAuction,
  updateAuction,
  startAuction,
  cancelAuction,
  placeBid,
  getRanking,
  listOrders,
  payOrder,
};
