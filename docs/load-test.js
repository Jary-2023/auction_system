const http = require('http');

function sendBid({ auctionId, token, bidPrice, idempotencyKey }) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: 'localhost',
      port: 3001,
      path: `/api/auctions/${auctionId}/bids`,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });

    req.on('error', reject);
    req.write(JSON.stringify({ bidPrice, idempotencyKey }));
    req.end();
  });
}

async function main() {
  const bids = [];
  for (let index = 0; index < 20; index += 1) {
    bids.push(sendBid({
      auctionId: 1,
      token: 'replace-with-real-token',
      bidPrice: 1000 + (index * 100),
      idempotencyKey: `load-${Date.now()}-${index}`,
    }));
  }

  const result = await Promise.allSettled(bids);
  console.log(result);
}

main().catch(console.error);
