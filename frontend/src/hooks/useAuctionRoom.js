import React from 'react';
import { connectSocket } from '../lib/socket';
import { getRemainingMs } from '../lib/countdown';
import { useAuctionSyncStore } from './useAuctionSyncStore';

export function useAuctionRoom(auctionId, onEvent = {}) {
  const { rooms, applySnapshot, applyDelta, markConnected } = useAuctionSyncStore();
  const roomState = auctionId ? (rooms[String(auctionId)] || null) : null;

  React.useEffect(() => {
    if (!auctionId) {
      return undefined;
    }

    const roomKey = String(auctionId);
    const socket = connectSocket();
    const lastVersion = rooms[roomKey]?.version || 0;
    socket.emit('auction:join', {
      auctionId,
      lastVersion,
    });
    markConnected(roomKey, true);

    const handleSnapshot = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      applySnapshot(roomKey, payload);
      onEvent.snapshot?.(payload);
    };

    const handlePriceChanged = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      applyDelta(roomKey, payload.version, (prev, version) => ({
        ...prev,
        version,
        auction: prev.auction ? {
          ...prev.auction,
          currentPrice: payload.currentPrice,
          highestBidderId: payload.highestBidderId,
        } : prev.auction,
        socketMeta: {
          ...prev.socketMeta,
          lastServerTime: payload.serverTime || Date.now(),
        }
      }));
      onEvent.priceChanged?.(payload);
    };

    const handleRankingChanged = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      applyDelta(roomKey, payload.version, (prev, version) => ({
        ...prev,
        version,
        ranking: payload.ranking || [],
        socketMeta: {
          ...prev.socketMeta,
          lastServerTime: payload.serverTime || Date.now(),
        }
      }));
      onEvent.rankingChanged?.(payload);
    };

    const handleCountdownSync = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      applyDelta(roomKey, payload.version, (prev, version) => ({
        ...prev,
        version,
        countdown: payload,
        auction: prev.auction ? {
          ...prev.auction,
          endTime: payload.endTime,
        } : prev.auction,
        socketMeta: {
          ...prev.socketMeta,
          lastServerTime: payload.serverTime || Date.now(),
        }
      }));
      onEvent.countdownSync?.(payload);
    };

    const handleStatusChanged = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      applyDelta(roomKey, payload.version, (prev, version) => ({
        ...prev,
        version,
        auction: prev.auction ? {
          ...prev.auction,
          status: payload.status,
          resultMessage: payload.resultMessage || '',
        } : prev.auction,
        socketMeta: {
          ...prev.socketMeta,
          lastServerTime: payload.serverTime || Date.now(),
        }
      }));
      onEvent.statusChanged?.(payload);
    };

    const handleBidPending = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      applyDelta(roomKey, payload.version, (prev, version) => ({
        ...prev,
        version: Number(version || prev.version || 0),
        myBidState: {
          type: 'pending',
          bidPrice: payload.bidPrice,
          windowId: payload.windowId,
          recommendedBid: payload.recommendedBid,
          serverTime: payload.serverTime,
        }
      }));
      onEvent.bidPending?.(payload);
    };

    const handleBidSettled = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      onEvent.bidSettled?.(payload);
    };

    const handleWindowResults = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      applyDelta(roomKey, payload.version, (prev, version) => ({
        ...prev,
        version,
        myBidState: prev.myBidState,
        socketMeta: {
          ...prev.socketMeta,
          lastServerTime: payload.serverTime || Date.now(),
        }
      }));
      onEvent.windowResults?.(payload);
    };

    const handleOverbid = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      onEvent.overbid?.(payload);
    };

    const handleResult = (payload) => {
      if (String(payload.auctionId) !== roomKey) {
        return;
      }
      applyDelta(roomKey, payload.version, (prev, version) => ({
        ...prev,
        version,
        auction: prev.auction ? {
          ...prev.auction,
          status: payload.status,
          resultMessage: payload.resultMessage || '',
          currentPrice: payload.currentPrice,
          highestBidderId: payload.highestBidderId,
          endTime: payload.endTime,
        } : prev.auction,
        socketMeta: {
          ...prev.socketMeta,
          lastServerTime: payload.serverTime || Date.now(),
        }
      }));
      onEvent.result?.(payload);
    };

    const handleError = (payload) => {
      onEvent.error?.(payload);
    };

    socket.on('auction:snapshot', handleSnapshot);
    socket.on('auction:price_changed', handlePriceChanged);
    socket.on('auction:ranking_changed', handleRankingChanged);
    socket.on('auction:countdown_sync', handleCountdownSync);
    socket.on('auction:status_changed', handleStatusChanged);
    socket.on('auction:bid_pending', handleBidPending);
    socket.on('auction:bid_settled', handleBidSettled);
    socket.on('auction:window_results', handleWindowResults);
    socket.on('auction:overbid', handleOverbid);
    socket.on('auction:result', handleResult);
    socket.on('auction:error', handleError);

    return () => {
      markConnected(roomKey, false);
      socket.off('auction:snapshot', handleSnapshot);
      socket.off('auction:price_changed', handlePriceChanged);
      socket.off('auction:ranking_changed', handleRankingChanged);
      socket.off('auction:countdown_sync', handleCountdownSync);
      socket.off('auction:status_changed', handleStatusChanged);
      socket.off('auction:bid_pending', handleBidPending);
      socket.off('auction:bid_settled', handleBidSettled);
      socket.off('auction:window_results', handleWindowResults);
      socket.off('auction:overbid', handleOverbid);
      socket.off('auction:result', handleResult);
      socket.off('auction:error', handleError);
    };
  }, [auctionId, applySnapshot, applyDelta, markConnected, onEvent, rooms]);

  const remainingMs = roomState?.countdown
    ? getRemainingMs(roomState.countdown.endTime, roomState.countdown.serverTime, roomState.countdown.remainingMs)
    : null;

  return {
    roomState,
    auction: roomState?.auction || null,
    ranking: roomState?.ranking || [],
    myBidState: roomState?.myBidState || null,
    countdown: roomState?.countdown || null,
    remainingMs,
    socketMeta: roomState?.socketMeta || null,
  };
}
