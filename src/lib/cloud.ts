import { initializeApp } from 'firebase/app';
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  deleteUser,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  addDoc,
  collection,
  query,
  orderBy,
  limit,
  limitToLast,
  onSnapshot,
  runTransaction,
  increment,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  type PartyFullState,
  type PartyMemberSummary,
  type PartyMode,
  type PartySummary,
  PLAYER_COLORS,
} from '../shared/maritime';

const app = initializeApp({
  apiKey: 'AIzaSyDXhUHNvgyaFdz6xPB-i0gOXEXyi7zaAAE',
  authDomain: 'vrachtline.firebaseapp.com',
  projectId: 'vrachtline',
  appId: '1:313872998450:web:21508b37d62168b3a69c2b',
});
const auth = getAuth(app);
const db = getFirestore(app);

const DEVICE_SESSION_KEY = 'vrachtline_device_session';
function getOrCreateDeviceSession(): string {
  try {
    const existing = localStorage.getItem(DEVICE_SESSION_KEY);
    if (existing && /^[a-z0-9]{6,32}$/i.test(existing)) return existing;
    const fresh = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_SESSION_KEY, fresh);
    return fresh;
  } catch {
    return Math.random().toString(36).slice(2);
  }
}
const SESSION = getOrCreateDeviceSession();

export const SYNC_MS = 30000;
export const PARTY_SYNC_MS = 5000;

let activeUid: string | null = null;
let latest = '';
let last = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

// Per-party member sync throttling (max 1 write per 5s per party, Spark-plan friendly)
interface PartySyncSlot {
  pending: CloudMemberDoc | null;
  lastPushMs: number;
  lastSig: string;
  timer: ReturnType<typeof setTimeout> | null;
}

let activePartyCode: string | null = null;
let activeUsername = '';
const partySyncSlots = new Map<string, PartySyncSlot>();

function getSyncSlot(code: string): PartySyncSlot {
  let slot = partySyncSlots.get(code);
  if (!slot) {
    slot = { pending: null, lastPushMs: 0, lastSig: '', timer: null };
    partySyncSlots.set(code, slot);
  }
  return slot;
}

function clearSyncSlot(code: string) {
  const slot = partySyncSlots.get(code);
  if (!slot) return;
  if (slot.timer) clearTimeout(slot.timer);
  partySyncSlots.delete(code);
}

function clearAllSyncSlots() {
  for (const slot of partySyncSlots.values()) {
    if (slot.timer) clearTimeout(slot.timer);
  }
  partySyncSlots.clear();
}

export interface CloudMemberDoc extends PartyMemberSummary {
  joinedAtMs: number;
  updatedAtMs: number;
}

function waitForAuthUser(): Promise<User | null> {
  if (typeof auth.authStateReady === 'function') {
    return auth.authStateReady().then(() => auth.currentUser);
  }
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(
      auth,
      (user) => {
        unsub();
        resolve(user);
      },
      () => {
        unsub();
        resolve(null);
      }
    );
  });
}

export async function cloudSignIn(mode: 'login' | 'register', username: string, password: string) {
  const email = `${username.toLowerCase()}@vrachtline.example`;
  const fn = mode === 'login' ? signInWithEmailAndPassword : createUserWithEmailAndPassword;
  const { user } = await fn(auth, email, password);
  const ref = doc(db, 'saves', user.uid);
  const snap = await getDoc(ref);
  await setDoc(ref, { session: SESSION }, { merge: true });
  activeUid = user.uid;
  activeUsername = username;
  return { uid: user.uid, saved: (snap.data()?.data as string) ?? null };
}

