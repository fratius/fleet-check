// Stand-in for firebase/functions in the screen preview: no server code runs. A call answers with what world.mjs put
// under `calls` for its name; any other call is refused and listed by preview.mjs.
export const getFunctions = () => ({});
export const connectFunctionsEmulator = () => {};
export const httpsCallable = (_functions, name) => async () => {
  const calls = window.__PREVIEW__?.calls || {};
  if (name in calls) return { data: calls[name] };
  (window.__PREVIEW_MISSING__ ||= []).push(name);
  throw Object.assign(new Error(`"${name}" isn't part of the preview.`), { code: 'functions/unimplemented' });
};
