import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  signInAnonymously,
  GoogleAuthProvider,
  signInWithPopup,
  updatePassword
} from 'firebase/auth';
import { auth, db, getProvisioningAuth } from './firebase';
import {
  AuthSessionContext,
  AuthVerificationStatus,
  User,
  UserPublicProfile
} from '../types/erapor';
import { collection, doc, getDoc, getDocs, limit, query, setDoc, where } from 'firebase/firestore';
import { logActivity } from './storage';
import { verifyUserPassword } from '../utils/passwordSecurity';

const LOCAL_SESSION_KEY = 'erapor_authenticated_user_id';
const AUTH_CONTEXT_STORAGE_KEY = 'erapor_auth_session_context_v1';
const DEFAULT_DOMAIN = 'smpn1rangsang.sch.id';

/**
 * Normalizes username or input to standard Firebase Auth email format
 */
export function formatLoginEmail(identifier: string): string {
  const trimmed = identifier.trim().toLowerCase();
  if (trimmed.includes('@')) {
    return trimmed;
  }
  const cleanUsername = trimmed.replace(/[^a-z0-9_.-]/g, '');
  return `${cleanUsername || 'user'}@${DEFAULT_DOMAIN}`;
}

/**
 * Strips sensitive fields (password) before creating/syncing public user profile documents.
 */
export function sanitizeUserForPublicProfile(
  user: User,
  authContext?: AuthSessionContext | null
): UserPublicProfile {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    ...(user.nip ? { nip: user.nip } : {}),
    ...(user.teacherId ? { teacherId: user.teacherId } : {}),
    ...(user.classId ? { classId: user.classId } : {}),
    status: user.status || 'active',
    ...(authContext?.firebaseUid || user.firebaseUid
      ? { firebaseUid: authContext?.firebaseUid || user.firebaseUid }
      : {}),
    ...(authContext?.verificationStatus || user.authVerificationStatus
      ? { verificationStatus: authContext?.verificationStatus || user.authVerificationStatus }
      : {}),
    updatedAt: new Date().toISOString()
  };
}

export function saveAuthSessionContext(ctx: AuthSessionContext | null): void {
  try {
    if (!ctx) {
      sessionStorage.removeItem(AUTH_CONTEXT_STORAGE_KEY);
      localStorage.removeItem(AUTH_CONTEXT_STORAGE_KEY);
      return;
    }
    const serialized = JSON.stringify(ctx);
    sessionStorage.setItem(AUTH_CONTEXT_STORAGE_KEY, serialized);
    localStorage.setItem(AUTH_CONTEXT_STORAGE_KEY, serialized);
  } catch {
    // Ignore storage errors
  }
}

