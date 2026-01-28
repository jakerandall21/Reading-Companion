/**
 * Storage Service
 * Handles persistence using IndexedDB for documents and threads
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Document, SearchThread, UIState } from '../types';

const DB_NAME = 'theodore-db';
const DB_VERSION = 1;

interface TheodoreDB extends DBSchema {
  documents: {
    key: string;
    value: Document;
    indexes: {
      'by-hash': string;
      'by-date': Date;
    };
  };
  threads: {
    key: string;
    value: SearchThread;
    indexes: {
      'by-document': string;
      'by-date': Date;
    };
  };
  settings: {
    key: string;
    value: UIState;
  };
}

let dbInstance: IDBPDatabase<TheodoreDB> | null = null;

/**
 * Initializes and returns the database instance
 */
async function getDB(): Promise<IDBPDatabase<TheodoreDB>> {
  if (dbInstance) {
    return dbInstance;
  }

  dbInstance = await openDB<TheodoreDB>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      // Documents store
      if (!db.objectStoreNames.contains('documents')) {
        const docStore = db.createObjectStore('documents', { keyPath: 'id' });
        docStore.createIndex('by-hash', 'fileHash');
        docStore.createIndex('by-date', 'lastAccessedAt');
      }

      // Threads store
      if (!db.objectStoreNames.contains('threads')) {
        const threadStore = db.createObjectStore('threads', { keyPath: 'id' });
        threadStore.createIndex('by-document', 'documentId');
        threadStore.createIndex('by-date', 'updatedAt');
      }

      // Settings store
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings');
      }
    },
  });

  return dbInstance;
}

// Document operations

/**
 * Saves a document to the database
 */
export async function saveDocument(document: Document): Promise<void> {
  const db = await getDB();
  await db.put('documents', document);
}

/**
 * Retrieves a document by ID
 */
export async function getDocument(id: string): Promise<Document | undefined> {
  const db = await getDB();
  return db.get('documents', id);
}

/**
 * Retrieves a document by file hash (for deduplication)
 */
export async function getDocumentByHash(hash: string): Promise<Document | undefined> {
  const db = await getDB();
  return db.getFromIndex('documents', 'by-hash', hash);
}

/**
 * Gets all documents, sorted by last accessed date
 */
export async function getAllDocuments(): Promise<Document[]> {
  const db = await getDB();
  const documents = await db.getAllFromIndex('documents', 'by-date');
  return documents.reverse(); // Most recent first
}

/**
 * Updates document access time
 */
export async function updateDocumentAccess(id: string): Promise<void> {
  const db = await getDB();
  const document = await db.get('documents', id);

  if (document) {
    document.lastAccessedAt = new Date();
    await db.put('documents', document);
  }
}

/**
 * Deletes a document and its associated threads
 */
export async function deleteDocument(id: string): Promise<void> {
  const db = await getDB();

  // Delete associated threads first
  const threads = await db.getAllFromIndex('threads', 'by-document', id);
  const tx = db.transaction(['documents', 'threads'], 'readwrite');

  for (const thread of threads) {
    await tx.objectStore('threads').delete(thread.id);
  }

  await tx.objectStore('documents').delete(id);
  await tx.done;
}

// Thread operations

/**
 * Saves a thread to the database
 */
export async function saveThread(thread: SearchThread): Promise<void> {
  const db = await getDB();
  await db.put('threads', thread);
}

/**
 * Retrieves a thread by ID
 */
export async function getThread(id: string): Promise<SearchThread | undefined> {
  const db = await getDB();
  return db.get('threads', id);
}

/**
 * Gets all threads for a document
 */
export async function getThreadsByDocument(documentId: string): Promise<SearchThread[]> {
  const db = await getDB();
  const threads = await db.getAllFromIndex('threads', 'by-document', documentId);
  return threads.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

/**
 * Gets all threads, sorted by date
 */
export async function getAllThreads(): Promise<SearchThread[]> {
  const db = await getDB();
  const threads = await db.getAllFromIndex('threads', 'by-date');
  return threads.reverse(); // Most recent first
}

/**
 * Deletes a thread
 */
export async function deleteThread(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('threads', id);
}

/**
 * Deletes all threads for a document
 */
export async function deleteThreadsByDocument(documentId: string): Promise<void> {
  const db = await getDB();
  const threads = await db.getAllFromIndex('threads', 'by-document', documentId);

  const tx = db.transaction('threads', 'readwrite');
  for (const thread of threads) {
    await tx.store.delete(thread.id);
  }
  await tx.done;
}

// Settings operations

const SETTINGS_KEY = 'ui-settings';

/**
 * Saves UI settings
 */
export async function saveSettings(settings: UIState): Promise<void> {
  const db = await getDB();
  await db.put('settings', settings, SETTINGS_KEY);
}

/**
 * Retrieves UI settings
 */
export async function getSettings(): Promise<UIState | undefined> {
  const db = await getDB();
  return db.get('settings', SETTINGS_KEY);
}

// Utility functions

/**
 * Clears all data from the database
 */
export async function clearAllData(): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['documents', 'threads', 'settings'], 'readwrite');

  await tx.objectStore('documents').clear();
  await tx.objectStore('threads').clear();
  await tx.objectStore('settings').clear();

  await tx.done;
}

/**
 * Gets database statistics
 */
export async function getStorageStats(): Promise<{
  documentCount: number;
  threadCount: number;
  estimatedSize: number;
}> {
  const db = await getDB();

  const documentCount = await db.count('documents');
  const threadCount = await db.count('threads');

  // Estimate storage size (rough approximation)
  let estimatedSize = 0;

  if ('storage' in navigator && 'estimate' in navigator.storage) {
    const estimate = await navigator.storage.estimate();
    estimatedSize = estimate.usage || 0;
  }

  return {
    documentCount,
    threadCount,
    estimatedSize,
  };
}

/**
 * Exports all data for backup
 */
export async function exportAllData(): Promise<{
  documents: Document[];
  threads: SearchThread[];
  settings: UIState | undefined;
}> {
  const db = await getDB();

  const documents = await db.getAll('documents');
  const threads = await db.getAll('threads');
  const settings = await db.get('settings', SETTINGS_KEY);

  return { documents, threads, settings };
}

/**
 * Imports data from backup
 */
export async function importData(data: {
  documents?: Document[];
  threads?: SearchThread[];
  settings?: UIState;
}): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['documents', 'threads', 'settings'], 'readwrite');

  if (data.documents) {
    for (const doc of data.documents) {
      await tx.objectStore('documents').put(doc);
    }
  }

  if (data.threads) {
    for (const thread of data.threads) {
      await tx.objectStore('threads').put(thread);
    }
  }

  if (data.settings) {
    await tx.objectStore('settings').put(data.settings, SETTINGS_KEY);
  }

  await tx.done;
}
