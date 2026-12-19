# Closed crawl and detail storage

Ship migration 0019, the domain changes and both the worker and API together.
The schema migration creates empty structures. It does not pack any records.
The operator runs outside Graphile. An optional host timer is disabled by
default. There is no deploy hook, new package or change to hero files. Keep the existing deployment
timer out of this window. Run only one maintenance command at a time.

## Release files

* The database needs `packages/db/drizzle/0019_closed_storage.sql`,
  `packages/db/drizzle/meta/_journal.json` and `packages/db/src/schema.ts`.
* In `packages/domain/src/` ship `closed-sightings.ts`, `detail-blocks.ts`,
  `index.ts`, `normalized-storage.ts`, `persistence.ts`, `product.ts`,
  `research.ts`, `storage-codec.ts` and `storage.ts`.
* Worker code lives in `apps/worker/src/compact-storage.ts` and
  `apps/worker/src/nettiauto-detail-backfill-task.ts`. Keep
  `infra/compact-storage.sh`, `infra/nettiauto-compact-storage.service`,
  `infra/nettiauto-compact-storage.timer` and this runbook on the host.
* Include `packages/domain/src/product.integration.test.ts` and
  `packages/domain/src/storage-codec.test.ts` for regression coverage.
  The local harness in `scripts/observation-storage/` and prior study reports
  are independent of the application images.

## Compatibility and failure boundaries

* The active crawler still writes the original tables. Only successfully
  completed, complete, finished runs can move. A transaction holds the run
  lock, copies at most 4,000 sightings, checks all columns with EXCEPT ALL and
  row counts, then deletes the originals. Retries take a compatible shared
  lock against other writers and conflict with the mover. A late retry
  restores its fetch first, preserving the IDs and normal upsert. Queries
  covering old runs use `all_listing_sightings`. Consumers of the hot table
  alone will see partial history. Do not mix old and new binaries after packing.
* Each detail pass walks 128 listing IDs per transaction. Only matching
  singleton raw, enrichment snapshot and latest normalized payloads with up to
  128 KiB total decoded size qualify. The operator skips shared duplicates,
  unmatched history, existing multi-record bundles and groups that save too
  little. Up to four triples share a Brotli block. Each original digest,
  locator, raw JSON string, HTML fragment and normalized JSON string survives.
  The original singleton checksum is verified as well as the block checksum.
  Superseding a detail can remove its unused latest locator as before.
  The old value can remain inside the immutable block until unpacking.
  Do not treat this as physical erasure. A damaged block can affect four cars.
* Detail progress and new references commit together. A completed pass can
  be run again to find new randomly ordered IDs. Sightings resume from
  remaining rows. A failed operation may have committed earlier batches.
  Investigate errors, then resume the same operation. Verification is read-only
  and can restart from the beginning. Keep the writer stopped for final counts.
  The older storage-audit and storage-v2-audit scripts target previous layouts
  and are not post-0019 validators. Use the commands below.

## Coordinated production window

Use the production checkout and its existing Compose project/environment.
The examples assume database `nettiauto_analytics`. Check volume identity,
active clients, free space on the root and PostgreSQL filesystems, the age of
the oldest transaction, archiving health and WAL retention. No other large
disk jobs should run. Reserve room for images and build cache independently.
A historical free-space reading of 8.2 GiB is insufficient as a capacity check.

1. Before rollout, take a fresh custom dump with the existing backup service
   or `infra/backup-postgres.sh` on a secured backup host with PostgreSQL 18
   tools. Keep it outside the constrained root. Verify its checksum and
   restore it into a new disposable database on separate capacity. For example
   use the existing protected environment, never print either URL.

```sh
BACKUP_FILE="$(sh infra/backup-postgres.sh)"
test -s "$BACKUP_FILE"
sha256sum --check "$BACKUP_FILE.sha256"
# TEST_DATABASE_URL must point to a fresh, empty, isolated test database.
pg_restore --exit-on-error --no-owner --no-privileges -d "$TEST_DATABASE_URL" "$BACKUP_FILE"
psql -X -v ON_ERROR_STOP=1 "$TEST_DATABASE_URL" -c 'select count(*) from drizzle.__drizzle_migrations'
```

