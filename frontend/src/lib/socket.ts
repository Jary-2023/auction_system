import { io, type Socket } from 'socket.io-client';
import { readSession } from './session';

let socket: Socket | null = null;

export function getSocket() {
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

export function connectSocket() {
  const client = getSocket();
  const session = readSession();
  client.auth = { token: session?.token ?? null };

  if (!client.connected) {
    client.connect();
  }

  return client;
}

export function disconnectSocket() {
  if (socket?.connected) {
    socket.disconnect();
  }
}
