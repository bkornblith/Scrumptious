import { api } from './api';
import { hold } from './update';

// A picture gets its name here, so a recipe can be saved and shown with it while it is still on its way to the server.

/** What to show for pictures that are on their way, by name. */
const onTheWay = new Map<string, string>();
const warn = (e: BeforeUnloadEvent) => e.preventDefault();

export const newPictureName = () => `${crypto.randomUUID()}.webp`;
export const localPicture = (name: string) => onTheWay.get(name);

export async function sendPicture(file: File, name: string): Promise<void> {
  const url = URL.createObjectURL(file);
  onTheWay.set(name, url);
  const release = hold();
  window.addEventListener('beforeunload', warn);
  try {
    await api.addPicture(file, name);
  } finally {
    onTheWay.delete(name);
    URL.revokeObjectURL(url);
    release();
    if (!onTheWay.size) window.removeEventListener('beforeunload', warn);
  }
}
