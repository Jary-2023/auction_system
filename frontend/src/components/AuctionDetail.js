import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import socket from '../socket';

const AuctionDetail = () => {
    const { auctionId } = useParams();
    const [auction, setAuction] = useState(null);
    const [highestBid, setHighestBid] = useState(0);
    const [bidAmount, setBidAmount] = useState('');
    const [overbid, setOverbid] = useState(false);
    const [prevHighestBidder, setPrevHighestBidder] = useState(null);

    useEffect(() => {
        fetch(`/api/auctions/${auctionId}`)
            .then(res => res.json())
            .then(data => {
                setAuction(data);
                setHighestBid(data.currentHighestBid ?? data.startingPrice);
            });

        socket.emit('join_auction', auctionId);

        const handleBidUpdate = (data) => {
            if (String(data.auctionId) === String(auctionId)) {
                const newBid = data.currentHighestBid ?? data.newHighestBid;
                const newBidder = data.highestBidderId ?? null;

                // check overbid: if I was previous highest bidder and now someone else is highest
                const myId = localStorage.getItem('userId');
                if (prevHighestBidder && myId && prevHighestBidder === myId && newBidder && newBidder !== myId) {
                    setOverbid(true);
                    setTimeout(() => setOverbid(false), 4000);
                }

                setPrevHighestBidder(newBidder);
                setHighestBid(newBid);
                setAuction((prev) => prev ? { ...prev, currentHighestBid: newBid, highestBidderId: newBidder } : prev);
            }
        };

        socket.on('bid_update', handleBidUpdate);

        socket.on('bid_error', (data) => {
            alert(data.message || 'Failed to place bid.');
        });

        return () => {
            socket.off('bid_update', handleBidUpdate);
            socket.off('bid_error');
        };
    }, [auctionId]);

    const handleBidSubmit = (e) => {
        e.preventDefault();
        const bidValue = parseFloat(bidAmount);
        if (isNaN(bidValue) || bidValue <= highestBid) {
            alert('Please enter a valid bid higher than the current highest bid.');
            return;
        }
        socket.emit('place_bid', { auctionId, bidAmount: bidValue });
        setBidAmount('');
    };

    return (
        <div>
            {auction && (
                <>
                    <h1>{auction.itemName}</h1>
                    <p>Description: {auction.description}</p>
                    <p>Current Highest Bid: ${highestBid} {auction.highestBidderId ? `(by ${auction.highestBidderId})` : ''}</p>
                    {overbid && <div style={{ color: 'red' }}>You've been overbid!</div>}
                    <form onSubmit={handleBidSubmit}>
                        <input
                            type="number"
                            value={bidAmount}
                            onChange={e => setBidAmount(e.target.value)}
                            placeholder="Your bid amount"
                        />
                        <button type="submit">Place Bid</button>
                    </form>
                </>
            )}
        </div>
    );
};

export default AuctionDetail;