export type AudioMetadata = { title?: string; artist?: string; cover?: File };

function frameSize(bytes: Uint8Array, version: number) {
  if (version === 4) {
    if (bytes.some((byte) => byte > 127)) return 0;
    return (bytes[0] << 21) | (bytes[1] << 14) | (bytes[2] << 7) | bytes[3];
  }
  return new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
}

function readText(bytes: Uint8Array) {
  if (!bytes.length) return '';
  const encoding = bytes[0];
  const data = bytes.subarray(1);
  const end = data.findIndex((byte) => byte === 0);
  const value = data.subarray(0, end < 0 ? data.length : end);
  if (encoding === 1) return new TextDecoder('utf-16').decode(value).trim();
  if (encoding === 2) {
    const evenBytes = value.length % 2 ? value.subarray(0, value.length - 1) : value;
    const swapped = new Uint8Array(evenBytes.length);
    for (let index = 0; index < evenBytes.length; index += 2) {
      swapped[index] = evenBytes[index + 1];
      swapped[index + 1] = evenBytes[index];
    }
    return new TextDecoder('utf-16').decode(swapped).trim();
  }
  return new TextDecoder(encoding === 3 ? 'utf-8' : 'iso-8859-1').decode(value).trim();
}

function readPicture(bytes: Uint8Array) {
  if (bytes.length < 5) return undefined;
  const encoding = bytes[0];
  let position = 1;
  while (position < bytes.length && bytes[position] !== 0) position++;
  const mime = new TextDecoder('iso-8859-1').decode(bytes.subarray(1, position)) || 'image/jpeg';
  position += 2;
  const terminatorSize = encoding === 1 || encoding === 2 ? 2 : 1;
  while (position + terminatorSize <= bytes.length) {
    const terminated = terminatorSize === 1 ? bytes[position] === 0 : bytes[position] === 0 && bytes[position + 1] === 0;
    if (terminated) { position += terminatorSize; break; }
    position += terminatorSize;
  }
  if (position >= bytes.length) return undefined;
  const subtype = mime.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'jpg';
  return new File([bytes.subarray(position)], `embedded-cover.${subtype}`, { type: mime });
}

export async function readAudioMetadata(file: File): Promise<AudioMetadata> {
  if (!file.name.toLowerCase().endsWith('.mp3') || file.size < 10) return {};
  const header = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (header[0] !== 0x49 || header[1] !== 0x44 || header[2] !== 0x33) return {};
  const version = header[3];
  if (version < 3 || version > 4) return {};
  const tagLength = frameSize(header.subarray(6, 10), 4);
  if (!tagLength || tagLength > 16 * 1024 * 1024 || tagLength + 10 > file.size) return {};
  const tag = new Uint8Array(await file.slice(10, tagLength + 10).arrayBuffer());
  const result: AudioMetadata = {};
  for (let position = 0; position + 10 <= tag.length;) {
    const id = new TextDecoder('ascii').decode(tag.subarray(position, position + 4));
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const size = frameSize(tag.subarray(position + 4, position + 8), version);
    const start = position + 10;
    const end = start + size;
    if (!size || end > tag.length) break;
    const data = tag.subarray(start, end);
    if (id === 'TIT2' && !result.title) result.title = readText(data);
    if (id === 'TPE1' && !result.artist) result.artist = readText(data);
    if (id === 'APIC' && !result.cover) result.cover = readPicture(data);
    position = end;
    if (result.title && result.artist && result.cover) break;
  }
  return result;
}

export async function readAudioDuration(file: File): Promise<number | undefined> {
  const source = URL.createObjectURL(file);
  const audio = new Audio();

  return new Promise((resolve) => {
    let finished = false;
    const finish = (duration?: number) => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timeout);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('error', onError);
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(source);
      resolve(duration);
    };
    const onLoadedMetadata = () => {
      const duration = audio.duration;
      finish(Number.isFinite(duration) && duration > 0 ? Math.round(duration) : undefined);
    };
    const onError = () => finish();
    const timeout = window.setTimeout(() => finish(), 8000);

    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('error', onError);
    audio.src = source;
    audio.load();
  });
}

export function formatDuration(seconds: number) {
  const wholeSeconds = Math.floor(seconds);
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, '0')}`;
}
