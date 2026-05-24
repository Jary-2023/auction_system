const io = require('socket.io-client');
const { readSession } = require('./session');

let socket;

function getSocket() {
  if (!socket) {
    socket = io('http://localhost:3001', {
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 5,
    });
  }
  return socket;
}

function connectSocket() {
  const session = readSession();
  const client = getSocket();
  client.auth = {
    token: session?.token || null,
  };
  if (!client.connected) {
    client.connect();
  }
  return client;
}

function disconnectSocket() {
  if (socket?.connected) {
    socket.disconnect();
  }
}

module.exports = {
  getSocket,
  connectSocket,
  disconnectSocket,
};
