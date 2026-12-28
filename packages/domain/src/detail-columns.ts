import type postgres from "postgres";
import { parseEngineSizeL } from "./nettiauto";
import { decodeNormalizedData, type NormalizedReference } from "./normalized-storage";
import { advanceStorageProgress, lockStorageProgress } from "./storage";

type Sql = postgres.Sql<Record<string, unknown>>;
const stage = "detail_columns";

/**
 * Fills gearbox, body style, color and engine size on snapshots that a later
 * search page left without them. Snapshots older than the first detail page
 * stay as observed, except the latest one, which describes the car today.
 */
export async function fillDetailColumnsBatch(sql: Sql, batchSize = 500) {
  return sql.begin(async tx => {
    await tx`set local lock_timeout='2s'`;
    const progress = await lockStorageProgress(tx, stage);
    const rows = await tx<Array<NormalizedReference & { id: string }>>`
      select d.listing_id as id, d.normalized_data as "normalizedData", d.normalized_payload_index as "normalizedIndex",
        encode(p.digest,'hex') as "normalizedDigest", p.content as "normalizedContent",
        p.decoded_bytes as "normalizedDecodedBytes", p.block_slot, p.block_digest, p.block_bytes
      from listing_details d left join readable_normalized_payloads p on p.id=d.normalized_payload_id
      where d.listing_id > ${progress.cursorId ?? "00000000-0000-0000-0000-000000000000"}::uuid
      order by d.listing_id limit ${batchSize}
    `;
    const values = rows.map(row => {
      const data = decodeNormalizedData(row) as Record<string, unknown>;
      const text = (key: string) => typeof data[key] === "string" ? data[key] : null;
      return {
        id: row.id, engine: parseEngineSizeL(text("engineSourceLabel")), transmission: text("transmissionSourceLabel"),
        body: text("bodyTypeSourceLabel"), color: text("colorSourceLabel"),
      };
    });
    const filled = values.length ? await tx`
      update listing_snapshots s set
        engine_size_l=coalesce(s.engine_size_l,v.engine),
        transmission_source_label=coalesce(s.transmission_source_label,v.transmission),
        body_type_source_label=coalesce(s.body_type_source_label,v.body),
        color_source_label=coalesce(s.color_source_label,v.color)
      from (
        select f.*, l.latest_snapshot_id, least(d.fetched_at, (
          select min(e.observed_at) from listing_snapshots e
          where e.listing_id=f.id and e.normalized_data ? 'detailParserVersion'
        )) as known_from
        from jsonb_to_recordset(${tx.json(values)}::jsonb) f(id uuid, engine numeric, transmission text, body text, color text)
        join listing_details d on d.listing_id=f.id
        join listings l on l.id=f.id
      ) v
      where s.listing_id=v.id and (s.observed_at >= v.known_from or s.id=v.latest_snapshot_id)
        and ((s.engine_size_l is null and v.engine is not null)
          or (s.transmission_source_label is null and v.transmission is not null)
          or (s.body_type_source_label is null and v.body is not null)
          or (s.color_source_label is null and v.color is not null))
    ` : { count: 0 };
    const done = rows.length < batchSize;
    // A finished pass starts over next time, so it can be repeated safely.
    await advanceStorageProgress(tx, progress, {
      cursorId: done ? null : rows.at(-1)!.id, processed: rows.length, migrated: filled.count, finished: done,
    });
    return { done, scanned: rows.length, filled: filled.count };
  });
}
