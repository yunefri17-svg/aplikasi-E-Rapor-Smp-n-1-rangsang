import { initializeApp, getApps, getApp, setLogLevel } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentSingleTabManager,
  memoryLocalCache,
  Firestore
} from 'firebase/firestore';
import { getAuth, Auth } from 'firebase/auth';
import { getStorage, FirebaseStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

// Silence verbose internal Firebase SDK console logs (e.g. backoff delays, quota errors)
try {
  setLogLevel('silent');
} catch {
  // Ignore if unsupported
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType | string;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    role?: string;
    providerInfo?: { providerId: string; email?: string | null }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operation: OperationType | string,
  path: string | null,
  currentUser?: { id?: string; email?: string; role?: string }
): never {
  const fbUser = auth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType: operation,
    path,
    authInfo: {
      userId: fbUser?.uid || currentUser?.id,
      email: fbUser?.email || currentUser?.email || null,
      emailVerified: fbUser?.emailVerified || false,
      isAnonymous: fbUser?.isAnonymous ?? true,
      role: currentUser?.role,
      providerInfo: (fbUser?.providerData || []).map((p) => ({
        providerId: p.providerId,
        email: p.email
      }))
    }
  };
  console.error('[Firestore Error]', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Initialize Firebase App singleton
export const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Initialize Firestore with single-tab IndexedDB persistent cache (never writes firestore_targets_* to localStorage)
function initFirestoreInstance(): Firestore {
  const dbId = firebaseConfig.firestoreDatabaseId;
  try {
    if (typeof window !== 'undefined') {
      // Clean up legacy multi-tab firestore_* localStorage keys that caused QuotaExceededError (never touch app 'erapor_*' keys)
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (
            key &&
            !key.startsWith('erapor_') &&
            (key.startsWith('firestore_targets_') ||
              key.startsWith('firestore_clients_') ||
              key.startsWith('firestore_mutations_') ||
              key.startsWith('firestore_online_state_') ||
              key.startsWith('firestore_sequence_number_'))
          ) {
            localStorage.removeItem(key);
          }
        }
      } catch {
        // Ignore localStorage cleanup errors
      }

      const cacheSettings =
        typeof indexedDB !== 'undefined'
          ? {
              localCache: persistentLocalCache({
                tabManager: persistentSingleTabManager({ forceOwnership: true })
              })
            }
          : {
              localCache: memoryLocalCache()
            };

      return dbId
        ? initializeFirestore(firebaseApp, cacheSettings, dbId)
        : initializeFirestore(firebaseApp, cacheSettings);
    }
  } catch {
    // Fallback when already initialized (e.g. HMR) or IndexedDB unavailable
  }
  return dbId ? getFirestore(firebaseApp, dbId) : getFirestore(firebaseApp);
}

export const db: Firestore = initFirestoreInstance();

export const auth: Auth = getAuth(firebaseApp);
export const storage: FirebaseStorage = getStorage(firebaseApp);

/**
 * Isolated secondary Firebase Auth instance so Admin can provision/update teacher
 * Email/Password accounts without signing out of the primary Admin session.
 */
export function getProvisioningAuth(): Auth {
  const secondaryName = 'erapor_admin_provisioner';
  const existing = getApps().find((app) => app.name === secondaryName);
  const secondaryApp = existing || initializeApp(firebaseConfig, secondaryName);
  return getAuth(secondaryApp);
}

/**
 * Upload school asset (logo, photo, report card) to Firebase Storage
 */
export async function uploadSchoolAsset(
  folder: 'school_logos' | 'student_photos' | 'teacher_photos' | 'report_cards' | 'school_documents',
  fileName: string,
  file: Blob | File | Uint8Array,
  contentType?: string
): Promise<string> {
  try {
    const cleanFileName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storageRef = ref(storage, `${folder}/${cleanFileName}`);
    const metadata = contentType ? { contentType } : undefined;
    
    await uploadBytes(storageRef, file, metadata);
    const downloadUrl = await getDownloadURL(storageRef);
    return downloadUrl;
  } catch (error) {
    console.error(`Failed to upload asset to ${folder}/${fileName}:`, error);
    throw error;
  }
}