2. Have the coordinator build the approved revision using the deployment
   system. For a direct Compose rollout the equivalent steps are below.
   Stop the crawler cleanly and drain old clients before packing. Expect
   a maintenance window, particularly during exclusive rewrites. The migration
   has a four-second lock acquisition timeout. A blocked migration must be
   retried before starting new readers.

```sh
set -eu
cd /srv/projects/nettiauto-analytics
export COMPOSE_FILE=docker-compose.yml:/srv/projects/deployments/overrides/nettiauto-analytics.yaml
docker compose build migrate api worker
docker compose stop worker api
docker compose run --rm --no-deps -T migrate
docker compose up -d --no-deps --force-recreate api
docker compose ps
export EXPECTED_DB=nettiauto_analytics
export STORAGE_WINDOW="$EXPECTED_DB"
compact() { sh infra/compact-storage.sh "$@"; }
compact status
compact validate
```

3. Record hot plus closed counts, LSN, database and table sizes and both free
   byte readings. Check real read latency for a public listing, historical
   price research and the time series. Only if the old index is still unused
   over a representative period and plans support the retained listing/time
   index, run `compact drop-overlap` and recheck. This step is optional and
   independent. The helper checks the retained index definition. Keep the
   original schema declaration for installations retaining both indexes.
   If latency regresses, use `compact restore-overlap`. Check for an invalid
   index after any interrupted concurrent index build.

4. Canary one batch, verify, then run bounded groups. The helper checks
   available bytes before every invocation, caps each invocation at 10 batches
   and refuses mutations below 4 GiB or with retaining replication slots.
   Keep observing disk and WAL independently. These are stop thresholds,
   not guarantees against other concurrent disk consumption. The function
   below stops on errors, unexpected output or after 500 calls, even if a pass
   is still incomplete. Repeat only if the last response reported done=false.

```sh
drain() {
  i=0
  while [ "$i" -lt 500 ]; do
    result=$(compact "$1" 10) || return 1
    printf '%s\n' "$result"
    case "$result" in
      *'"done":true}'*) return 0 ;;
      *'"done":false}'*) i=$((i+1)) ;;
      *) return 1 ;;
    esac
  done
  return 1
}
compact pack-sightings 1
compact verify-sightings
# After canary review, if not already done
drain pack-sightings
compact verify-sightings
compact status
```

5. Compare the hot plus closed count with the original. Check the sample
   queries again. If a repeatable user-facing regression exceeds 15% and
   5 ms at p95, pause and isolate it before continuing. Reclaim sightings
   first. Keep both services stopped during each rewrite. If an operation
   aborts, restart the compatible API while resolving capacity or lock issues.

```sh
docker compose stop api
compact reclaim listing_sightings
compact status
docker compose start api
compact pack-details 1
compact verify-details
# After canary review, if not already done
drain pack-details
compact verify-details
compact status
docker compose stop api
compact reclaim normalized_payloads
compact status
compact reclaim raw_listing_payloads
compact status
```

Each `reclaim` uses VACUUM FULL and ANALYZE on one allowlisted table.
It requires the larger of 4 GiB or twice the **current** total relation
size plus 2 GiB free on both filesystems. At the December sizes that is
5.44 GiB for sightings, 5.56 GiB for normalized and 8.58 GiB for raw.
The raw step may need additional capacity. If short, defer that rewrite
and keep the compatible code. Ordinary vacuum allows reuse, but does not
reliably release space to the filesystem. Do not remove WAL or backups.
Monitor recovery headroom even after the helper permits a step. Stop on
retained WAL growth, a stalled archiver, lock contention or falling free space.

6. Verify counts, application reads and physical recovery. Take and test
   a post-conversion backup separately before retiring any prior recovery
   point. Start the new worker only after checking the new API.

