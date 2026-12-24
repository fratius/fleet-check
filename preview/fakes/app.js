// Stand-in for firebase/app in the screen preview.
export const initializeApp = () => ({ name: 'preview', options: {} });
export const getApps = () => [];
export const getApp = initializeApp;