export async function cloudRestoreSession(): Promise<{
  uid: string;
  email: string | null;
  saved: string | null;
  sessionMatches: boolean;
} | null> {
  const user = await waitForAuthUser();
  if (!user) return null;

  const ref = doc(db, 'saves', user.uid);
  try {
    const snap = await getDoc(ref);
    const remoteSession = snap.data()?.session as string | undefined;
    const sessionMatches = remoteSession === SESSION;
    if (!sessionMatches) {
      await setDoc(ref, { session: SESSION }, { merge: true }).catch(() => {});
    }
    activeUid = user.uid;
    if (user.email) {
      activeUsername = user.email.split('@')[0] || activeUsername;
    }
    return {
      uid: user.uid,
      email: user.email,
      saved: (snap.data()?.data as string) ?? null,
      sessionMatches,
    };
  } catch (err) {
    console.warn('Cloud session restore offline fallback:', err);
    activeUid = user.uid;
    if (user.email) {
      activeUsername = user.email.split('@')[0] || activeUsername;
    }
    return {
      uid: user.uid,
      email: user.email,
      saved: null,
      sessionMatches: true,
    };
  }
}

export const isSyncing = (uid: string) => uid === activeUid;
export const getActiveCloudUid = () => activeUid;

async function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!activeUid || !latest) return;
  last = Date.now();
  const ref = doc(db, 'saves', activeUid);
  await runTransaction(db, async (t) => {
    const snap = await t.get(ref);
    // Ander apparaat heeft ingelogd: niet overschrijven
    if (snap.data()?.session !== SESSION) {
      activeUid = null;
      return;
    }
    t.update(ref, { data: latest });
  }).catch(console.error);
}

export function queueUpload(uid: string, data: string) {
  if (uid !== activeUid) return;
  latest = data;
  if (!timer) timer = setTimeout(flush, Math.max(0, SYNC_MS - (Date.now() - last)));
}

function memberSignature(data: CloudMemberDoc): string {
  const { updatedAtMs: _ignore, ...rest } = data;
  return JSON.stringify(rest);
}

async function flushPartyMember(code: string) {
  const slot = partySyncSlots.get(code);
  if (!slot) return;
  if (slot.timer) clearTimeout(slot.timer);
  slot.timer = null;
  if (!activeUid || !slot.pending) return;

  const data = slot.pending;
  const sig = memberSignature(data);
  if (sig === slot.lastSig) {
    slot.pending = null;
    return;
  }
  slot.lastPushMs = Date.now();
  slot.lastSig = sig;
  slot.pending = null;
  const payload: CloudMemberDoc = {
    ...data,
    userId: activeUid,
    updatedAtMs: Date.now(),
  };
  await setDoc(doc(db, 'parties', code, 'members', activeUid), payload).catch((err) => {
    const cur = partySyncSlots.get(code);
    if (cur) cur.lastSig = '';
    console.error(`Party member sync failed (${code}):`, err);
  });
}

async function flushAllPartyMembers() {
  const codes = Array.from(partySyncSlots.keys());
  await Promise.all(codes.map((c) => flushPartyMember(c)));
}

export function setActiveCloudPartyContext(code: string | null, username?: string) {
  activePartyCode = code;
  if (username) activeUsername = username;
}

export function queuePartyMemberSync(
  code: string,
  member: PartyMemberSummary,
  joinedAtMs?: number
) {
  if (!activeUid || !code) return;
  const cleanCode = code.trim().toUpperCase();
  if (!cleanCode || cleanCode === '__CREATING__') return;
  const slot = getSyncSlot(cleanCode);
  const docData: CloudMemberDoc = {
    ...member,
    userId: activeUid,
    joinedAtMs: joinedAtMs ?? Date.now(),
    updatedAtMs: Date.now(),
  };
  if (memberSignature(docData) === slot.lastSig) return;
  slot.pending = docData;
  if (!slot.timer) {
    const delay = Math.max(0, PARTY_SYNC_MS - (Date.now() - slot.lastPushMs));
    slot.timer = setTimeout(() => {
      flushPartyMember(cleanCode);
    }, delay);
  }
}