```sh
compact verify-details
compact verify-sightings
compact status
docker compose start api
docker compose ps
docker compose up -d --no-deps --force-recreate worker
docker compose ps
```

Record `pg_database_size`, the sum of all reported old and new relations,
LSN delta, free bytes and WAL directory allocation after checkpoint/recycling.
New indexes and TOAST count. Report actual filesystem recovery separately
from database shrinkage. Do not project logical dump size from index savings.
Measure each retained dump, separate restore, hero archive and any WAL archive.

## Enable ongoing compaction only after cutover

Keep the timer uninstalled or disabled through migration, verification, the
post-cutover restore test and the manual rewrites. The scheduled job only
executes the compiled operator inside the already-running worker. It neither
starts a worker nor submits crawler jobs. It does not run VACUUM, DDL, index
maintenance or a table rewrite. Ordinary row locks and normal PostgreSQL
autovacuum still apply. Freed pages can be reused. Filesystem space may only
return during a separate, manually approved maintenance window.

Each invocation checks the database name, a completed manual detail pass,
replication slots and at least 4 GiB available on both filesystems. It takes
the same nonblocking host lock as every manual operation and the same
PostgreSQL advisory lock as the compiled operator and maintenance SQL.
Run manual and scheduled operations under the same Docker-capable deployment
account. That account needs `flock` and write access to `/run/lock`.
A busy operator, low space, missing worker or failed check produces a failed
service invocation. The next interval can retry. Investigate repeated failures.

* Once per five minutes, move at most 1,000 sightings from one successful
  complete crawl finished more than 24 hours ago. Active, incomplete and
  recently finished runs stay hot.
* Scan up to ten batches of 128 listing IDs. Only details fetched more than
  24 hours ago qualify. A separate `periodic_detail_blocks` cursor commits
  with each batch and wraps at the end of the ID range. Rows arriving behind
  it are revisited on a later pass. A fresh detail may wait a full sweep
  after reaching the minimum age. No extra work runs on a request.
* The worker stops starting detail batches at 45 seconds, limits statements
  to 15 seconds and exits at 60 seconds. The host gives the wrapper 90 seconds.
  An interrupted open transaction rolls back. Earlier transactions persist.
  The worker logs elapsed milliseconds, sightings moved, IDs scanned,
  details packed, detail pass completion and minimum available bytes.

From the production checkout as the deployment account, after all gates pass,
install the unit files with normal Linux permissions. Use the same Compose
project name and environment as the deployment. If the deployment needs
nondefault Compose options, configure its service environment first.

```sh
set -eu
cd /srv/projects/nettiauto-analytics
export COMPOSE_FILE=docker-compose.yml:/srv/projects/deployments/overrides/nettiauto-analytics.yaml
command -v flock
test -w /run/lock
docker compose ps
sudo install -m 0644 infra/nettiauto-compact-storage.service infra/nettiauto-compact-storage.timer /etc/systemd/system/
sudo install -d /etc/systemd/system/nettiauto-compact-storage.service.d /etc/nettiauto-analytics
printf '[Service]\nUser=%s\nEnvironment=COMPOSE_FILE=%s\n' "$(id -un)" "$COMPOSE_FILE" | sudo tee /etc/systemd/system/nettiauto-compact-storage.service.d/user.conf >/dev/null
sudo systemctl daemon-reload
sudo systemd-analyze verify /etc/systemd/system/nettiauto-compact-storage.service /etc/systemd/system/nettiauto-compact-storage.timer
sudo touch /etc/nettiauto-analytics/periodic-storage.enabled
sudo systemctl start nettiauto-compact-storage.service
sudo journalctl -u nettiauto-compact-storage.service -n 12 --no-pager
```

Check for an error-free `periodic` report, at most 1,000 sightings and
1,280 scanned IDs, and `available` at least 4,294,967,296 bytes. Only then
enable recurrence.

