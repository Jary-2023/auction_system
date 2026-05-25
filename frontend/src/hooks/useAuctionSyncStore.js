import React from 'react';

function createDefaultRoomState() {
  return {
    version: 0,
    auction: null,
    ranking: [],
    countdown: null,
    myBidState: null,
    socketMeta: {
      connected: false,
      lastServerTime: 0,
      lastSnapshotAt: null,
    },
  };
}

function shouldIgnoreEvent(currentVersion, nextVersion) {
  if (nextVersion === undefined || nextVersion === null) {
    return false;
  }
  return Number(nextVersion) <= Number(currentVersion || 0);
}

export function useAuctionSyncStore() {
  const [rooms, setRooms] = React.useState({});

  const applySnapshot = React.useCallback((auctionId, snapshot) => {
    setRooms((current) => ({
      ...current,
      [auctionId]: {
        version: Number(snapshot.version || 0),
        auction: snapshot.auction,
        ranking: snapshot.ranking || [],
        countdown: snapshot.countdown || null,
        myBidState: snapshot.myBidState || null,
        socketMeta: {
          connected: true,
          lastServerTime: snapshot.serverTime || Date.now(),
          lastSnapshotAt: Date.now(),
        },
      }
    }));
  }, []);

  const applyDelta = React.useCallback((auctionId, version, updater) => {
    setRooms((current) => {
      const prev = current[auctionId] || createDefaultRoomState();
      if (shouldIgnoreEvent(prev.version, version)) {
        return current;
      }

      return {
        ...current,
        [auctionId]: updater(prev, Number(version || prev.version || 0))
      };
    });
  }, []);

  const markConnected = React.useCallback((auctionId, connected) => {
    setRooms((current) => {
      const prev = current[auctionId] || createDefaultRoomState();
      return {
        ...current,
        [auctionId]: {
          ...prev,
          socketMeta: {
            ...prev.socketMeta,
            connected,
          }
        }
      };
    });
  }, []);

  return {
    rooms,
    applySnapshot,
    applyDelta,
    markConnected,
  };
}
