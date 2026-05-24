function getRemainingMs(endTime, serverTime, remainingMs) {
  const drift = Date.now() - serverTime;
  return Math.max(0, remainingMs - drift);
}

function formatRemaining(ms) {
  const totalSeconds = Math.ceil(ms / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

module.exports = {
  getRemainingMs,
  formatRemaining,
};
