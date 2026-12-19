SET LOCAL lock_timeout = '4s';
--> statement-breakpoint
CREATE TABLE detail_payload_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  digest bytea NOT NULL CHECK (octet_length(digest)=32),
  decoded_bytes integer NOT NULL CHECK (decoded_bytes BETWEEN 1 AND 4194304),
  content bytea NOT NULL
);
--> statement-breakpoint
ALTER TABLE detail_payload_blocks ALTER COLUMN content SET STORAGE EXTERNAL;
--> statement-breakpoint
ALTER TABLE raw_listing_payloads ALTER COLUMN content DROP NOT NULL,
  ADD COLUMN block_id uuid REFERENCES detail_payload_blocks(id),
  ADD COLUMN block_slot integer,
  ADD CONSTRAINT raw_payload_block_ck CHECK (
    (content IS NOT NULL AND block_id IS NULL AND block_slot IS NULL) OR
    (content IS NULL AND block_id IS NOT NULL AND record_count=1 AND block_slot IS NOT NULL
      AND block_slot BETWEEN 0 AND 23 AND block_slot%3=0)
  ) NOT VALID;
--> statement-breakpoint
ALTER TABLE normalized_payloads ALTER COLUMN content DROP NOT NULL,
  ADD COLUMN block_id uuid REFERENCES detail_payload_blocks(id),
  ADD COLUMN block_slot integer,
  ADD CONSTRAINT normalized_payload_block_ck CHECK (
    (content IS NOT NULL AND block_id IS NULL AND block_slot IS NULL) OR
    (content IS NULL AND block_id IS NOT NULL AND record_count=1 AND block_slot IS NOT NULL
      AND block_slot BETWEEN 0 AND 23 AND block_slot%3<>0)
  ) NOT VALID;
--> statement-breakpoint
CREATE UNIQUE INDEX raw_payload_block_idx ON raw_listing_payloads(block_id,block_slot) WHERE block_id IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX normalized_payload_block_idx ON normalized_payloads(block_id,block_slot) WHERE block_id IS NOT NULL;
--> statement-breakpoint
CREATE VIEW readable_raw_payloads AS
  SELECT p.digest,p.codec,p.record_count,p.decoded_bytes,coalesce(p.content,b.content) AS content,
    p.block_slot,encode(b.digest,'hex') AS block_digest,b.decoded_bytes AS block_bytes
  FROM raw_listing_payloads p LEFT JOIN detail_payload_blocks b ON b.id=p.block_id;
--> statement-breakpoint
CREATE VIEW readable_normalized_payloads AS
  SELECT p.id,p.digest,p.record_count,p.decoded_bytes,coalesce(p.content,b.content) AS content,
    p.block_slot,encode(b.digest,'hex') AS block_digest,b.decoded_bytes AS block_bytes
  FROM normalized_payloads p LEFT JOIN detail_payload_blocks b ON b.id=p.block_id;
--> statement-breakpoint
CREATE TABLE closed_sighting_pages (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  crawl_run_id uuid NOT NULL REFERENCES crawl_runs(id),
  source_fetch_id uuid NOT NULL REFERENCES source_fetches(id),
  search_query_id uuid NOT NULL REFERENCES source_search_queries(id),
  crawl_kind crawl_kind NOT NULL,
  UNIQUE(crawl_run_id,source_fetch_id)
);
--> statement-breakpoint
CREATE TABLE closed_sighting_members (
  id uuid PRIMARY KEY,
  listing_id uuid NOT NULL REFERENCES listings(id),
  raw_listing_record_id uuid NOT NULL REFERENCES raw_listing_records(id),
  seen_at timestamptz NOT NULL,
  page_id integer NOT NULL REFERENCES closed_sighting_pages(id),
  page_number integer,
  position integer,
  source_list_id text,
  source_status_label text,
  UNIQUE(listing_id,page_id)
);
--> statement-breakpoint
CREATE INDEX closed_members_page_idx ON closed_sighting_members(page_id);
--> statement-breakpoint
CREATE VIEW closed_listing_sightings AS
  SELECT m.id,m.listing_id,p.crawl_run_id,p.search_query_id,p.source_fetch_id,m.raw_listing_record_id,
    p.crawl_kind,m.seen_at,m.page_number,m.position,m.source_list_id,m.source_status_label
  FROM closed_sighting_members m JOIN closed_sighting_pages p ON p.id=m.page_id;
--> statement-breakpoint
CREATE VIEW all_listing_sightings AS
  SELECT * FROM listing_sightings UNION ALL SELECT * FROM closed_listing_sightings;