export function getSavedAuthSessionContext(): AuthSessionContext | null {
  try {
    const raw =
      sessionStorage.getItem(AUTH_CONTEXT_STORAGE_KEY) ||
      localStorage.getItem(AUTH_CONTEXT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSessionContext;
  } catch {
    return null;
  }
}

export interface LoginResult {
  success: boolean;
  user?: User;
  authContext?: AuthSessionContext;
  error?: string;
}

/**
 * Perform login using existing database credentials + Firebase Authentication linkage.
 * Preserves all existing usernames & passwords (zero forced resets).
 * Explicitly tracks whether session is verified via Firebase Email/Password or unverified anonymous fallback.
 */
export async function loginUser(
  identifier: string,
  pass: string,
  allUsers: User[]
): Promise<LoginResult> {
  const cleanId = identifier.trim().toLowerCase();
  if (!cleanId || !pass) {
    return {
      success: false,
      error: 'Harap masukkan Username/NIP/Email dan Kata Sandi.'
    };
  }

  // 1. Locate matching user from loaded database records
  let matchedUser = allUsers.find((u) => {
    const uName = (u.username || '').toLowerCase().trim();
    const uNip = (u.nip || '').replace(/\s+/g, '').toLowerCase().trim();
    const inputClean = cleanId.replace(/\s+/g, '');
    const uEmail = formatLoginEmail(u.username);

    return (
      uName === cleanId ||
      uNip === inputClean ||
      uEmail === cleanId ||
      u.id === cleanId ||
      (cleanId === 'yunefri17@gmail.com' && u.role === 'admin')
    );
  });

  let preVerifiedFirebasePassword = false;

  // Fallback for brand-new browsers before /users can be listed: verify directly via Firebase Auth first
  if (!matchedUser && pass.length >= 6) {
    const candidateEmail = cleanId.includes('@') ? cleanId : formatLoginEmail(cleanId);
    try {
      const cred = await signInWithEmailAndPassword(auth, candidateEmail, pass);
      preVerifiedFirebasePassword = true;
      const uid = cred.user.uid;
      try {
        const userSnap = await getDocs(
          query(collection(db, 'users'), where('firebaseUid', '==', uid), limit(1))
        );
        if (!userSnap.empty) {
          matchedUser = userSnap.docs[0].data() as User;
        }
      } catch {}
      if (!matchedUser) {
        try {
          const bindSnap = await getDoc(doc(db, 'auth_uid_bindings', uid));
          if (bindSnap.exists()) {
            const b = bindSnap.data() as any;
            matchedUser = {
              id: b.userId || `usr-${uid}`,
              username: cleanId,
              name: b.name || cleanId,
              role: b.role || 'guru',
              teacherId: b.teacherId || undefined,
              classId: b.classId || undefined,
              status: b.status === 'inactive' ? 'inactive' : 'active',
              firebaseUid: uid,
              authVerificationStatus: 'verified_password'
            };
          }
        } catch {}
      }
    } catch {}
  }

  if (!matchedUser) {
    return {
      success: false,
      error: 'Pengguna tidak ditemukan. Periksa kembali Username, NIP, atau Email Anda.'
    };
  }

  // 2. Check if user account is deactivated by Administrator
  if (matchedUser.status === 'inactive') {
    return {
      success: false,
      error: 'Akses Anda ditolak oleh Admin. Silakan hubungi Admin untuk mengaktifkan kembali akun Anda.'
    };
  }

  // 3. Verify password strictly (no backdoor default password once a custom password is saved)
  const isPasswordValid = preVerifiedFirebasePassword || verifyUserPassword(matchedUser, pass);

  if (!isPasswordValid) {
    return {
      success: false,
      error: 'Kata sandi salah. Pastikan huruf besar dan kecil sesuai.'
    };
  }

  // 4. Authenticate with Firebase Authentication & bind verified UID when possible
  const targetEmail = cleanId.includes('@') ? cleanId : formatLoginEmail(matchedUser.username);
  const passwordLengthEligible = pass.length >= 6;
  let verificationStatus: AuthVerificationStatus = 'unverified_anonymous_fallback';
  let providerId = 'anonymous';
  let notice: string | undefined;

  if (passwordLengthEligible) {
    try {
      await signInWithEmailAndPassword(auth, targetEmail, pass);
      verificationStatus = 'verified_password';
      providerId = 'password';
    } catch (authErr: any) {
      const errCode = authErr?.code || '';
      if (
        errCode === 'auth/user-not-found' ||
        errCode === 'auth/invalid-credential'
      ) {
        try {
          await createUserWithEmailAndPassword(auth, targetEmail, pass);
          verificationStatus = 'verified_password';
          providerId = 'password';
        } catch (createErr: any) {
          const createCode = createErr?.code || '';
          if (createCode === 'auth/operation-not-allowed') {
            notice =
              'Metode login Email/Password belum diaktifkan di Firebase Console → Authentication → Sign-in method. Untuk Admin, silakan gunakan tombol "Masuk dengan Google" agar langsung terverifikasi Cloud tanpa verifikasi ulang.';
          } else if (createCode === 'auth/email-already-in-use') {
            notice =
              'Akun Firebase Auth dengan email sekolah tersebut memiliki kata sandi berbeda. Sesi berjalan dengan fallback anonim terbatas hingga kata sandi disinkronkan.';
          } else if (createCode === 'auth/unauthorized-domain') {
            const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
            notice =
              `Domain '${host}' belum didaftarkan di Firebase Console → Authentication → Settings → Authorized domains. Sesi menggunakan fallback anonim terbatas.`;
          } else {
            notice = `Autentikasi Email/Password belum aktif penuh (${createCode || createErr?.message || 'fallback'}). Sesi menggunakan fallback anonim terbatas.`;
          }
          try {
            await signInAnonymously(auth);
          } catch {}
        }
      } else if (errCode === 'auth/operation-not-allowed') {
        notice =
          'Metode login Email/Password belum diaktifkan di Firebase Console → Authentication → Sign-in method. Untuk Admin, silakan gunakan tombol "Masuk dengan Google" agar langsung terverifikasi Cloud tanpa verifikasi ulang.';
        try {
          await signInAnonymously(auth);
        } catch {}
      } else if (errCode === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
        notice =
          `Domain '${host}' belum didaftarkan di Firebase Console → Authentication → Settings → Authorized domains.`;
        try {
          await signInAnonymously(auth);
        } catch {}
      } else {
        notice = `Autentikasi Firebase Email/Password menggunakan fallback anonim (${errCode || 'koneksi'}).`;
        try {
          await signInAnonymously(auth);
        } catch {}
      }
    }
  } else {
    notice =
      'Kata sandi akun saat ini kurang dari 6 karakter (batas minimal Firebase Auth Email/Password). Disarankan memperbarui kata sandi minimal 6 karakter agar terverifikasi penuh.';
    try {
      await signInAnonymously(auth);
    } catch {}
  }

  const fbUser = auth.currentUser;
  if (fbUser && !fbUser.isAnonymous && verificationStatus === 'unverified_anonymous_fallback') {
    verificationStatus = 'verified_password';
    providerId = fbUser.providerData?.[0]?.providerId || 'password';
  }

  const authContext: AuthSessionContext = {
    firebaseUid: fbUser?.uid,
    verificationStatus,
    providerId,
    boundUserId: matchedUser.id,
    boundRole: matchedUser.role,
    passwordLengthEligible,
    notice,
    verifiedAt: new Date().toISOString()
  };

  const enrichedUser: User = {
    ...matchedUser,
    ...(fbUser?.uid ? { firebaseUid: fbUser.uid } : {}),
    authVerificationStatus: verificationStatus
  };

  // 5. Save session locally (NEVER write trusted escalation claims to Firestore auth_sessions!)
  try {
    localStorage.setItem(LOCAL_SESSION_KEY, matchedUser.id);
  } catch {}
  saveAuthSessionContext(authContext);

  // Sync non-sensitive public profile metadata (zero passwords) if Firebase Auth UID is present
  if (fbUser?.uid && verificationStatus !== 'unverified_anonymous_fallback') {
    const publicProfile = sanitizeUserForPublicProfile(enrichedUser, authContext);
    setDoc(doc(db, 'user_profiles', matchedUser.id), JSON.parse(JSON.stringify(publicProfile)), {
      merge: true
    }).catch(() => {});
  }

  // 6. Log activity
  logActivity(
    enrichedUser,
    'LOGIN_BERHASIL',
    `Pengguna ${matchedUser.name} (@${matchedUser.username}) masuk [${
      verificationStatus === 'verified_password' ? 'Firebase Auth Verified' : 'Fallback Anonim Terbatas'
    }].`
  );

  return {
    success: true,
    user: enrichedUser,
    authContext
  };
}

const BOOTSTRAP_ADMIN_EMAIL = 'yunefri17@gmail.com';

/**
 * Authenticates via verified Google Sign-In (for Admin or Google-registered staff email).
 */
export async function loginWithGoogleAccount(allUsers: User[]): Promise<LoginResult> {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await signInWithPopup(auth, provider);
    const fbUser = cred.user;
    const email = (fbUser.email || '').trim().toLowerCase();

    if (!email || !fbUser.emailVerified) {
      await signOut(auth).catch(() => {});
      return {
        success: false,
        error: 'Akun Google harus memiliki alamat email yang terverifikasi.'
      };
    }

    let matchedUser = allUsers.find((u) => {
      const uName = (u.username || '').trim().toLowerCase();
      return (
        uName === email ||
        (email === BOOTSTRAP_ADMIN_EMAIL && u.role === 'admin' && u.id === 'usr-admin') ||
        (email === BOOTSTRAP_ADMIN_EMAIL && u.role === 'admin')
      );
    });

    if (!matchedUser) {
      try {
        const bindSnap = await getDoc(doc(db, 'auth_uid_bindings', fbUser.uid));
        if (bindSnap.exists()) {
          const b = bindSnap.data() as any;
          matchedUser = {
            id: b.userId || `usr-${fbUser.uid}`,
            username: email,
            name: b.name || fbUser.displayName || email,
            role: b.role || 'guru',
            teacherId: b.teacherId || undefined,
            classId: b.classId || undefined,
            status: b.status === 'inactive' ? 'inactive' : 'active',
            firebaseUid: fbUser.uid,
            authVerificationStatus: 'verified_google'
          };
        }
      } catch {}
    }

    if (!matchedUser && email === BOOTSTRAP_ADMIN_EMAIL) {
      matchedUser = {
        id: 'usr-admin',
        username: email,
        name: fbUser.displayName || 'Administrator E-Rapor',
        role: 'admin',
        status: 'active',
        firebaseUid: fbUser.uid,
        authVerificationStatus: 'verified_google'
      };
    }

    if (!matchedUser) {
      await signOut(auth).catch(() => {});
      return {
        success: false,
        error: `Email Google "${email}" belum terdaftar di daftar akun e-Rapor. Silakan masuk menggunakan Username & Kata Sandi atau minta Admin mendaftarkan email Anda.`
      };
    }

    if (matchedUser.status === 'inactive') {
      await signOut(auth).catch(() => {});
      return {
        success: false,
        error: 'Akun Anda dinonaktifkan oleh Administrator.'
      };
    }

    const authContext: AuthSessionContext = {
      firebaseUid: fbUser.uid,
      verificationStatus: 'verified_google',
      providerId: 'google.com',
      boundUserId: matchedUser.id,
      boundRole: matchedUser.role,
      passwordLengthEligible: true,
      verifiedAt: new Date().toISOString()
    };

    const enrichedUser: User = {
      ...matchedUser,
      firebaseUid: fbUser.uid,
      authVerificationStatus: 'verified_google'
    };

    try {
      localStorage.setItem(LOCAL_SESSION_KEY, matchedUser.id);
    } catch {}
    saveAuthSessionContext(authContext);

    logActivity(
      enrichedUser,
      'LOGIN_GOOGLE_TERVERIFIKASI',
      `Pengguna ${enrichedUser.name} (${email}) masuk dengan autentikasi Google terverifikasi.`
    );

    return {
      success: true,
      user: enrichedUser,
      authContext
    };
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return {
        success: false,
        error: 'Login Google dibatalkan.'
      };
    }
    if (code === 'auth/unauthorized-domain') {
      return {
        success: false,
        error:
          'Domain aplikasi belum didaftarkan di Firebase Console -> Authentication -> Settings -> Authorized Domains.'
      };
    }
    return {
      success: false,
      error: err?.message || 'Gagal melakukan autentikasi Google.'
    };
  }
}