function pickMemberColor(uid: string, slotIndex: number): string {
  if (slotIndex >= 0 && slotIndex < PLAYER_COLORS.length) {
    return PLAYER_COLORS[slotIndex];
  }
  let h = 0;
  for (let i = 0; i < uid.length; i++) {
    h = (h * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return PLAYER_COLORS[h % PLAYER_COLORS.length];
}

function generatePartyCode(): string {
  const num = Math.floor(100 + Math.random() * 900);
  return `ZEE${num}`;
}

export async function listCloudParties(): Promise<PartySummary[]> {
  const q = query(collection(db, 'parties'), orderBy('createdAtMs', 'desc'), limit(25));
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      code: String(data.code || d.id),
      name: String(data.name || d.id),
      hostUserId: String(data.hostUserId || ''),
      hostUsername: String(data.hostUsername || 'Onbekend'),
      mode: data.mode === 'keep_fleet' ? 'keep_fleet' : 'fresh_start',
      timeScale: 1,
      memberCount: typeof data.memberCount === 'number' ? data.memberCount : 0,
      createdAtMs: typeof data.createdAtMs === 'number' ? data.createdAtMs : 0,
    };
  });
}

export async function createCloudParty(params: {
  name: string;
  mode: PartyMode;
  username: string;
  buildMember: (color: string, joinedAtMs: number) => PartyMemberSummary;
}): Promise<PartyFullState> {
  const uid = activeUid;
  if (!uid) throw new Error('Niet ingelogd.');

  let code = '';
  for (let i = 0; i < 10; i++) {
    const candidate = i < 6 ? generatePartyCode() : Math.random().toString(36).slice(2, 8).toUpperCase();
    const existing = await getDoc(doc(db, 'parties', candidate));
    if (!existing.exists()) {
      code = candidate;
      break;
    }
  }
  if (!code) {
    code = `P${Date.now().toString(36).slice(-5).toUpperCase()}`;
  }

  const now = Date.now();
  const cleanName =
    params.name.trim().length >= 2
      ? params.name.trim().slice(0, 32)
      : `Vloot van ${params.username}`;
  const partyDoc: PartySummary = {
    code,
    name: cleanName,
    hostUserId: uid,
    hostUsername: params.username.slice(0, 30),
    mode: params.mode === 'keep_fleet' ? 'keep_fleet' : 'fresh_start',
    timeScale: 1,
    memberCount: 1,
    createdAtMs: now,
  };

  await setDoc(doc(db, 'parties', code), partyDoc);

  const color = pickMemberColor(uid, 0);
  const memberPayload: CloudMemberDoc = {
    ...params.buildMember(color, now),
    userId: uid,
    color,
    joinedAtMs: now,
    updatedAtMs: now,
  };
  await setDoc(doc(db, 'parties', code, 'members', uid), memberPayload);

  activePartyCode = code;
  activeUsername = params.username;
  const slot = getSyncSlot(code);
  slot.lastPushMs = now;
  slot.lastSig = memberSignature(memberPayload);

  const welcomeMsg = {
    senderUid: uid,
    username: 'Havenmeester',
    message: `${params.username} heeft party "${cleanName}" geopend (${
      partyDoc.mode === 'fresh_start' ? 'iedereen begint bij nul' : 'eigen vloot behouden'
    }).`,
    timestampMs: now,
    isSystem: true,
  };
  const chatRef = await addDoc(collection(db, 'parties', code, 'chat'), welcomeMsg).catch(() => null);

  return {
    ...partyDoc,
    members: [memberPayload],
    chatLogs: chatRef
      ? [{ id: chatRef.id, username: welcomeMsg.username, message: welcomeMsg.message, timestampMs: now }]
      : [],
  };
}

