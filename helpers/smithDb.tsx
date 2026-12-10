// Conversations live in the visitor's own browser (IndexedDB), so chats stay private
// and need no account. If IndexedDB is unavailable, it degrades to in-memory storage.

const DB_NAME = "smith-chats";
const STORE = "conversations";

let dbPromise: Promise<IDBDatabase | null> | null = null;
const memory = new Map<string, unknown>();

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function request<T>(db: IDBDatabase, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = run(tx.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export const smithDb = {
  async loadConversations<T>(): Promise<T[]> {
    const db = await openDb();
    if (!db) return Array.from(memory.values()) as T[];
    try {
      return (await request(db, "readonly", (s) => s.getAll())) as T[];
    } catch {
      return [];
    }
  },

  async saveConversation(conversation: { id: string }): Promise<void> {
    const db = await openDb();
    if (!db) {
      memory.set(conversation.id, conversation);
      return;
    }
    try {
      await request(db, "readwrite", (s) => s.put(conversation));
    } catch (err) {
      console.error("Couldn't save conversation", err);
    }
  },

  async deleteConversation(id: string): Promise<void> {
    const db = await openDb();
    if (!db) {
      memory.delete(id);
      return;
    }
    try {
      await request(db, "readwrite", (s) => s.delete(id));
    } catch (err) {
      console.error("Couldn't delete conversation", err);
    }
  },

  async clear(): Promise<void> {
    const db = await openDb();
    if (!db) {
      memory.clear();
      return;
    }
    try {
      await request(db, "readwrite", (s) => s.clear());
    } catch (err) {
      console.error("Couldn't clear conversations", err);
    }
  },
};
