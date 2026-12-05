export interface ParsedId3Tags {
  title?: string;
  artist?: string;
  album?: string;
  composer?: string;
  year?: string;
  genre?: string;
  coverArtDataUrl?: string;
}

function decodeTextFrame(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const encoding = bytes[0];
  const payload = bytes.slice(1);

  try {
    if (encoding === 0) {
      return new TextDecoder('iso-8859-1').decode(payload).replace(/\0/g, '').trim();
    }
    if (encoding === 1) {
      // UTF-16 with BOM
      if (payload.length >= 2 && payload[0] === 0xfe && payload[1] === 0xff) {
        return new TextDecoder('utf-16be').decode(payload.slice(2)).replace(/\0/g, '').trim();
      }
      if (payload.length >= 2 && payload[0] === 0xff && payload[1] === 0xfe) {
        return new TextDecoder('utf-16le').decode(payload.slice(2)).replace(/\0/g, '').trim();
      }
      return new TextDecoder('utf-16le').decode(payload).replace(/\0/g, '').trim();
    }
    if (encoding === 2) {
      return new TextDecoder('utf-16be').decode(payload).replace(/\0/g, '').trim();
    }
    return new TextDecoder('utf-8').decode(payload).replace(/\0/g, '').trim();
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(payload).replace(/\0/g, '').trim();
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function parseApicFrame(bytes: Uint8Array): string | undefined {
  if (bytes.length < 10) return undefined;
  const encoding = bytes[0];
  let offset = 1;

  // MIME type (null-terminated ISO-8859-1)
  let mimeEnd = offset;
  while (mimeEnd < bytes.length && bytes[mimeEnd] !== 0) mimeEnd++;
  let mime = new TextDecoder('iso-8859-1').decode(bytes.slice(offset, mimeEnd)).trim();
  if (!mime || mime === 'JPG') mime = 'image/jpeg';
  if (mime === 'PNG') mime = 'image/png';
  offset = mimeEnd + 1;

  // Picture type (1 byte)
  offset += 1;
  if (offset >= bytes.length) return undefined;

  // Description (null-terminated, 2 bytes for UTF-16)
  if (encoding === 1 || encoding === 2) {
    while (offset + 1 < bytes.length && !(bytes[offset] === 0 && bytes[offset + 1] === 0)) {
      offset += 2;
    }
    offset += 2;
  } else {
    while (offset < bytes.length && bytes[offset] !== 0) {
      offset += 1;
    }
    offset += 1;
  }

  if (offset >= bytes.length) return undefined;
  const imgBytes = bytes.slice(offset);
  if (imgBytes.length < 64 || imgBytes.length > 1_500_000) return undefined;

  return `data:${mime};base64,${bytesToBase64(imgBytes)}`;
}

function readSynchsafe(view: DataView, offset: number): number {
  return (
    ((view.getUint8(offset) & 0x7f) << 21) |
    ((view.getUint8(offset + 1) & 0x7f) << 14) |
    ((view.getUint8(offset + 2) & 0x7f) << 7) |
    (view.getUint8(offset + 3) & 0x7f)
  );
}

/**
 * Pure TypeScript ID3v2.3 / ID3v2.4 & ID3v1 tag reader for MP3 blobs.
 */
export async function parseMp3Id3Tags(blob: Blob): Promise<ParsedId3Tags> {
  const result: ParsedId3Tags = {};
  try {
    // Inspect up to first 512KB for ID3v2 tags & embedded cover art
    const headSize = Math.min(blob.size, 512 * 1024);
    const buffer = await blob.slice(0, headSize).arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);

    if (
      bytes.length >= 10 &&
      bytes[0] === 0x49 && // 'I'
      bytes[1] === 0x44 && // 'D'
      bytes[2] === 0x33 // '3'
    ) {
      const majorVersion = bytes[3];
      const tagSize = readSynchsafe(view, 6);
      const limit = Math.min(10 + tagSize, bytes.length);
      let offset = 10;

      // Skip extended header if present
      const flags = bytes[5];
      if ((flags & 0x40) !== 0 && offset + 4 <= limit) {
        const extSize = majorVersion === 4 ? readSynchsafe(view, offset) : view.getUint32(offset);
        offset += extSize + 4;
      }

      while (offset + 10 <= limit) {
        const frameId = String.fromCharCode(
          bytes[offset],
          bytes[offset + 1],
          bytes[offset + 2],
          bytes[offset + 3]
        );
        if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

        const frameSize =
          majorVersion === 4 ? readSynchsafe(view, offset + 4) : view.getUint32(offset + 4);
        if (frameSize <= 0 || offset + 10 + frameSize > limit) break;

        const frameBytes = bytes.slice(offset + 10, offset + 10 + frameSize);

        if (frameId === 'TIT2') result.title = decodeTextFrame(frameBytes);
        else if (frameId === 'TPE1') result.artist = decodeTextFrame(frameBytes);
        else if (frameId === 'TALB') result.album = decodeTextFrame(frameBytes);
        else if (frameId === 'TCOM' || frameId === 'TPE2') {
          if (!result.composer || frameId === 'TCOM') {
            result.composer = decodeTextFrame(frameBytes);
          }
        } else if (frameId === 'TYER' || frameId === 'TDRC') {
          const yr = decodeTextFrame(frameBytes).match(/(19|20)\d{2}/)?.[0];
          if (yr) result.year = yr;
        } else if (frameId === 'TCON') {
          result.genre = decodeTextFrame(frameBytes);
        } else if (frameId === 'APIC' && !result.coverArtDataUrl) {
          result.coverArtDataUrl = parseApicFrame(frameBytes);
        }

        offset += 10 + frameSize;
      }
    }

    // Fallback to ID3v1 tail (last 128 bytes) if title is still missing
    if (!result.title && blob.size >= 128) {
      const tailBuf = await blob.slice(blob.size - 128).arrayBuffer();
      const tail = new Uint8Array(tailBuf);
      if (tail[0] === 0x54 && tail[1] === 0x41 && tail[2] === 0x47) {
        const dec = new TextDecoder('iso-8859-1');
        const t = dec.decode(tail.slice(3, 33)).replace(/\0/g, '').trim();
        const a = dec.decode(tail.slice(33, 63)).replace(/\0/g, '').trim();
        const alb = dec.decode(tail.slice(63, 93)).replace(/\0/g, '').trim();
        const yr = dec.decode(tail.slice(93, 97)).replace(/\0/g, '').trim();
        if (t) result.title = t;
        if (a && !result.artist) result.artist = a;
        if (alb && !result.album) result.album = alb;
        if (yr && !result.year) result.year = yr;
      }
    }
  } catch {
    // Non-fatal: gracefully return whatever tags were extracted
  }
  return result;
}
