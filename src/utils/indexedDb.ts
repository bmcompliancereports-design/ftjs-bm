import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { BackupPayload, BarangaySettings, FTJSRecord, StoredPhoto } from '../types';
import { DEFAULT_SETTINGS, withSettingsDefaults } from './ftjsLogic';

interface FTJSDatabaseSchema extends DBSchema {
  records: {
    key: string;
    value: FTJSRecord;
    indexes: {
      'by-year-month': [number, number];
      'by-year': number;
    };
  };
  photos: {
    key: string;
    value: StoredPhoto;
  };
  settings: {
    key: string;
    value: BarangaySettings;
  };
}

const DB_NAME = 'bm-ftjs-compliance-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<FTJSDatabaseSchema>> | null = null;

export function getDb(): Promise<IDBPDatabase<FTJSDatabaseSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<FTJSDatabaseSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('records')) {
          const store = db.createObjectStore('records', { keyPath: 'id' });
          store.createIndex('by-year-month', ['year', 'monthIndex']);
          store.createIndex('by-year', 'year');
        }
        if (!db.objectStoreNames.contains('photos')) {
          db.createObjectStore('photos', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllRecords(): Promise<FTJSRecord[]> {
  const db = await getDb();
  return db.getAll('records');
}

export async function saveRecord(record: FTJSRecord): Promise<void> {
  const db = await getDb();
  await db.put('records', { ...record, updatedAt: new Date().toISOString() });
}

export async function saveRecordsBatch(records: FTJSRecord[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('records', 'readwrite');
  for (const record of records) {
    await tx.store.put(record);
  }
  await tx.done;
}

export async function deleteRecordById(id: string): Promise<void> {
  const db = await getDb();
  const existing = await db.get('records', id);
  await db.delete('records', id);
  if (existing?.photoId) {
    await db.delete('photos', existing.photoId);
  }
}

export async function savePhoto(photo: StoredPhoto): Promise<void> {
  const db = await getDb();
  await db.put('photos', photo);
}

export async function getPhotoById(id: string): Promise<StoredPhoto | undefined> {
  const db = await getDb();
  return db.get('photos', id);
}

export async function getAllPhotos(): Promise<StoredPhoto[]> {
  const db = await getDb();
  return db.getAll('photos');
}

export async function getSettings(): Promise<BarangaySettings> {
  const db = await getDb();
  const saved = await db.get('settings', 'default');
  if (!saved) {
    await db.put('settings', DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  }
  return withSettingsDefaults(saved);
}

export async function saveSettings(settings: BarangaySettings): Promise<void> {
  const db = await getDb();
  await db.put('settings', { ...settings, id: 'default' });
}

export async function exportFullBackup(): Promise<BackupPayload> {
  const [records, photos, settings] = await Promise.all([
    getAllRecords(),
    getAllPhotos(),
    getSettings(),
  ]);
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    barangay: settings.barangayName,
    settings,
    records,
    photos,
  };
}

export async function importFullBackup(payload: BackupPayload, mode: 'merge' | 'replace' = 'merge'): Promise<{ recordsImported: number; photosImported: number }> {
  if (!payload || !Array.isArray(payload.records)) {
    throw new Error('Invalid backup JSON format: missing records array.');
  }
  const db = await getDb();

  if (mode === 'replace') {
    const clearTx = db.transaction(['records', 'photos'], 'readwrite');
    await clearTx.objectStore('records').clear();
    await clearTx.objectStore('photos').clear();
    await clearTx.done;
  }

  const tx = db.transaction(['records', 'photos', 'settings'], 'readwrite');
  for (const r of payload.records) {
    if (r && typeof r.id === 'string') {
      await tx.objectStore('records').put(r);
    }
  }
  let photosImported = 0;
  if (Array.isArray(payload.photos)) {
    for (const p of payload.photos) {
      if (p && typeof p.id === 'string' && typeof p.dataUrl === 'string') {
        await tx.objectStore('photos').put(p);
        photosImported += 1;
      }
    }
  }
  if (payload.settings) {
    await tx.objectStore('settings').put({ ...withSettingsDefaults(payload.settings), id: 'default' });
  }
  await tx.done;
  return { recordsImported: payload.records.length, photosImported };
}
