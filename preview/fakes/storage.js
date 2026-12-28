// Stand-in for firebase/storage in the screen preview: every stored photo or video shows the sample picture, or the
// one world.mjs has for its file name (`pictures`).
export const getStorage = () => ({});
export const connectStorageEmulator = () => {};
export const ref = (_storage, path) => ({ fullPath: path, name: String(path).split('/').pop() });
export const getDownloadURL = async (r) => window.__PREVIEW__?.pictures?.[r?.name] || window.__PREVIEW__?.picture || '';
export const getMetadata = async () => ({ size: 200000, contentType: 'image/jpeg' });
export const uploadBytesResumable = () => {
  const done = Promise.resolve({ state: 'success' });
  return {
    on: (_event, _progress, _error, complete) => { done.then(() => complete?.()); return () => {}; },
    then: (a, b) => done.then(a, b),
    cancel: () => true,
  };
};