/**
 * Verifies an already-logged-in local Admin session with Google Sign-In (`yunefri17@gmail.com`)
 * so Firestore Zero-Trust rules immediately accept reads/writes and sync auth_uid_bindings.
 */
export async function verifyAdminGoogleSessionForCloud(
  allUsers: User[],
  activeUser?: User | null
): Promise<LoginResult> {
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({
      prompt: 'select_account',
      login_hint: BOOTSTRAP_ADMIN_EMAIL
    });
    const cred = await signInWithPopup(auth, provider);
    const fbUser = cred.user;
    const email = (fbUser.email || '').trim().toLowerCase();

    if (!email || !fbUser.emailVerified) {
      return {
        success: false,
        error: 'Akun Google harus memiliki alamat email yang terverifikasi.'
      };
    }

    const baseAdmin =
      (activeUser && activeUser.role === 'admin' ? activeUser : null) ||
      allUsers.find((u) => (u.username || '').trim().toLowerCase() === email && u.role === 'admin') ||
      allUsers.find((u) => u.role === 'admin') || {
        id: 'usr-admin',
        username: email,
        name: fbUser.displayName || 'Administrator E-Rapor',
        role: 'admin' as const,
        status: 'active' as const
      };

    if (email !== BOOTSTRAP_ADMIN_EMAIL && (baseAdmin.username || '').trim().toLowerCase() !== email) {
      return {
        success: false,
        error: `Silakan pilih akun Google Admin sekolah (${BOOTSTRAP_ADMIN_EMAIL}) untuk memverifikasi koneksi Cloud.`
      };
    }

    const authContext: AuthSessionContext = {
      firebaseUid: fbUser.uid,
      verificationStatus: 'verified_google',
      providerId: 'google.com',
      boundUserId: baseAdmin.id,
      boundRole: 'admin',
      passwordLengthEligible: true,
      verifiedAt: new Date().toISOString()
    };

    const enrichedUser: User = {
      ...baseAdmin,
      firebaseUid: fbUser.uid,
      authVerificationStatus: 'verified_google'
    };

    try {
      localStorage.setItem(LOCAL_SESSION_KEY, enrichedUser.id);
    } catch {}
    saveAuthSessionContext(authContext);

    logActivity(
      enrichedUser,
      'VERIFIKASI_CLOUD_GOOGLE',
      `Admin ${enrichedUser.name} memverifikasi sesi Cloud Firestore dengan Google (${email}).`
    );

    return {
      success: true,
      user: enrichedUser,
      authContext
    };
  } catch (err: any) {
    const code = err?.code || '';
    const currentHost = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return {
        success: false,
        error: 'Verifikasi Google dibatalkan.'
      };
    }
    if (code === 'auth/popup-blocked') {
      return {
        success: false,
        error:
          'Pop-up login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu klik Verifikasi Google Admin lagi.'
      };
    }
    if (code === 'auth/unauthorized-domain') {
      return {
        success: false,
        error:
          `Domain '${currentHost}' belum didaftarkan di Firebase Console -> Authentication -> Settings -> Authorized domains.`
      };
    }
    return {
      success: false,
      error: err?.message || 'Gagal memverifikasi akun Google.'
    };
  }
}

