import { brotliCompressSync, brotliDecompressSync, constants } from "node:zlib";
import { sha256 } from "./nettiauto";

export const STORAGE_CODEC = "brotli-json-v1";
const MAX_DECODED_BYTES = 64 * 1024 * 1024;

export interface PackedStorageValue {
  digest: string;
  codec: typeof STORAGE_CODEC;
  decodedBytes: number;
  content: Buffer;
}

export function packStorageValue(value: unknown): PackedStorageValue {
  const text = JSON.stringify(value);
  if (text === undefined) throw new Error("Storage value must be JSON serializable");
  const decodedBytes = Buffer.byteLength(text);
  if (decodedBytes > MAX_DECODED_BYTES) throw new Error("Storage bundle exceeds 64 MiB");
  return {
    digest: sha256(text),
    codec: STORAGE_CODEC,
    decodedBytes,
    content: brotliCompressSync(text, {
      params: { [constants.BROTLI_PARAM_QUALITY]: 5, [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT },
    }),
  };
}

export interface BlockReference {
  block_slot?: number | null;
  block_digest?: string | null;
  block_bytes?: number | null;
}

export function unpackStorageValue(packed: BlockReference & {
  digest: string;
  codec: string;
  decodedBytes: number;
  content: Uint8Array;
}): unknown {
  if (packed.codec !== STORAGE_CODEC) throw new Error("Unsupported storage codec");
  if (packed.block_slot != null) {
    if (!packed.block_digest || !packed.block_bytes || packed.block_bytes > 4194304) {
      throw new Error("Missing detail block");
    }
    const block = unpackStorageValue({ codec: STORAGE_CODEC, digest: packed.block_digest,
      decodedBytes: packed.block_bytes, content: packed.content });
    if (!Array.isArray(block) || !Number.isInteger(packed.block_slot)
      || packed.block_slot < 0 || packed.block_slot >= block.length) {
      throw new Error("Invalid detail block slot");
    }
    // Validate the original singleton too. A valid block with a wrong pointer
    // must never return another listing's data.
    const value = [block[packed.block_slot]];
    const text = JSON.stringify(value);
    if (Buffer.byteLength(text) !== packed.decodedBytes || sha256(text) !== packed.digest) {
      throw new Error("Detail block reference checksum mismatch");
    }
    return value;
  }
  if (packed.decodedBytes < 0 || packed.decodedBytes > MAX_DECODED_BYTES) {
    throw new Error("Invalid storage bundle size");
  }
  const decoded = brotliDecompressSync(packed.content, { maxOutputLength: MAX_DECODED_BYTES });
  const text = decoded.toString("utf8");
  if (decoded.length !== packed.decodedBytes || sha256(text) !== packed.digest) {
    throw new Error("Storage bundle checksum mismatch");
  }
  return JSON.parse(text) as unknown;
}

// JSON is kept as text here so migrating a PostgreSQL jsonb value never rounds
// large numeric literals through JavaScript's number representation.
export type RawEvidenceEntry = [payloadJson: string, html: string | null];

export function unpackRawEvidence(packed: Parameters<typeof unpackStorageValue>[0]): RawEvidenceEntry[] {
  const value = unpackStorageValue(packed);
  if (!Array.isArray(value) || value.some((entry) =>
    !Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" ||
    (entry[1] !== null && typeof entry[1] !== "string")
  )) {
    throw new Error("Invalid raw evidence bundle");
  }
  return value as RawEvidenceEntry[];
}
