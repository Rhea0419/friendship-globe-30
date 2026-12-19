import type { AlbumSettings, MediaKind, Memory } from '../data/memories';
import { DEFAULT_SETTINGS } from '../data/memories';
import { publicUrl } from '../lib/publicUrl';

const DB_NAME = 'friendship-anniversary-album';
const DB_VERSION = 1;

type StoredMedia = {
  id: string;
  type: MediaKind;
  alt: string;
  blobId: string;
};

type StoredMemory = {
  id: string;
  city: string;
  country: string;
  year: number;
  date: string;
  lat: number;
  lng: number;
  caption: string;
  media: StoredMedia[];
};

type BlobRecord = {
  id: string;
  blob: Blob;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('memories')) db.createObjectStore('memories', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const request = run(store);
    tx.oncomplete = () => {
      db.close();
      resolve(request ? request.result : undefined);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadSettings(): Promise<AlbumSettings> {
  const db = await openDb();
  const tx = db.transaction('settings', 'readonly');
  const record = await requestToPromise(tx.objectStore('settings').get('album'));
  db.close();
  if (!record) return { ...DEFAULT_SETTINGS };
  const value = record as AlbumSettings & { id: string };
  return {
    title: value.title || DEFAULT_SETTINGS.title,
    subtitle: value.subtitle || DEFAULT_SETTINGS.subtitle,
    tagline: value.tagline || DEFAULT_SETTINGS.tagline,
    letterTo: value.letterTo || DEFAULT_SETTINGS.letterTo,
    letterBody: value.letterBody || DEFAULT_SETTINGS.letterBody,
    letterSign: value.letterSign || DEFAULT_SETTINGS.letterSign,
  };
}

export async function saveSettings(settings: AlbumSettings): Promise<void> {
  await withStore('settings', 'readwrite', (store) => {
    store.put({ id: 'album', ...settings });
  });
}

export async function loadCustomMemories(): Promise<Memory[]> {
  const db = await openDb();
  const tx = db.transaction(['memories', 'blobs'], 'readonly');
  const stored = (await requestToPromise(tx.objectStore('memories').getAll())) as StoredMemory[];
  const blobs = (await requestToPromise(tx.objectStore('blobs').getAll())) as BlobRecord[];
  db.close();

  const blobMap = new Map(blobs.map((item) => [item.id, item.blob]));
  return stored.map((memory) => ({
    id: memory.id,
    city: memory.city,
    country: memory.country,
    year: memory.year,
    date: memory.date,
    lat: memory.lat,
    lng: memory.lng,
    caption: memory.caption,
    custom: true,
    media: memory.media.map((item) => {
      const blob = blobMap.get(item.blobId);
      return {
        id: item.id,
        type: item.type,
        alt: item.alt,
        src: blob ? URL.createObjectURL(blob) : publicUrl('memories/placeholder.svg'),
      };
    }),
  }));
}

export async function saveCustomMemory(memory: Memory, files: File[]): Promise<Memory> {
  const storedMedia: StoredMedia[] = [];
  const resolvedMedia = [];

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const blobId = `${memory.id}-media-${index}`;
    await withStore('blobs', 'readwrite', (store) => {
      store.put({ id: blobId, blob: file });
    });
    const type: MediaKind = file.type.startsWith('video') ? 'video' : 'image';
    storedMedia.push({ id: blobId, type, alt: `${memory.city}的回忆`, blobId });
    resolvedMedia.push({
      id: blobId,
      type,
      alt: `${memory.city}的回忆`,
      src: URL.createObjectURL(file),
    });
  }

  if (storedMedia.length === 0) {
    resolvedMedia.push({
      id: `${memory.id}-placeholder`,
      type: 'image' as const,
      alt: `${memory.city}的回忆`,
      src: publicUrl('memories/placeholder.svg'),
    });
  }

  const stored: StoredMemory = {
    id: memory.id,
    city: memory.city,
    country: memory.country,
    year: memory.year,
    date: memory.date,
    lat: memory.lat,
    lng: memory.lng,
    caption: memory.caption,
    media: storedMedia,
  };

  await withStore('memories', 'readwrite', (store) => {
    store.put(stored);
  });

  return { ...memory, custom: true, media: resolvedMedia };
}

export async function deleteCustomMemory(memory: Memory): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(['memories', 'blobs'], 'readwrite');
  tx.objectStore('memories').delete(memory.id);
  for (const item of memory.media) {
    if (item.src.startsWith('blob:')) URL.revokeObjectURL(item.src);
    tx.objectStore('blobs').delete(item.id);
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function saveCustomAudio(file: File): Promise<string> {
  await withStore('blobs', 'readwrite', (store) => {
    store.put({ id: 'custom-audio', blob: file });
  });
  return URL.createObjectURL(file);
}

export async function loadCustomAudio(): Promise<string | null> {
  const db = await openDb();
  const tx = db.transaction('blobs', 'readonly');
  const record = (await requestToPromise(tx.objectStore('blobs').get('custom-audio'))) as BlobRecord | undefined;
  db.close();
  return record ? URL.createObjectURL(record.blob) : null;
}
