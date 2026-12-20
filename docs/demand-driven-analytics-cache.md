# Demand-driven analytics caching

The September 29, 2026 production audit found around 800 cache refreshes per day
despite almost no public traffic. A 30-second sweep kept default filter metadata,
all-market snapshots and historical time series warm after their five-minute TTL.
Snapshot and time-series refreshes averaged about seven and nine seconds and
repeated database work even when those endpoints had no visitors.

The production API now warms five entries once at startup. The homepage and
research page share monthly history for all listings. The other entries are
the default research summary, current-listings research, the filter catalog
and the dataset overview. Two loads run at a time. Development and test starts
stay idle. No recurring sweep runs in any environment.

Existing bounded in-memory caches retain their five-minute TTL, query-specific
keys and concurrent-request deduplication. A cold request waits for its query;
an expired entry serves its last good value while that request triggers one
refresh. A failed refresh retains the last good value and can retry on a later
request. There is no timer-driven retry or refresh. As before, a stale response
may be returned on the first request after a quiet period.

During warm-up, /health stays available and /ready returns 503. Once the queue
finishes or 40 seconds pass, /ready requires the usual database and migration
checks. The deadline skips queued work. In-flight SQL keeps its statement
timeout. Failed or skipped entries load on demand. A custom search can still
be slow on its first request.

Deploy only the API under the existing auto-deployment maintenance lock, using
the production compose override and `--no-deps --no-build` after building the
verified revision. Preserve the running web, worker and database containers.
After readiness and representative page/API checks, observe an idle interval
longer than five minutes: no unsolicited analytics refreshes should occur and
temporary I/O should stay flat in the absence of actual database work. Record
only Nettiauto's verified deployment state before releasing the owned lock.
