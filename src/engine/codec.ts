import { DocumentError, parseDocument, serializeDocument, type SharedDocument } from "./scenario";

/** A crafted link must not expand into something that freezes the tab. */
export const MAX_JSON_BYTES = 512 * 1024;
const MAX_LINK_CHARS = 64 * 1024;

type Bytes = Uint8Array<ArrayBuffer>;

async function pump(bytes: Bytes, transform: CompressionStream | DecompressionStream, limit: number): Promise<Bytes> {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new DocumentError("size");
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function encodeDocument(doc: SharedDocument): Promise<string> {
  const packed = await pump(new TextEncoder().encode(serializeDocument(doc)), new CompressionStream("deflate-raw"), Infinity);
  let binary = "";
  for (const byte of packed) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function decodeDocument(text: string): Promise<SharedDocument> {
  if (text.length > MAX_LINK_CHARS) throw new DocumentError("size");
  let json: string;
  try {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    json = new TextDecoder().decode(await pump(bytes, new DecompressionStream("deflate-raw"), MAX_JSON_BYTES));
  } catch (error) {
    if (error instanceof DocumentError) throw error;
    throw new DocumentError("syntax");
  }
  return parseDocument(json);
}
