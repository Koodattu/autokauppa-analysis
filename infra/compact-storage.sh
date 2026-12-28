#!/bin/sh
# Manual operations and the opt-in timer share the same host and database locks.
set -eu
cd "$(dirname "$0")/.."
op=${1:-status}
db=${EXPECTED_DB:-nettiauto_analytics}
gib=1073741824

fail() { printf '%s\n' "$*" >&2; exit 1; }
exec 9>>/run/lock/nettiauto-analytics-compact.lock
flock -n 9 || fail "Storage maintenance already running"
query() {
  docker compose exec -T postgres sh -c '
    export PGOPTIONS="-c lock_timeout=4s -c statement_timeout=45min -c search_path=pg_catalog,public"
    exec psql -X -qAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "$2" -c "$1"
  ' sh "$1" 'do $$ begin if not pg_try_advisory_lock(738991,19) then raise lock_not_available; end if; end $$'
}
space() {
  free=$(docker compose exec -T postgres df -Pk /var/lib/postgresql | awk 'END {printf "%.0f", $4*1024}')
  root=$(df -Pk / | awk 'END {printf "%.0f", $4*1024}')
  printf 'Available bytes on root %s and PostgreSQL volume %s. Minimum %s.\n' "$root" "$free" "$1" >&2
  [ "$root" -ge "$1" ] && [ "$free" -ge "$1" ] || fail "Insufficient space"
}
operator() {
  docker compose run --rm --no-deps -T worker bun --no-env-file dist/compact-storage.js "$1" "$db" "${2:-1}"
}

[ "$(query 'select current_database()')" = "$db" ] || fail "Unexpected database"
case "$op" in
  status|verify-details|verify-sightings)
    space 0
    operator "$op"
    exit ;;
esac
[ "${STORAGE_WINDOW:-}" = "$db" ] || fail "Set STORAGE_WINDOW to the verified database name"
[ "$(query 'select count(*) from pg_replication_slots where restart_lsn is not null')" = 0 ] ||
  fail "WAL retention requires separate capacity planning"
space "$((4*gib))"
case "$op" in
  periodic)
    available=$root
    if [ "$free" -lt "$root" ]; then available=$free; fi
    docker compose exec -T -e STORAGE_AVAILABLE_BYTES="$available" worker \
      bun --no-env-file dist/compact-storage.js periodic "$db" ;;
  fill-details|pack-details|pack-sightings|unpack-details|unpack-sightings)
    batches=${2:-1}
    case "$batches" in [1-9]|10) ;; *) fail "Use 1 to 10 batches" ;; esac
    operator "$op" "$batches" ;;
  validate)
    query 'alter table public.normalized_payloads validate constraint normalized_payload_block_ck'
    query 'alter table public.raw_listing_payloads validate constraint raw_payload_block_ck' ;;
  reclaim)
    case "${2:-}" in
      listing_sightings|normalized_payloads|raw_listing_payloads) table=$2 ;;
      *) fail "Specify one supported table" ;;
    esac
    running=$(docker compose ps --status running --services)
    if printf '%s\n' "$running" | grep -Eq '^(worker|api)$'; then
      fail "Stop worker and API for the exclusive rewrite"
    fi
    bytes=$(query "select pg_total_relation_size('public.$table')")
    space "$((2*bytes+2*gib))"
    query "vacuum (full, analyze) public.$table"
    query "select pg_total_relation_size('public.$table')" ;;
  drop-overlap)
    [ "$(query "select count(*) from pg_index where indexrelid='public.listing_snapshots_listing_observed_idx'::regclass
      and indrelid='public.listing_snapshots'::regclass and indisvalid and indisready
      and pg_get_indexdef(indexrelid) like '% USING btree (listing_id, observed_at)'")" = 1 ] ||
      fail "Missing valid retained lookup index"
    query 'drop index concurrently if exists public.listing_snapshots_listing_latest_idx' ;;
  restore-overlap)
    query 'create index concurrently listing_snapshots_listing_latest_idx on public.listing_snapshots
      (listing_id, observed_at desc nulls last, created_at desc nulls last)' ;;
  *) fail "Unknown operation" ;;
esac
space 0
