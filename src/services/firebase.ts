import { initializeApp, getApps, getApp, setLogLevel } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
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

// Initialize Firestore with memory cache + eager garbage collection to avoid localStorage QuotaExceededError
function initFirestoreInstance(): Firestore {
  const dbId = firebaseConfig.firestoreDatabaseId;
  try {
    if (typeof window !== 'undefined') {
      // Clean up only internal Firebase SDK localStorage cache keys (never touch app 'erapor_*' keys)
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && !key.startsWith('erapor_') && (key.startsWith('firestore_') || key.startsWith('firebase:'))) {
            localStorage.removeItem(key);
          }
        }
      } catch {
        // Ignore localStorage cleanup errors
      }

      // Clean up any IndexedDB firestore databases
      try {
        if (typeof indexedDB !== 'undefined' && indexedDB.databases) {
          indexedDB.databases().then((dbs) => {
            dbs.forEach((dbInfo) => {
              if (dbInfo.name && (dbInfo.name.includes('firestore') || dbInfo.name.includes('firebase'))) {
                indexedDB.deleteDatabase(dbInfo.name);
              }
            });
          }).catch(() => {});
        }
      } catch {
        // Ignore
      }

      const cacheSettings = {
        localCache: memoryLocalCache()
      };

      return dbId
        ? initializeFirestore(firebaseApp, cacheSettings, dbId)
        : initializeFirestore(firebaseApp, cacheSettings);
    }
  } catch {
    // Fallback when already initialized (e.g. HMR)
  }
  return dbId ? getFirestore(firebaseApp, dbId) : getFirestore(firebaseApp);
}

export const db: Firestore = initFirestoreInstance();

export const auth: Auth = getAuth(firebaseApp);
export const storage: FirebaseStorage = getStorage(firebaseApp);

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