/**
 * Provisions or resolves a staff user's Firebase Auth Email/Password UID using an
 * isolated secondary Auth instance so the active Admin session stays untouched.
 */
export async function provisionStaffFirebaseAuthUid(
  username: string,
  password: string,
  previousPassword?: string
): Promise<string | undefined> {
  if (!username || !password || password.length < 6) {
    return undefined;
  }
  const email = formatLoginEmail(username);
  const secAuth = getProvisioningAuth();
  try {
    if (previousPassword && previousPassword !== password && previousPassword.length >= 6) {
      try {
        const prevCred = await signInWithEmailAndPassword(secAuth, email, previousPassword);
        await updatePassword(prevCred.user, password);
        return prevCred.user.uid;
      } catch {
        // Fall through to create/signIn with the new password
      }
    }

    try {
      const created = await createUserWithEmailAndPassword(secAuth, email, password);
      return created.user.uid;
    } catch (createErr: any) {
      if (createErr?.code === 'auth/email-already-in-use') {
        try {
          const existing = await signInWithEmailAndPassword(secAuth, email, password);
          return existing.user.uid;
        } catch {
          return undefined;
        }
      }
      return undefined;
    }
  } catch {
    return undefined;
  } finally {
    await signOut(secAuth).catch(() => {});
  }
}

