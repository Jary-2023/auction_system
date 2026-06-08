# Frontend / Backend Pipeline Design

## Goals

- Keep live auction flows responsive under H5/mobile constraints
- Reduce unnecessary frontend rerenders
- Separate read-heavy query paths from write-heavy mutation paths
- Make realtime updates incremental instead of full-page refreshes

## Frontend Threading / Rendering Strategy

### 1. State split by update frequency

- `session / auth / profile`
  - low frequency
  - keep in session context
- `auction detail / bid history / comments / likes / reminder / favorite`
  - high frequency
  - keep local to page or scoped store
- `merchant working tables`
  - medium frequency
  - page-level state + memoized selectors

### 2. Partial realtime rendering

- Realtime messages only patch these slices:
  - current price
  - ranking / bid history
  - likes
  - countdown
  - live room online counts
- Do not refetch full detail page after each event
- Use `memo`, `useMemo`, `useCallback` on:
  - list rows
  - modal field groups
  - queue panels
  - merchant tables

### 3. Component boundaries

- Static blocks do not subscribe to socket state
- Realtime blocks are isolated:
  - `BidHistoryPanel`
  - `LiveChatPanel`
  - `AuctionPricePanel`
  - `MerchantQueuePanel`

### 4. Rendering rules

- Immutable list replacement only when row order changes
- Field-level patch when only one metric changes
- Table filters and derived views use memoized selectors
- Modal forms keep local state; close on success, not on every external refresh

### 5. Suggested next optimization

- Introduce Zustand slices:
  - `useAuctionRealtimeStore`
  - `useMerchantWorkspaceStore`
- Use selector-based subscription to avoid parent page rerenders

## Backend Pipeline Design

### 1. Command / Query split

- Query APIs
  - desktop lists
  - user lots
  - order detail
  - merchant live room summary
- Command APIs
  - place bid
  - start / pause / cancel auction
  - create lot
  - schedule lot
  - update order fulfillment

### 2. Realtime event pipeline

1. HTTP/WebSocket command enters backend
2. validate auth + business rule
3. write DB / Redis state
4. emit domain event
5. websocket fanout only changed payload
6. frontend applies local patch

### 3. Recommended backend layers

- `routes`
  - transport only
- `services`
  - business orchestration
- `domain events`
  - bid accepted
  - price changed
  - auction ended
  - comment added
  - order paid
- `read models`
  - list-friendly response shapes

### 4. Read/write storage split

- PostgreSQL
  - source of truth
  - users, items, auctions, bids, orders, finance
- Redis
  - current price
  - ranking cache
  - countdown snapshot
  - online metrics
- WebSocket
  - fanout incremental updates only

### 5. Job pipeline

- scheduled jobs
  - auto start auction
  - auto finish auction
  - auto start next lot
- async jobs
  - notification delivery
  - search index sync
  - settlement generation

## Deployment Pipeline

### CI

1. install deps
2. lint
3. typecheck
4. backend tests
5. frontend build
6. docker image build

### CD

1. run DB migrations
2. deploy backend
3. warm Redis keys
4. deploy frontend static assets
5. health checks
6. websocket smoke test

## Immediate Codebase Actions

### Frontend

- move merchant workspace state to dedicated store
- split live auction page into memoized panels
- add virtualized list if comments / bids exceed threshold

### Backend

- add event bus abstraction over direct websocket calls
- add background worker entry for notifications / settlements
- add read-model aggregation for merchant workspace dashboard