```sh
sudo systemctl enable --now nettiauto-compact-storage.timer
systemctl list-timers nettiauto-compact-storage.timer
```

To pause before manual drains, later deployments, or rollback, disable the
timer, remove its opt-in marker and let the current service finish. Check
that the service is inactive. A worker-side session that outlasts the host
client still holds the database lock until it finishes or its deadline fires.

```sh
sudo systemctl disable --now nettiauto-compact-storage.timer
sudo rm -f /etc/nettiauto-analytics/periodic-storage.enabled
systemctl show -p ActiveState nettiauto-compact-storage.service
```

## Throughput and overhead

At 288 successful invocations per day the ceilings are 288,000 sightings
and 368,640 scanned IDs. The December scenario assumes 23,200 sightings
and 2,000–4,000 eligible details daily. A 100,000-sighting run needs at
least 100 ticks, about 8 hours 20 minutes after the age gate. Many small
runs, busy locks, deadlines and downtime reduce throughput. For 500k–700k
detail IDs a full sweep needs 391–547 ticks, about 33–46 hours. These
are assumed populations, not a fresh live count. Compare successive
`passComplete` records with actual row growth. A full table sweep visits
existing IDs too. High refresh rates can supersede rows before packing
and sparse batches may compress less than the initial bulk pass.

The local 8,000-listing periodic test used 698 historical triples and 1,500
unmatched detail rows. It simulated the completed cutover marker, rejected
low space and overlapping manual and scheduled operators, and forced a
failure at the second checkpoint. Exactly 128 IDs stayed committed.
The next process resumed, a recent detail was skipped and later packed
after aging, and the original sightings fingerprint survived. The host
wrapper used a local Compose substitute for the disk and locking checks,
then launched the compiled worker separately with the checked byte count.
The worker took 0.41–1.98 seconds per successful
tick including Bun startup, excluding Compose. An isolated no-network
container measured median Compose exec at 0.203 s over seven calls and
one-off run at 0.633 s over four. These are local launch costs only.
With five exec calls including the worker, budget about 1.4–3.0 seconds
per tick at these rates, or 7–15 minutes of elapsed time daily. The timer
does not create 288 containers a day.

For the initial manual pass, each invocation handles up to 40k sightings
or 1,280 detail IDs. Allow roughly 94 or more sighting invocations for
3.73 million rows, plus 391–547 detail invocations in the scenario above.
Each includes four Compose exec calls, one one-off run and roughly 0.2 s
of Bun startup. This adds about 13–18 minutes just for launching processes.
The local operator moved 22,002 sightings in 1.84 s and packed 579 triples
alongside 1,000 sightings in 1.78 s. Linear extrapolation suggests roughly
another 15–21 minutes for core work assuming 200k–290k eligible triples.
Allow substantial additional time for cold I/O, verification, checkpoints,
backups and exclusive rewrites. Re-estimate after the first ten real groups
using wall time, moved counts and free space. Do not rely on the timer to
perform the initial backfill.

## Rollback

Pause the periodic timer first if enabled. Before any packing, the old binaries can still read the additive schema.
After packing, keep the new release until **both** reversals finish.
Stop writes, provision enough space for reinstated rows, bloat and WAL and
keep a tested backup. At the December scale reserve at least the original
6.79 GiB across the three stores plus WAL and safety space for a full
in-place reversal, or use an isolated larger restore host. Do not assume
8 GiB is enough. An interrupted reversal remains readable on the new code.

```sh
docker compose stop worker api
drain unpack-details
drain unpack-sightings
compact verify-details
compact verify-sightings
compact status
# If the optional index was removed
compact restore-overlap
```

Require zero blocks and members, the original combined count adjusted for
any intervening writes, and successful public and historical reads with
the new API before reverting binaries. Retain the additive schema and
migration journal. Unpacking preserves live changes, including corrections.
A pre-window dump alone loses later writes. If restoration is needed, use
a separate instance and replay retained changes before switching traffic.