/**
 * Terminates session and logs out of Firebase
 */
export async function logoutUser(currentUser?: User | null): Promise<void> {
  if (currentUser) {
    logActivity(
      currentUser,
      'LOGOUT',
      `Pengguna ${currentUser.name} (@${currentUser.username}) keluar dari aplikasi.`
    );
  }
  try {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    localStorage.removeItem('erapor_active_user_id');
  } catch {}
  saveAuthSessionContext(null);
  try {
    await signOut(auth);
  } catch (e) {
    console.warn('Sign out warning:', e);
  }
}

/**
 * Returns the currently persisted user ID from session
 */
export function getSavedSessionUserId(): string | null {
  try {
    return localStorage.getItem(LOCAL_SESSION_KEY) || null;
  } catch {
    return null;
  }
}

/**
 * Request password reset via Firebase or admin notification
 */
export async function requestPasswordReset(
  identifier: string
): Promise<{ success: boolean; message: string }> {
  const clean = identifier.trim();
  if (!clean) {
    return { success: false, message: 'Masukkan Username, Email, atau NIP Anda.' };
  }

  const targetEmail = clean.includes('@') ? clean : formatLoginEmail(clean);
  try {
    await sendPasswordResetEmail(auth, targetEmail);
    return {
      success: true,
      message: `Tautan reset kata sandi telah dikirimkan ke alamat email ${targetEmail}. Silakan periksa kotak masuk atau folder spam.`
    };
  } catch {
    return {
      success: true,
      message: `Permintaan reset kata sandi untuk akun "${clean}" telah dicatat. Silakan hubungi Administrator E-Rapor SMPN 1 Rangsang untuk pengaturan kata sandi baru secara langsung.`
    };
  }
}
