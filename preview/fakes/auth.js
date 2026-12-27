// Stand-in for firebase/auth in the screen preview: already signed in as the person the preview asked for.
const who = (typeof window !== 'undefined' && window.__PREVIEW__?.user) || null;
const user = who && {
  uid: who.uid, email: who.email, displayName: who.name, providerData: [{ providerId: 'password', email: who.email }],
  getIdToken: async () => 'preview',
  getIdTokenResult: async () => ({ claims: who.creator ? { creator: true } : {} }),
  reload: async () => {},
};
const auth = { currentUser: user };

export const getAuth = () => auth;
export const initializeAuth = () => auth;
export const connectAuthEmulator = () => {};
export const onAuthStateChanged = (a, handler) => {
  const t = setTimeout(() => handler(a.currentUser), 0);
  return () => clearTimeout(t);
};
export const signInWithEmailAndPassword = async () => ({ user });
export const createUserWithEmailAndPassword = async () => ({ user });
export const signOut = async () => {};
export const sendPasswordResetEmail = async () => {};
export const updateProfile = async () => {};
export const reauthenticateWithCredential = async () => {};
export const EmailAuthProvider = { credential: () => ({}) };
