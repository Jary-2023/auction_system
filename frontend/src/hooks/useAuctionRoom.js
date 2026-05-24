const React = require('react');
const { connectSocket } = require('../lib/socket');
const { getRemainingMs } = require('../lib/countdown');

function useAuctionRoom(auctionId, onEvent = {}) {
  const [countdown, setCountdown] = React.useState(null);

  React.useEffect(() => {
    if (!auctionId) {
      return undefined;
    }

    const socket = connectSocket();
    socket.emit('auction:join', auctionId);

    const handleUpdate = (payload) => {
      if (String(payload.auctionId) !== String(auctionId)) {
        return;
      }
      onEvent.update?.(payload);
    };

    const handleRanking = (payload) => {
      if (String(payload.auctionId) !== String(auctionId)) {
        return;
      }
      onEvent.ranking?.(payload);
    };

    const handleCountdown = (payload) => {
      if (String(payload.auctionId) !== String(auctionId)) {
        return;
      }
      setCountdown(payload);
      onEvent.countdown?.(payload);
    };

    const handleResult = (payload) => {
      if (String(payload.auctionId) !== String(auctionId)) {
        return;
      }
      onEvent.result?.(payload);
    };

    const handleExtended = (payload) => {
      if (String(payload.auctionId) !== String(auctionId)) {
        return;
      }
      onEvent.extended?.(payload);
    };

    const handleOverbid = (payload) => {
      if (String(payload.auctionId) !== String(auctionId)) {
        return;
      }
      onEvent.overbid?.(payload);
    };

    const handleError = (payload) => {
      onEvent.error?.(payload);
    };

    socket.on('auction:update', handleUpdate);
    socket.on('auction:ranking', handleRanking);
    socket.on('auction:countdown', handleCountdown);
    socket.on('auction:result', handleResult);
    socket.on('auction:extended', handleExtended);
    socket.on('auction:overbid', handleOverbid);
    socket.on('auction:error', handleError);

    return () => {
      socket.off('auction:update', handleUpdate);
      socket.off('auction:ranking', handleRanking);
      socket.off('auction:countdown', handleCountdown);
      socket.off('auction:result', handleResult);
      socket.off('auction:extended', handleExtended);
      socket.off('auction:overbid', handleOverbid);
      socket.off('auction:error', handleError);
    };
  }, [auctionId, onEvent]);

  const remainingMs = countdown ? getRemainingMs(countdown.endTime, countdown.serverTime, countdown.remainingMs) : null;

  return {
    countdown,
    remainingMs,
  };
}

module.exports = { useAuctionRoom };
