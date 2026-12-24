import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, deleteUser } from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc, deleteDoc, runTransaction } from 'firebase/firestore';

const app = initializeApp({
  apiKey: 'AIzaSyDXhUHNvgyaFdz6xPB-i0gOXEXyi7zaAAE',
  authDomain: 'vrachtline.firebaseapp.com',
  projectId: 'vrachtline',
  appId: '1:313872998450:web:21508b37d62168b3a69c2b',
});
const auth = getAuth(app);
const db = getFirestore(app);
const SESSION = Math.random().toString(36).slice(2);

let activeUid: string | null = null;
let latest = '';
let last = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

export async function cloudSignIn(mode: 'login' | 'register', username: string, password: string) {
  const email = `${username.toLowerCase()}@vrachtline.example`;
  const fn = mode === 'login' ? signInWithEmailAndPassword : createUserWithEmailAndPassword;
  const { user } = await fn(auth, email, password);
  const ref = doc(db, 'saves', user.uid);
  const snap = await getDoc(ref);
  await setDoc(ref, { session: SESSION }, { merge: true });
  activeUid = user.uid;
  return { uid: user.uid, saved: (snap.data()?.data as string) ?? null };
}

export const isSyncing = (uid: string) => uid === activeUid;

async function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!activeUid || !latest) return;
  last = Date.now();
  const ref = doc(db, 'saves', activeUid);
  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    // Ander apparaat heeft ingelogd: niet overschrijven
    if (snap.data()?.session !== SESSION) { activeUid = null; return; }
    t.update(ref, { data: latest });
  }).catch(console.error);
}

export function queueUpload(uid: string, data: string) {
  if (uid !== activeUid) return;
  latest = data;
  if (!timer) timer = setTimeout(flush, Math.max(0, 30000 - (Date.now() - last)));
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
});

export async function cloudLogout() {
  await flush();
  activeUid = null;
  latest = '';
  await signOut(auth);
}

export async function cloudDelete() {
  const user = auth.currentUser;
  if (!user) return;
  activeUid = null;
  await deleteDoc(doc(db, 'saves', user.uid));
  await deleteUser(user);
}