import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import AuctionList from './components/AuctionList';
import AuctionDetail from './components/AuctionDetail';
import CreateAuction from './components/CreateAuction';

function App() {
  return (
    <BrowserRouter>
      <div className="App">
        <Routes>
          <Route path="/" element={<AuctionList />} />
          <Route path="/create" element={<CreateAuction />} />
          <Route path="/auction/:auctionId" element={<AuctionDetail />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}

export default App;