export async function joinCloudParty(params: {
  code: string;
  username: string;
  prepareMember: (mode: PartyMode, color: string, joinedAtMs: number) => PartyMemberSummary;
}): Promise<PartyFullState> {
  const uid = activeUid;
  if (!uid) throw new Error('Niet ingelogd.');

  const code = params.code.trim().toUpperCase();
  if (!/^[A-Z0-9]{3,12}$/.test(code)) {
    throw new Error('Ongeldige party-code.');
  }

  const partyRef = doc(db, 'parties', code);
  const snap = await getDoc(partyRef);
  if (!snap.exists()) {
    throw new Error('Party-code niet gevonden.');
  }

  const data = snap.data();
  const mode: PartyMode = data.mode === 'keep_fleet' ? 'keep_fleet' : 'fresh_start';
  const currentCount = typeof data.memberCount === 'number' ? data.memberCount : 0;

  const existingMemberRef = doc(db, 'parties', code, 'members', uid);
  const existingMemberSnap = await getDoc(existingMemberRef);
  const alreadyMember = existingMemberSnap.exists();

  const now = Date.now();
  const existingData = existingMemberSnap.data() as CloudMemberDoc | undefined;
  const color = existingData?.color || pickMemberColor(uid, currentCount);
  const joinedAtMs = existingData?.joinedAtMs ?? now;

  const memberPayload: CloudMemberDoc = {
    ...params.prepareMember(mode, color, joinedAtMs),
    userId: uid,
    color,
    joinedAtMs,
    updatedAtMs: now,
  };

  await setDoc(existingMemberRef, memberPayload);

  if (!alreadyMember) {
    await updateDoc(partyRef, { memberCount: increment(1) }).catch(() => {});
    await addDoc(collection(db, 'parties', code, 'chat'), {
      senderUid: uid,
      username: 'Havenmeester',
      message: `${params.username} heeft zich bij de party aangesloten!`,
      timestampMs: now,
      isSystem: true,
    }).catch(() => {});
  }

  activePartyCode = code;
  activeUsername = params.username;
  const slot = getSyncSlot(code);
  slot.lastPushMs = now;
  slot.lastSig = memberSignature(memberPayload);

  return {
    code,
    name: String(data.name || code),
    hostUserId: String(data.hostUserId || ''),
    hostUsername: String(data.hostUsername || 'Onbekend'),
    mode,
    timeScale: 1,
    memberCount: alreadyMember ? Math.max(1, currentCount) : currentCount + 1,
    createdAtMs: typeof data.createdAtMs === 'number' ? data.createdAtMs : now,
    members: [memberPayload],
    chatLogs: [],
  };
}

export async function updateCloudPartySettings(
  code: string,
  mode: PartyMode,
  username: string
): Promise<void> {
  const uid = activeUid;
  if (!uid) throw new Error('Niet ingelogd.');
  const safeMode: PartyMode = mode === 'keep_fleet' ? 'keep_fleet' : 'fresh_start';
  await updateDoc(doc(db, 'parties', code), {
    mode: safeMode,
    timeScale: 1,
  });
  await addDoc(collection(db, 'parties', code, 'chat'), {
    senderUid: uid,
    username: 'Havenmeester',
    message: `${username} (host) wijzigde de startregel naar: ${
      safeMode === 'fresh_start' ? 'Iedereen begint bij nul' : 'Eigen schip & lading behouden'
    }.`,
    timestampMs: Date.now(),
    isSystem: true,
  }).catch(() => {});
}

export async function sendCloudPartyChat(
  code: string,
  username: string,
  message: string
): Promise<void> {
  const uid = activeUid;
  if (!uid) throw new Error('Niet ingelogd.');
  const cleanMsg = message.trim().slice(0, 240);
  if (!cleanMsg) return;
  await addDoc(collection(db, 'parties', code, 'chat'), {
    senderUid: uid,
    username: username.slice(0, 30),
    message: cleanMsg,
    timestampMs: Date.now(),
  });
}

