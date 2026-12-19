import type postgres from "postgres";
import { sha256 } from "./nettiauto";
import { advanceStorageProgress, lockStorageProgress } from "./storage";
import { packStorageValue, STORAGE_CODEC, unpackRawEvidence, unpackStorageValue } from "./storage-codec";

type Sql = postgres.Sql<Record<string, unknown>>;
type Tx = postgres.TransactionSql<Record<string, unknown>>;
type Singleton = { digest: string; decodedBytes: number; content: Buffer };
type Triple = {
  raw: string; rawBytes: number; rawContent: Buffer;
  snapshot: string; snapshotDigest: string; snapshotBytes: number; snapshotContent: Buffer;
  detail: string; detailDigest: string; detailBytes: number; detailContent: Buffer;
};
type Block = Singleton & { id: string };
type Link = { id: string; slot: number; digest: string; bytes: number; raw: boolean };
const stage = "joint_detail_blocks";
const triplesPerBlock = 4;

function normalized(input: Singleton): string {
  const values = unpackStorageValue({ ...input, codec: STORAGE_CODEC });
  if (!Array.isArray(values) || values.length !== 1 || typeof values[0] !== "string") {
    throw new Error("Expected one normalized value");
  }
  return values[0];
}

function tripleValues(row: Triple) {
  const pairs = unpackRawEvidence({ codec: STORAGE_CODEC, digest: row.raw,
    decodedBytes: row.rawBytes, content: row.rawContent });
  if (pairs.length !== 1) throw new Error("Expected one detail record");
  return [pairs[0]!,
    normalized({ digest: row.snapshotDigest, decodedBytes: row.snapshotBytes, content: row.snapshotContent }),
    normalized({ digest: row.detailDigest, decodedBytes: row.detailBytes, content: row.detailContent })];
}

// Validate the bytes read back from PostgreSQL, plus each independent
// singleton digest. Superseded latest details may no longer have a locator.
async function checkBlock(tx: Tx, block: Block, restore: boolean, original?: unknown[]) {
  const values = unpackStorageValue({ ...block, codec: STORAGE_CODEC });
  if (!Array.isArray(values) || !values.length || values.length > 24 || values.length % 3
    || (original && JSON.stringify(original) !== JSON.stringify(values))) {
    throw new Error("Detail block preservation failed");
  }
  const links = await tx<Link[]>`
    select encode(digest,'hex') as id,block_slot as slot,encode(digest,'hex') as digest,decoded_bytes as bytes,true as raw
    from raw_listing_payloads where block_id=${block.id}
    union all
    select id::text,block_slot,encode(digest,'hex'),decoded_bytes,false
    from normalized_payloads where block_id=${block.id}
  `;
  const slots = new Set(links.map(link => link.slot));
  if (slots.size !== links.length || values.some((_, i) => (original || i % 3 !== 2) && !slots.has(i))) {
    throw new Error("Missing detail block locator");
  }
  for (const link of links) {
    const value = values[link.slot];
    const text = JSON.stringify([value]);
    if (link.slot >= values.length || link.raw !== (link.slot % 3 === 0)
      || (link.raw ? !Array.isArray(value) : typeof value !== "string")
      || Buffer.byteLength(text) !== link.bytes || sha256(text) !== link.digest) {
      throw new Error("Detail block locator mismatch");
    }
    if (!restore) continue;
    const single = packStorageValue([value]);
    const [stored] = link.raw
      ? await tx`update raw_listing_payloads set content=${single.content},block_id=null,block_slot=null
          where digest=decode(${link.id},'hex') and block_id=${block.id} returning content`
      : await tx`update normalized_payloads set content=${single.content},block_id=null,block_slot=null
          where id=${link.id} and block_id=${block.id} returning content`;
    if (!stored || JSON.stringify(unpackStorageValue({ ...single, content: stored.content })) !== text) {
      throw new Error("Restored detail checksum mismatch");
    }
  }
  if (restore) await tx`delete from detail_payload_blocks where id=${block.id}`;
}

