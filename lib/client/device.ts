// What this browser keeps, so the app opens without waiting for the server and unsent changes survive closing it.
// Where a browser refuses storage, everything still works until the page is closed.

/** `copies` holds recipes by id, `waiting` the changes to send in order, and `kept` everything else. */
type Place = 'copies' | 'waiting' | 'kept';
const PLACES: Place[] = ['copies', 'waiting', 'kept'];

const NAME = 'scrumptious';
/** Goes up when what is kept changes shape, or when the server reads the same recipe differently. Copies then start over. */
const VERSION = 1;

const OPEN_LIMIT = 1500;

let opening: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((done, fail) => {
    const request = indexedDB.open(NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const place of PLACES) {
        // Unsent changes are the only thing the server doesn't have.
        if (place !== 'waiting' && db.objectStoreNames.contains(place)) db.deleteObjectStore(place);
        if (!db.objectStoreNames.contains(place)) db.createObjectStore(place);
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      const again = () => { opening = undefined; };
      db.onclose = again;
      // A newer version of the app is opening in another tab.
      db.onversionchange = () => { db.close(); again(); };
      done(db);
    };
    request.onerror = () => fail(request.error);
    // Some browsers now and then never answer, and the app shouldn't wait for them.
    setTimeout(() => fail(new Error('Storage didn’t open')), OPEN_LIMIT);
  });
  opening.catch(() => { opening = undefined; });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (place: (name: Place) => IDBObjectStore) => () => T): Promise<T> {
  const once = async () => {
    const db = await open();
    return new Promise<T>((done, fail) => {
      const transaction = db.transaction(PLACES, mode);
      const result = work((name) => transaction.objectStore(name));
      transaction.oncomplete = () => done(result());
      transaction.onabort = () => fail(transaction.error);
    });
  };
  try {
    return await once();
  } catch {
    // iPhones drop the connection of an app that has been in the background.
    opening = undefined;
    return once();
  }
}

export const device = {
  /** Everything in a place, in order of its key. */
  all: <T>(name: Place): Promise<T[]> => run('readonly', (place) => {
    const request = place(name).getAll();
    return () => request.result as T[];
  }),
  get: <T>(key: string): Promise<T | undefined> => run('readonly', (place) => {
    const request = place('kept').get(key);
    return () => request.result as T | undefined;
  }),
  put: (name: Place, entries: Record<string, unknown>): Promise<void> => run('readwrite', (place) => {
    for (const [key, value] of Object.entries(entries)) place(name).put(value, key);
    return () => {};
  }),
  remove: (name: Place, keys: string[]): Promise<void> => run('readwrite', (place) => {
    for (const key of keys) place(name).delete(key);
    return () => {};
  }),
  clear: (...names: Place[]): Promise<void> => run('readwrite', (place) => {
    for (const name of names) place(name).clear();
    return () => {};
  }),
};

const USER = 'user';

/** Called on signing in. Whatever someone else left here goes. */
export async function belongsTo(user: string): Promise<void> {
  try {
    if ((await device.get(USER)) === user) return;
    await device.clear('copies', 'waiting', 'kept');
    await device.put('kept', { [USER]: user });
  } catch {
    // Nothing can be kept here, so nothing was.
  }
}

/** Called when this browser is no longer signed in. Unsent changes stay for when the same person is back. */
export async function forgetCopies(): Promise<void> {
  try {
    const user = await device.get(USER);
    await device.clear('copies', 'kept');
    if (user) await device.put('kept', { [USER]: user });
  } catch {
    // Nothing can be kept here, so nothing was.
  }
}

export async function forgetEverything(): Promise<void> {
  await device.clear('copies', 'waiting', 'kept').catch(() => {});
}