export async function leaveCloudParty(
  code: string,
  username: string
): Promise<void> {
  const uid = activeUid;
  if (!uid || !code) return;

  clearSyncSlot(code);
  if (activePartyCode === code) activePartyCode = null;

  const partyRef = doc(db, 'parties', code);
  const memberRef = doc(db, 'parties', code, 'members', uid);
  const partySnap = await getDoc(partyRef);

  if (!partySnap.exists()) {
    await deleteDoc(memberRef).catch(() => {});
    return;
  }

  const partyData = partySnap.data();
  const isHost = partyData.hostUserId === uid;
  const membersSnap = await getDocs(collection(db, 'parties', code, 'members'));
  const others = membersSnap.docs
    .filter((d) => d.id !== uid)
    .map((d) => d.data() as CloudMemberDoc)
    .sort((a, b) => (a.joinedAtMs || 0) - (b.joinedAtMs || 0));

  if (others.length === 0) {
    // Delete own member doc first, then remove empty party (only allowed if host & count <= 1)
    if (isHost && (typeof partyData.memberCount !== 'number' || partyData.memberCount <= 1)) {
      await deleteDoc(memberRef).catch(() => {});
      await deleteDoc(partyRef).catch(() => {});
    } else {
      await updateDoc(partyRef, { memberCount: 0 }).catch(() => {});
      await deleteDoc(memberRef).catch(() => {});
      if (isHost) {
        await deleteDoc(partyRef).catch(() => {});
      }
    }
    return;
  }

  // Send leave message while still a member so security rules allow it
  await addDoc(collection(db, 'parties', code, 'chat'), {
    senderUid: uid,
    username: 'Havenmeester',
    message: `${username} heeft de party verlaten.`,
    timestampMs: Date.now(),
    isSystem: true,
  }).catch(() => {});

  const nextCount = others.length;
  if (isHost) {
    const newHost = others[0];
    await updateDoc(partyRef, {
      hostUserId: newHost.userId,
      hostUsername: newHost.username,
      memberCount: nextCount,
    }).catch(() => {});
  } else {
    await updateDoc(partyRef, {
      memberCount: increment(-1),
    }).catch(() => {});
  }

  await deleteDoc(memberRef).catch(() => {});
}

export function subscribeToCloudParty(
  code: string,
  onUpdate: (party: PartyFullState | null) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!code || !activeUid) return () => {};

  let partyMeta: PartySummary | null = null;
  let partyMetaLoaded = false;
  let members: PartyMemberSummary[] = [];
  let chatLogs: PartyFullState['chatLogs'] = [];
  let disposed = false;

  const emit = () => {
    if (disposed || !partyMetaLoaded) return;
    if (!partyMeta) {
      onUpdate(null);
      return;
    }
    const sortedMembers = [...members].sort((a, b) => (b.netWorth || 0) - (a.netWorth || 0));
    onUpdate({
      ...partyMeta,
      memberCount: sortedMembers.length || partyMeta.memberCount,
      members: sortedMembers,
      chatLogs,
    });
  };

  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'parties', code),
      (snap) => {
        partyMetaLoaded = true;
        if (!snap.exists()) {
          partyMeta = null;
          emit();
          return;
        }
        const data = snap.data();
        partyMeta = {
          code: String(data.code || snap.id),
          name: String(data.name || snap.id),
          hostUserId: String(data.hostUserId || ''),
          hostUsername: String(data.hostUsername || 'Onbekend'),
          mode: data.mode === 'keep_fleet' ? 'keep_fleet' : 'fresh_start',
          timeScale: 1,
          memberCount: typeof data.memberCount === 'number' ? data.memberCount : 0,
          createdAtMs: typeof data.createdAtMs === 'number' ? data.createdAtMs : 0,
        };
        emit();
      },
      (err) => {
        if (onError) onError(err);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      collection(db, 'parties', code, 'members'),
      (snap) => {
        members = snap.docs.map((d) => {
          const m = d.data() as Partial<CloudMemberDoc>;
          return {
            userId: String(m.userId || d.id),
            username: String(m.username || 'Speler'),
            companyName: String(m.companyName || 'Rederij'),
            color: String(m.color || PLAYER_COLORS[0]),
            balance: typeof m.balance === 'number' ? m.balance : 0,
            netWorth: typeof m.netWorth === 'number' ? m.netWorth : 0,
            shipCount: typeof m.shipCount === 'number' ? m.shipCount : 0,
            totalContainersDelivered:
              typeof m.totalContainersDelivered === 'number' ? m.totalContainersDelivered : 0,
            ships: Array.isArray(m.ships) ? m.ships : [],
            ports: Array.isArray(m.ports) ? m.ports : [],
            rigs: Array.isArray(m.rigs) ? m.rigs : [],
            fuelStations: Array.isArray(m.fuelStations) ? m.fuelStations : [],
          };
        });
        emit();
      },
      (err) => {
        if (onError) onError(err);
      }
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'parties', code, 'chat'),
        orderBy('timestampMs', 'asc'),
        limitToLast(50)
      ),
      (snap) => {
        chatLogs = snap.docs.map((d) => {
          const c = d.data();
          return {
            id: d.id,
            username: String(c.username || 'Speler'),
            message: String(c.message || ''),
            timestampMs: typeof c.timestampMs === 'number' ? c.timestampMs : 0,
          };
        });
        emit();
      },
      (err) => {
        if (onError) onError(err);
      }
    )
  );

  return () => {
    disposed = true;
    for (const u of unsubs) u();
  };
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    flush();
    flushAllPartyMembers();
  }
});