async function storeBlock(tx: Tx, rows: Triple[]) {
  const values = rows.flatMap(tripleValues);
  const packed = packStorageValue(values);
  const originalSize = rows.reduce((sum,r) =>
    sum + r.rawContent.length + r.snapshotContent.length + r.detailContent.length, 0);
  // Allow for block and locator overhead. Leave low-overlap data untouched.
  if (packed.content.length + 256 + rows.length * 256 >= originalSize) return 0;
  const [block] = await tx<Block[]>`
    insert into detail_payload_blocks(digest,decoded_bytes,content)
    values(decode(${packed.digest},'hex'),${packed.decodedBytes},${packed.content})
    returning id,encode(digest,'hex') as digest,decoded_bytes as "decodedBytes",content
  `;
  if (!block) throw new Error("Detail block insert failed");
  await tx`update raw_listing_payloads p set content=null,block_id=${block.id},block_slot=(k.n-1)*3
    from unnest(${rows.map(r=>r.raw)}::text[]) with ordinality as k(d,n)
    where p.digest=decode(k.d,'hex') and p.block_id is null`;
  await tx`update normalized_payloads p set content=null,block_id=${block.id},block_slot=k.n+(k.n-1)/2
    from unnest(${rows.flatMap(r=>[r.snapshot,r.detail])}::uuid[]) with ordinality as k(id,n)
    where p.id=k.id and p.block_id is null`;
  await checkBlock(tx,block,false,values);
  return rows.length;
}

export async function packDetailBatch(sql: Sql, periodic = false) {
  return sql.begin(async tx => {
    await tx`set local lock_timeout='2s'`;
    // Keep the scheduled sweep independent of the operator's backfill cursor.
    const progress = await lockStorageProgress(tx, periodic ? "periodic_detail_blocks" : stage);
    // A subsequent pass can pick up new IDs below the last pass's cursor.
    const ids = await tx<{ id: string }[]>`
      select listing_id as id from listing_details
      where listing_id > ${progress.cursorId ?? "00000000-0000-0000-0000-000000000000"}::uuid
      order by listing_id limit 128
    `;
    const candidates = ids.length ? await tx<Triple[]>`
      select encode(a.digest,'hex') as raw,a.decoded_bytes as "rawBytes",a.content as "rawContent",
        b.id as snapshot,encode(b.digest,'hex') as "snapshotDigest",b.decoded_bytes as "snapshotBytes",b.content as "snapshotContent",
        c.id as detail,encode(c.digest,'hex') as "detailDigest",c.decoded_bytes as "detailBytes",c.content as "detailContent"
      from listing_details d
      join raw_listing_records r on r.id=d.source_raw_listing_record_id
      join lateral (
        select id,normalized_payload_id,normalized_payload_index from listing_snapshots
        where listing_id=d.listing_id and raw_listing_record_id=d.source_raw_listing_record_id
        order by id limit 1
      ) s on true
      join raw_listing_payloads a on a.digest=r.payload_digest
      join normalized_payloads b on b.id=s.normalized_payload_id
      join normalized_payloads c on c.id=d.normalized_payload_id
      where d.listing_id=any(${ids.map(r=>r.id)}::uuid[]) and r.record_kind='detail_page'
        ${periodic ? tx`and d.fetched_at < now() - interval '24 hours'` : tx``}
        and r.payload_index=0 and s.normalized_payload_index=0 and d.normalized_payload_index=0
        and b.id<>c.id and a.record_count=1 and b.record_count=1 and c.record_count=1
        and a.block_id is null and b.block_id is null and c.block_id is null
        and a.decoded_bytes+b.decoded_bytes+c.decoded_bytes <= 131072
      order by d.listing_id,s.id for update of d,a,b,c
    ` : [];
    const used = new Set<string>();
    const unique = candidates.filter(row => {
      const keys = [row.raw,row.snapshot,row.detail];
      if (keys.some(key=>used.has(key))) return false;
      for (const key of keys) used.add(key);
      return true;
    });
    let packed = 0;
    for (let i = 0; i < unique.length; i += triplesPerBlock) {
      packed += await storeBlock(tx, unique.slice(i, i + triplesPerBlock));
    }
    const done = ids.length < 128;
    await advanceStorageProgress(tx,progress,{cursorId:done ? null : ids.at(-1)!.id,
      processed:ids.length,migrated:packed,skipped:ids.length-packed,finished:done});
    return { done, scanned:ids.length, packed };
  });
}

export async function inspectDetailBatch(sql: Sql, restore: boolean, cursor: string | null) {
  return sql.begin(async tx => {
    await tx`set local lock_timeout='2s'`;
    const blocks = await tx<Block[]>`
      select id,encode(digest,'hex') as digest,decoded_bytes as "decodedBytes",content from detail_payload_blocks
      where id > ${cursor ?? "00000000-0000-0000-0000-000000000000"}::uuid
      order by id limit 16 ${restore ? tx`for update` : tx``}
    `;
    for (const block of blocks) await checkBlock(tx, block, restore);
    const done = blocks.length < 16;
    if (restore && done) {
      await tx`update storage_migration_progress set cursor_id=null,status='ready',updated_at=now()
        where stage=${stage}`;
    }
    return { done, blocks: blocks.length, cursor: blocks.at(-1)?.id ?? null };
  });
}
