const DATABASE = 'forum-erp.recordings';
const STORE = 'video';

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function runRequest(mode, action) {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = action(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error || request.error || new Error('Операция с записью прервана.'));
      transaction.onerror = () => reject(transaction.error || request.error);
    });
  } finally {
    database.close();
  }
}

export function saveRecording(id, file) {
  return runRequest('readwrite', (store) => store.put(file, id));
}

export function getRecording(id) {
  return runRequest('readonly', (store) => store.get(id));
}

export function deleteRecording(id) {
  return runRequest('readwrite', (store) => store.delete(id));
}
