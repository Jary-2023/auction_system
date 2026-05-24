import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import AuctionDetail from './AuctionDetail';
import io from 'socket.io-client';

jest.mock('socket.io-client', () => {
  const handlers = {};
  const mockSocket = {
    emit: jest.fn(),
    on: jest.fn((event, handler) => {
      handlers[event] = handler;
    }),
    off: jest.fn((event) => {
      delete handlers[event];
    }),
  };
  const mockIo = jest.fn(() => mockSocket);
  mockIo.__handlers = handlers;
  mockIo.__mockSocket = mockSocket;
  return mockIo;
});

describe('AuctionDetail', () => {
  const mockAuction = {
    id: 1,
    itemName: 'Vintage Watch',
    description: 'A rare collectible watch.',
    startingPrice: 100,
    bidIncrement: 10,
    goLiveDate: '2026-05-24T10:00:00.000Z',
    duration: 60,
    status: 'active',
  };

  beforeEach(() => {
    io.__handlers.bid_update = undefined;
    io.__mockSocket.emit.mockClear();
    io.__mockSocket.on.mockClear();
    io.__mockSocket.off.mockClear();
    jest.clearAllMocks();
    global.fetch = jest.fn().mockResolvedValue({
      json: async () => mockAuction,
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  function renderDetail() {
    return render(
      <MemoryRouter initialEntries={['/auction/1']}>
        <Routes>
          <Route path="/auction/:auctionId" element={<AuctionDetail />} />
        </Routes>
      </MemoryRouter>
    );
  }

  test('loads auction details and renders title, description, and current highest bid', async () => {
    renderDetail();

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/auctions/1');
    });

    expect(await screen.findByText('Vintage Watch')).toBeInTheDocument();
    expect(screen.getByText('Description: A rare collectible watch.')).toBeInTheDocument();
    expect(screen.getByText('Current Highest Bid: $100')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /place bid/i })).toBeInTheDocument();
  });

  test('updates highest bid when bid_update event is received', async () => {
    renderDetail();

    await screen.findByText('Current Highest Bid: $100');

    let bidUpdateHandler;
    await waitFor(() => {
      const bidUpdateCall = io.__mockSocket.on.mock.calls.find(
        ([eventName]) => eventName === 'bid_update'
      );
      expect(bidUpdateCall).toBeTruthy();
      bidUpdateHandler = bidUpdateCall[1];
    });

    bidUpdateHandler({ auctionId: '1', newHighestBid: 150 });

    expect(await screen.findByText('Current Highest Bid: $150')).toBeInTheDocument();
  });

  test('submits a bid through socket emit when the amount is valid', async () => {
    renderDetail();

    await screen.findByText('Current Highest Bid: $100');

    const input = screen.getByPlaceholderText('Your bid amount');
    await userEvent.clear(input);
    await userEvent.type(input, '120');
    await userEvent.click(screen.getByRole('button', { name: /place bid/i }));

    expect(io.__mockSocket.emit).toHaveBeenCalledWith('place_bid', { auctionId: '1', bidAmount: 120 });
  });
});