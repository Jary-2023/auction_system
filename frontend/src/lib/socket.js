import io from 'socket.io-client';
import { readSession } from './session';

let socket;

function getSocket() {
  if (!socket) {
    socket = io('/', {
      path: '/socket.io',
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

export {
  getSocket,
  connectSocket,
  disconnectSocket,
};
