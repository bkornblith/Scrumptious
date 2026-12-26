/** Loads the picture library only when there is a picture to work on. It takes the server longer than most requests do. */
export const loadSharp = async () => (await import('sharp')).default;
