import { EXPORT_LIMITS } from "./profile.ts";

const encoder = new TextEncoder();

function write(target: Uint8Array, text: string, offset: number) {
  target.set(encoder.encode(text), offset);
}

/** gzip nível padrão via Web Streams: igual no navegador e no Node 24. */
async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// POSIX ustar: nomes são exclusivamente caminhos internos gerados pela aplicação.
export async function packageArchive(
  entries: Map<string, Uint8Array>,
  now: number,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let total = 1024;
  for (const [name, content] of entries) {
    if (
      encoder.encode(name).byteLength > 100 ||
      !/^[-A-Za-z0-9_./]+$/.test(name) ||
      name.includes("..")
    )
      throw new Error("archive_path");
    const header = new Uint8Array(512);
    write(header, name, 0);
    write(header, "0000644\0", 100);
    write(header, "0000000\0", 108);
    write(header, "0000000\0", 116);
    write(header, content.byteLength.toString(8).padStart(11, "0") + "\0", 124);
    write(header, now.toString(8).padStart(11, "0") + "\0", 136);
    header.fill(32, 148, 156);
    header[156] = 48;
    write(header, "ustar\0", 257);
    write(header, "00", 263);
    let checksum = 0;
    for (const byte of header) checksum += byte;
    write(header, checksum.toString(8).padStart(6, "0") + "\0 ", 148);
    const padding = (512 - (content.byteLength % 512)) % 512;
    total += 512 + content.byteLength + padding;
    if (total > EXPORT_LIMITS.expandedBytes) throw new Error("archive_size");
    chunks.push(header, content, new Uint8Array(padding));
  }
  chunks.push(new Uint8Array(1024));
  const tar = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    tar.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return gzip(tar);
}
