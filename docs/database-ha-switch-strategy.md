# Database HA Design And Switch Strategy

## 1. Goal

This document defines the database high-availability design for the auction system under the current constraint:

- keep the existing bid/window settlement model unchanged
- do not move realtime price judgement onto replica reads
- prioritize correctness for bidding, payment, escrow, and settlement

The target is not "zero-feel failover". The target is:

- no false success on bid or payment during failover
- controlled degradation during database role switching
- clear read/write boundaries
- observable switch state for operations and defense review

## 2. Current Status

The current codebase is still effectively a single-writer transaction model at the application layer. Even though Redis and realtime resilience have been strengthened, database HA has not yet been formalized in deployment or connection-routing strategy.

That means the current gap is mainly in:

- no formal writer/reader endpoint contract
- no documented failover orchestration
- no app-side degraded-mode contract during switch window
- no explicit monitoring fields for primary role / replica lag / last failover

## 3. Read/Write Boundary

### Must read primary

These paths must always read the primary database:

- bid acceptance and bid settlement judgement
- payment confirmation
- order immediate status query right after payment
- idempotency token state
- transaction/lock/version state
- escrow and settlement state
- any write-after-read correctness-sensitive path

### Can read replica

These paths can tolerate short delay and may read replicas:

- historical order list
- merchant reports
- admin statistics
- analytics aggregation
- non-realtime live room list
- non-critical search and ranking pages

### Explicit constraint

Realtime fields in the live auction room do not move to replica reads:

- current price
- leading bidder
- countdown end time
- current auction version

These should continue to come from:

- Redis realtime state
- window settlement result
- websocket snapshot and delta events

## 4. Recommended HA Topology

## 4.1 PostgreSQL recommendation

Recommended production topology:

- `PostgreSQL primary + replicas`
- `Patroni + etcd` for role election and failover
- `HAProxy` or managed writer/reader endpoints for routing
- optional `PgBouncer` for connection pooling

Role split:

- writer endpoint: all primary-only traffic
- reader endpoint: replica-tolerant traffic

## 4.2 MySQL alternative

If MySQL is chosen later, the equivalent recommendation is:

- `MGR + ProxySQL`
- or `Orchestrator + ProxySQL`

The application contract stays the same:

- one writer endpoint
- one reader endpoint
- app never elects a primary by itself

## 5. Failover Strategy

## 5.1 Detection

Failover should be handled by the database HA layer or proxy layer, not by business code.

The HA layer is responsible for:

- health probing
- primary loss detection
- new-primary election
- writer endpoint switch
- reader endpoint refresh

## 5.2 App behavior during failover

The application should not attempt to "guess success" during switch window.

Correct behavior:

- bid request may fail fast with retryable error
- payment confirmation may fail fast with retryable error
- historical list can continue from cache or replica
- admin/report pages may show delayed data

Wrong behavior:

- bid success returned without confirmed primary write
- payment marked successful before durable transaction confirmation

## 5.3 App-side retry policy

For primary-only operations:

- retry only short transient connection errors
- keep retries bounded and fast
- prefer explicit "please retry" failure over ambiguous success

Suggested policy:

- connection reset / timeout: retry 1-2 times within short window
- serialization / deadlock: bounded retry
- failover window exceeded: return retryable business error

## 6. Degraded Mode Contract

When the system detects database role switch or writer unavailability, enter degraded mode.

Degraded mode rules:

- bidding: reject with retryable message, never fake success
- payment confirm: reject with retryable message, never mark paid without commit
- live room display: continue from Redis/socket/cache where possible
- analytics/reporting: allow delay
- management console: show degraded indicator

Suggested response semantics:

- error code: `DB_FAILOVER_IN_PROGRESS`
- message: temporary database switch in progress, please retry shortly

## 7. Monitoring And Audit Fields

The following fields should be visible in health or ops dashboards:

- current writer target
- current reader target set
- replica lag
- last failover time
- last failover reason
- degraded mode flag
- primary connection error count
- failover-window rejected bid count
- failover-window rejected payment count

## 8. Engineering Landing Order

### Phase 1

- document writer/reader boundary
- expose health fields for db role / lag / degraded mode
- make app config support writer URL and reader URL

### Phase 2

- route replica-tolerant queries to reader endpoint
- keep bid/payment/settlement on writer endpoint only
- add bounded retry and degraded error contract

### Phase 3

- connect to real HA proxy or managed HA endpoints
- add switch drill and failover test runbook
- add alert rules for lag / failover / writer unavailable

## 9. Risks

- reading replica for realtime auction state will create correctness bugs
- automatic failover without degraded-mode contract can create false success
- app-side primary election is risky and should be avoided
- writer/reader split without lag monitoring will create hidden stale-read defects

## 10. Conclusion

For this project, database HA should be introduced as an infrastructure-routing contract, not as a rewrite of the bid chain.

The correct near-term landing is:

- keep bid/payment/settlement primary-only
- move only tolerant queries to reader endpoints
- add degraded-mode responses during switch window
- expose failover observability

This matches the existing architecture proposal and avoids breaking the current live auction core path.