window.addEventListener('pagehide', () => {
  flush();
  flushAllPartyMembers();
});

export async function cloudLogout() {
  await flushAllPartyMembers();
  await flush();
  clearAllSyncSlots();
  activePartyCode = null;
  activeUid = null;
  latest = '';
  await signOut(auth);
}

export async function cloudDelete() {
  const user = auth.currentUser;
  if (!user) return;
  if (timer) clearTimeout(timer);
  timer = null;
  latest = '';
  if (activePartyCode) {
    await leaveCloudParty(activePartyCode, activeUsername || 'Speler').catch(() => {});
  }
  activeUid = null;
  activePartyCode = null;
  await deleteDoc(doc(db, 'saves', user.uid));
  await deleteUser(user);
}

export interface UltraAnnouncement {
  id: string;
  userId: string;
  username: string;
  companyName: string;
  rankLevel: number;
  completedAtMs: number;
}

export async function publishUltraAnnouncement(params: {
  username: string;
  companyName: string;
  rankLevel: number;
}): Promise<UltraAnnouncement> {
  const uid = activeUid;
  if (!uid) throw new Error('Niet ingelogd.');
  const safeUsername = (params.username || 'Kapitein').trim().slice(0, 30) || 'Kapitein';
  const safeCompany =
    (params.companyName || `${safeUsername} Rederij`).trim().slice(0, 50) || 'Rederij';
  const safeRank = Math.max(1000, Math.floor(params.rankLevel || 1000));
  const payload = {
    userId: uid,
    username: safeUsername,
    companyName: safeCompany,
    rankLevel: safeRank,
    completedAtMs: Date.now(),
  };
  await setDoc(doc(db, 'ultraAnnouncements', uid), payload);
  return { id: uid, ...payload };
}

export function subscribeToUltraAnnouncements(
  onUpdate: (items: UltraAnnouncement[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const q = query(
    collection(db, 'ultraAnnouncements'),
    orderBy('completedAtMs', 'desc'),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items: UltraAnnouncement[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data();
        if (
          typeof d.userId === 'string' &&
          typeof d.username === 'string' &&
          typeof d.companyName === 'string' &&
          typeof d.completedAtMs === 'number'
        ) {
          items.push({
            id: docSnap.id,
            userId: d.userId,
            username: d.username,
            companyName: d.companyName,
            rankLevel: typeof d.rankLevel === 'number' ? Math.floor(d.rankLevel) : 1000,
            completedAtMs: d.completedAtMs,
          });
        }
      });
      onUpdate(items);
    },
    (err) => {
      onError?.(err);
    }
  );
}