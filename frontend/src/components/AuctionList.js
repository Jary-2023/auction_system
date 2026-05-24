import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import socket from '../socket';

const AuctionList = () => {
    const [auctions, setAuctions] = useState([]);

    useEffect(() => {
        fetch('/api/auctions')
            .then(res => res.json())
            .then((data) => {
                setAuctions(data);
                        data.forEach((auction) => {
                            socket.emit('join_auction', String(auction.id));
                        });
            });

        const handleBidUpdate = (data) => {
            const newBid = data.currentHighestBid ?? data.newHighestBid;
            const newBidder = data.highestBidderId ?? null;
            setAuctions((prev) => prev.map((auction) => {
                if (String(auction.id) !== String(data.auctionId)) {
                    return auction;
                }
                return {
                    ...auction,
                    currentHighestBid: newBid,
                    highestBidderId: newBidder
                };
            }));
        };

        const handleAuctionListUpdate = (data) => {
            // auction_list_update uses same payload shape
            handleBidUpdate(data);
        };

        socket.on('bid_update', handleBidUpdate);
        socket.on('auction_list_update', handleAuctionListUpdate);

        return () => {
            socket.off('bid_update', handleBidUpdate);
            socket.off('auction_list_update', handleAuctionListUpdate);
        };
    }, []);

    return (
        <div>
            <h2>All Auctions</h2>
            <p>
                <Link to="/create">Create a new auction</Link>
            </p>
            <ul>
                {auctions.map(auction => (
                    <li key={auction.id}>
                        <Link to={`/auction/${auction.id}`}>
                            {auction.itemName} - Current: ${auction.currentHighestBid ?? auction.startingPrice} - Highest: {auction.highestBidderId ?? '—'} - Live: {new Date(auction.goLiveDate).toLocaleString()}
                        </Link>
                    </li>
                ))}
            </ul>
        </div>
    );
};

export default AuctionList;