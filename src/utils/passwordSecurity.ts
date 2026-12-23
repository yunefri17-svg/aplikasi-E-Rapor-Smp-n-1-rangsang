import { User, UserRole } from '../types/erapor';

export const KNOWN_WEAK_PASSWORDS = new Set([
  'admin',
  'admin123',
  'smpn1rangsang',
  '123456',
  '12345678',
  'password',
  'erapor',
  'qwerty'
]);

/**
 * Verifies user login password without allowing hardcoded Admin backdoors
 * once an account already has its own password configured.
 */
export function verifyUserPassword(
  user: Pick<User, 'role' | 'password'>,
  inputPassword: string
): boolean {
  if (!inputPassword) return false;
  if (typeof user.password === 'string' && user.password.length > 0) {
    return inputPassword === user.password;
  }
  const initialFallback = user.role === 'admin' ? 'admin123' : 'smpn1rangsang';
  return inputPassword === initialFallback;
}

/**
 * Verifies Administrator password for sensitive archive unlock operations.
 * Rejects shared/legacy passwords once Admin has configured a custom password.
 */
export function verifyAdminUnlockPassword(
  actor: Pick<User, 'role' | 'password'> | null | undefined,
  inputPassword: string
): boolean {
  if (!actor || actor.role !== 'admin' || !inputPassword) return false;
  if (typeof actor.password === 'string' && actor.password.length > 0) {
    return inputPassword === actor.password;
  }
  return inputPassword === 'admin123';
}

/**
 * Detects whether an account still uses an unset, short (<6 chars),
 * or well-known default/weak password.
 */
export function isWeakOrDefaultPassword(
  user: Pick<User, 'role' | 'password'> | null | undefined
): boolean {
  if (!user) return false;
  const pwd = (user.password || '').trim();
  if (!pwd || pwd.length < 6) return true;
  return KNOWN_WEAK_PASSWORDS.has(pwd.toLowerCase());
}

/**
 * Enforces minimum password policy when Admins create, edit, or reset accounts.
 */
export function validatePasswordForAccount(
  password: string,
  role: UserRole
): { valid: boolean; error?: string } {
  const pwd = password.trim();
  if (pwd.length < 6) {
    return {
      valid: false,
      error: 'Kata sandi minimal harus 6 karakter agar kompatibel dengan verifikasi Firebase Auth.'
    };
  }
  if (KNOWN_WEAK_PASSWORDS.has(pwd.toLowerCase())) {
    return {
      valid: false,
      error: 'Jangan gunakan kata sandi bawaan atau yang mudah ditebak (seperti admin123 atau smpn1rangsang).'
    };
  }
  if (role === 'admin' && pwd.length < 8) {
    return {
      valid: false,
      error: 'Kata sandi akun Administrator wajib minimal 8 karakter.'
    };
  }
  return { valid: true };
}

/**
 * Generates an unpredictable readable password for newly created staff accounts.
 */
export function generateRandomStrongPassword(length: number = 10): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const chars: string[] = [];
  const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined;

  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint32Array(length);
    cryptoObj.getRandomValues(buf);
    for (let i = 0; i < length; i++) {
      chars.push(charset[buf[i] % charset.length]);
    }
  } else {
    for (let i = 0; i < length; i++) {
      chars.push(charset[Math.floor(Math.random() * charset.length)]);
    }
  }
  return chars.join('');
}
