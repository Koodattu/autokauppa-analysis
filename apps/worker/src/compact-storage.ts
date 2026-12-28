// Operator only. Never schedule through Graphile or run as part of startup.
import { createSqlClient } from "@nettiauto/db";
import { fillDetailColumnsBatch, inspectDetailBatch, moveSightingBatch, packDetailBatch } from "@nettiauto/domain";

const [operation, expectedDatabase, count = "1"] = process.argv.slice(2);
const batches = Number(count);
const url = process.env.DATABASE_URL;
if (!url || !expectedDatabase || !Number.isInteger(batches) || batches < 1 || batches > 100) {
  throw new Error("Specify an operation, the expected database name and optionally 1–100 batches");
}
const periodic = operation === "periodic";
const started = Date.now();
const sql = createSqlClient(url, 1, periodic ? 15000 : 120000);

async function sweep() {
  const available = Number(process.env.STORAGE_AVAILABLE_BYTES);
  if (!Number.isSafeInteger(available) || available < 4 * 1024 ** 3) {
    throw new Error("Run periodic maintenance through the disk guard");
  }
  const [state] = await sql`
    select exists(select from storage_migration_progress
        where stage='joint_detail_blocks' and status='completed' and error_count=0)
      and not exists(select from pg_replication_slots where restart_lsn is not null) as ready`;
  if (!state?.ready) throw new Error("Backfill incomplete or WAL retained by replication");

  const sightings = await moveSightingBatch(sql, false, 1000, true);
  let scanned = 0;
  let packed = 0;
  let passComplete = false;
  for (let i = 0; i < 10 && !passComplete && Date.now() - started < 45000; i++) {
    const result = await packDetailBatch(sql, true);
    scanned += result.scanned;
    packed += result.packed;
    passComplete = result.done;
  }
  return { sightings, scanned, packed, passComplete, available };
}

async function execute() {
  const [target] = await sql`select current_database() as name, pg_try_advisory_lock(738991,19) as locked`;
  if (!target || target.name !== expectedDatabase || !target.locked) throw new Error("Unexpected database or operator already running");
  if (periodic) return sweep();
  if (operation === "status") {
    const sizes = await sql`
      select relname,pg_total_relation_size(oid) as bytes from pg_class
      where relnamespace='public'::regnamespace and relname in ('listing_sightings','closed_sighting_members',
        'closed_sighting_pages','normalized_payloads','raw_listing_payloads','detail_payload_blocks',
        'listing_snapshots_listing_latest_idx')
      order by relname`;
    const [status] = await sql`select pg_database_size(current_database()) as bytes,
      pg_current_wal_insert_lsn() as lsn,
      (select count(*) from pg_replication_slots where restart_lsn is not null) as slots,
      (select count(*) from detail_payload_blocks) as blocks,
      (select count(*) from closed_sighting_members) as members,
      (select count(*) from listing_sightings) as hot,
      (select status from storage_migration_progress where stage='joint_detail_blocks') as detail_pass`;
    return { ...status, sizes, done: true };
  }
  if (operation === "verify-sightings") {
    const [check] = await sql`
      select exists(select from closed_sighting_pages p join crawl_runs r on r.id=p.crawl_run_id
          where r.status<>'completed' or not r.is_complete or r.finished_at is null
            or not exists(select from closed_sighting_members m where m.page_id=p.id))
        or exists(select from listing_sightings s join closed_sighting_members m using(id))
        or exists(select from listing_sightings join closed_listing_sightings
          using(crawl_run_id,listing_id,source_fetch_id)) as invalid`;
    if (!check || check.invalid) throw new Error("Invalid closed membership");
    return { done: true };
  }
  if (operation === "verify-details") {
    let cursor: string | null = null;
    let verified = 0;
    for (;;) {
      const result = await inspectDetailBatch(sql, false, cursor);
      verified += result.blocks;
      if (result.done) return { done: true, verified };
      cursor = result.cursor;
    }
  }
  let moved = 0;
  let scanned = 0;
  let done = false;
  for (let i = 0; i < batches && !done; i++) {
    if (operation === "pack-details") {
      const result = await packDetailBatch(sql);
      moved += result.packed;
      scanned += result.scanned;
      done = result.done;
    } else if (operation === "fill-details") {
      const result = await fillDetailColumnsBatch(sql);
      moved += result.filled;
      scanned += result.scanned;
      done = result.done;
    } else if (operation === "unpack-details") {
      const result = await inspectDetailBatch(sql, true, null);
      moved += result.blocks;
      done = result.done;
    } else if (operation === "pack-sightings" || operation === "unpack-sightings") {
      const rows = await moveSightingBatch(sql, operation === "unpack-sightings");
      moved += rows;
      done = rows === 0;
    } else {
      throw new Error("Unknown storage operation");
    }
  }
  return { moved, scanned, done };
}

// If the host's Compose client disappears, the exec process can keep running.
// Closing this process also disconnects its session and aborts any open batch.
const deadline = periodic ? setTimeout(() => {
  console.error("Periodic storage deadline reached");
  process.exit(1);
}, 60000) : undefined;
try {
  const result = await execute();
  console.log(JSON.stringify({ operation, elapsedMs: Date.now() - started, ...result }));
} catch (error) {
  // Avoid logging SQL bindings, which can include private evidence.
  console.error("Storage operation failed", error instanceof Error ? error.message : "unknown failure");
  process.exitCode = 1;
} finally {
  clearTimeout(deadline);
  await sql.end({ timeout: 5 });
}
