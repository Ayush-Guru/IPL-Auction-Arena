/** User-supplied, rights-cleared transparent player images, kept on this device. */
const DB = 'ipl-player-cutouts-v1';
const STORE = 'cutouts';
const MAX_BYTES = 4 * 1024 * 1024;
const changes = new EventTarget();
let connection: Promise<IDBDatabase> | undefined;
const pending = new Map<string, Promise<Blob | null>>();
const keyFor = (id: string) => id.replace(/-ipl$/, '');

function database(): Promise<IDBDatabase> {
  if (connection) return connection;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); connection = undefined; };
      db.onclose = () => { connection = undefined; };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Photo storage is blocked.'));
  });
  connection = opening;
  void opening.catch(() => { if (connection === opening) connection = undefined; });
  return opening;
}

async function transaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = run(tx.objectStore(STORE));
    let value: T;
    req.onsuccess = () => { value = req.result; };
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Photo storage was cancelled.'));
  });
}

export function getPlayerCutout(id: string): Promise<Blob | null> {
  const key = keyFor(id), existing = pending.get(key);
  if (existing) return existing;
  const result = transaction('readonly', store => store.get(key))
    .then(value => value instanceof Blob ? value : null).catch(() => null);
  pending.set(key, result);
  void result.finally(() => { if (pending.get(key) === result) pending.delete(key); });
  return result;
}

/** A transparent PNG/WebP is validated by decoding, not its filename. */
export async function savePlayerCutout(id: string, file: File): Promise<void> {
  if (!['image/png', 'image/webp'].includes(file.type) || !file.size || file.size > MAX_BYTES) throw new Error('Choose a transparent PNG or WebP under 4 MB.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => { image.onload = () => resolve(); image.onerror = () => reject(new Error('The image could not be opened.')); image.src = url; });
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth > 2048 || image.naturalHeight > 2048) throw new Error('Image dimensions must be at most 2048 × 2048 pixels.');
    const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Image validation is unavailable on this browser.');
    ctx.drawImage(image, 0, 0, 128, 128);
    const pixels = ctx.getImageData(0, 0, 128, 128).data;
    let transparent = false, visible = false;
    for (let i = 3; i < pixels.length; i += 4) { if (pixels[i] < 250) transparent = true; if (pixels[i] > 5) visible = true; }
    if (!transparent || !visible) throw new Error('Use a cutout with both a visible player and a transparent background.');
    await transaction('readwrite', store => store.put(file, keyFor(id)));
    pending.delete(keyFor(id));
    changes.dispatchEvent(new Event(keyFor(id)));
  } finally { URL.revokeObjectURL(url); }
}

export async function removePlayerCutout(id: string): Promise<void> {
  await transaction('readwrite', store => store.delete(keyFor(id)));
  pending.delete(keyFor(id));
  changes.dispatchEvent(new Event(keyFor(id)));
}

export function onPlayerCutoutChange(id: string, callback: () => void) {
  const key = keyFor(id); changes.addEventListener(key, callback);
  return () => changes.removeEventListener(key, callback);
}
