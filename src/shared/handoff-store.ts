/// <reference types="chrome"/>

export interface StagedHandoff {
    blob: Blob;
    name: string;
    type: string;
}

const DB_NAME = 'localpdf-extension-handoff';
const STORE = 'files';
const KEY = 'pending';

function openDb(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () => {
            request.result.createObjectStore(STORE);
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Unable to open handoff store'));
    });
}

export async function saveHandoff(record: StagedHandoff): Promise<void> {
    const db = await openDb();
    try {
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(record, KEY);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error ?? new Error('Unable to stage file'));
            tx.onabort = () => reject(tx.error ?? new Error('Staging aborted'));
        });
    } finally {
        db.close();
    }
}

export async function readHandoff(): Promise<StagedHandoff | null> {
    const db = await openDb();
    try {
        return await new Promise<StagedHandoff | null>((resolve, reject) => {
            const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
            request.onsuccess = () => resolve((request.result as StagedHandoff | undefined) ?? null);
            request.onerror = () => reject(request.error ?? new Error('Unable to read staged file'));
        });
    } finally {
        db.close();
    }
}

export async function clearHandoff(): Promise<void> {
    const db = await openDb();
    try {
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).delete(KEY);
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error ?? new Error('Unable to clear staged file'));
            tx.onabort = () => reject(tx.error ?? new Error('Clear aborted'));
        });
    } finally {
        db.close();
    }
}
