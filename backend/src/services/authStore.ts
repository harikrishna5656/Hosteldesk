import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { fileURLToPath } from 'url';
import { supabase } from '../db/supabase.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../../data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

const LEGACY_SALT = process.env.AUTH_SALT || 'hosteldesk_salt_2026';
const BCRYPT_ROUNDS = 10;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;
const REFRESH_TOKEN_DAYS = 30;

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  globalRole?: 'owner' | 'staff';
  passwordHash: string;
  createdAt: string;
}

export type PublicUser = Omit<StoredUser, 'passwordHash'>;

export class AuthError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function hashLegacySha256(password: string): string {
  return crypto.createHash('sha256').update(`${password}_${LEGACY_SALT}`).digest('hex');
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPasswordHash(
  plain: string,
  storedHash: string
): Promise<{ valid: boolean; needsUpgrade: boolean }> {
  if (!storedHash) return { valid: false, needsUpgrade: false };
  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    const valid = await bcrypt.compare(plain, storedHash);
    return { valid, needsUpgrade: false };
  }
  const legacyExpected = hashLegacySha256(plain);
  if (storedHash === legacyExpected) {
    return { valid: true, needsUpgrade: true };
  }
  return { valid: false, needsUpgrade: false };
}

function ensureDataFile(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(USERS_FILE)) {
    fs.writeFileSync(USERS_FILE, JSON.stringify([], null, 2), 'utf-8');
  }
}

export function getAllUsers(): StoredUser[] {
  ensureDataFile();
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('[authStore] Error reading users.json:', err);
    return [];
  }
}

export function saveAllUsers(users: StoredUser[]): void {
  ensureDataFile();
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf-8');
}

export async function registerUser(
  name: string,
  email: string,
  password: string
): Promise<{ user: PublicUser }> {
  const normalized = email.trim().toLowerCase();
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  if (supabase) {
    const { data: existing, error: checkError } = await supabase
      .from('users')
      .select('id')
      .eq('email', normalized)
      .maybeSingle();

    if (!checkError && existing) {
      throw new AuthError('An account with this email already exists', 409, 'EMAIL_EXISTS');
    }

    const { data: createdUser, error: insertError } = await supabase
      .from('users')
      .insert({
        email: normalized,
        password_hash: passwordHash,
        full_name: name.trim(),
        global_role: 'owner',
        failed_login_attempts: 0,
      })
      .select('id, email, full_name, global_role, created_at')
      .single();

    if (!insertError && createdUser) {
      return {
        user: {
          id: createdUser.id,
          name: createdUser.full_name,
          email: createdUser.email,
          globalRole: (createdUser.global_role as 'owner' | 'staff') || 'owner',
          createdAt: createdUser.created_at || now,
        },
      };
    }

    if (insertError?.code === '23505') {
      throw new AuthError('An account with this email already exists', 409, 'EMAIL_EXISTS');
    }
    if (insertError) {
      console.warn('[authStore] Supabase insert fallback to local file:', insertError.message);
    }
  }

  const users = getAllUsers();
  if (users.some((u) => u.email.toLowerCase() === normalized)) {
    throw new AuthError('An account with this email already exists', 409, 'EMAIL_EXISTS');
  }

  const newUser: StoredUser = {
    id: 'user_' + crypto.randomUUID(),
    name: name.trim(),
    email: normalized,
    passwordHash,
    createdAt: now,
  };
  users.push(newUser);
  saveAllUsers(users);
  const { passwordHash: _, ...publicUser } = newUser;
  return { user: publicUser };
}

export async function verifyUser(email: string, password: string): Promise<PublicUser> {
  const normalized = email.trim().toLowerCase();

  if (supabase) {
    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', normalized)
      .maybeSingle();

    if (!error && user) {
      if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
        const minsLeft = Math.max(1, Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000));
        throw new AuthError(
          `Too many failed login attempts. Try again in ${minsLeft} minute(s).`,
          429,
          'ACCOUNT_LOCKED'
        );
      }

      const { valid, needsUpgrade } = await verifyPasswordHash(password, user.password_hash || '');
      if (!valid) {
        const nextAttempts = (user.failed_login_attempts || 0) + 1;
        const shouldLock = nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS;
        await supabase
          .from('users')
          .update({
            failed_login_attempts: nextAttempts,
            locked_until: shouldLock
              ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString()
              : null,
          })
          .eq('id', user.id);

        if (shouldLock) {
          throw new AuthError(
            `Account temporarily locked after ${MAX_FAILED_LOGIN_ATTEMPTS} failed attempts. Try again in ${LOCKOUT_MINUTES} minutes.`,
            429,
            'ACCOUNT_LOCKED'
          );
        }
        throw new AuthError('Incorrect password', 401, 'INVALID_CREDENTIALS');
      }

      const successUpdates: Record<string, any> = {};
      if ((user.failed_login_attempts || 0) > 0 || user.locked_until) {
        successUpdates.failed_login_attempts = 0;
        successUpdates.locked_until = null;
      }
      if (needsUpgrade) {
        successUpdates.password_hash = await hashPassword(password);
      }
      if (Object.keys(successUpdates).length > 0) {
        await supabase.from('users').update(successUpdates).eq('id', user.id);
      }

      return {
        id: user.id,
        name: user.full_name,
        email: user.email,
        globalRole: (user.global_role as 'owner' | 'staff') || 'owner',
        createdAt: user.created_at,
      };
    }
  }

  const users = getAllUsers();
  const user = users.find((u) => u.email.toLowerCase() === normalized);
  if (!user) {
    throw new AuthError('No account found with this email', 404, 'USER_NOT_FOUND');
  }

  const { valid, needsUpgrade } = await verifyPasswordHash(password, user.passwordHash);
  if (!valid) {
    throw new AuthError('Incorrect password', 401, 'INVALID_CREDENTIALS');
  }

  if (needsUpgrade) {
    user.passwordHash = await hashPassword(password);
    saveAllUsers(users);
  }

  const { passwordHash: _, ...publicUser } = user;
  return publicUser;
}

export async function findUserByEmail(email: string): Promise<PublicUser | null> {
  const normalized = email.trim().toLowerCase();
  if (supabase) {
    const { data, error } = await supabase
      .from('users')
      .select('id, full_name, email, global_role, created_at')
      .eq('email', normalized)
      .maybeSingle();
    if (!error && data) {
      return {
        id: data.id,
        name: data.full_name,
        email: data.email,
        globalRole: (data.global_role as 'owner' | 'staff') || 'owner',
        createdAt: data.created_at,
      };
    }
  }
  const users = getAllUsers();
  const found = users.find((u) => u.email.toLowerCase() === normalized);
  if (found) {
    const { passwordHash: _, ...publicUser } = found;
    return publicUser;
  }
  return null;
}

function hashRefreshToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export async function issueRefreshToken(userId: string): Promise<string | null> {
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!supabase || !uuidPattern.test(userId)) return null;

  const rawToken = crypto.randomBytes(40).toString('hex');
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000).toISOString();

  const { error } = await supabase.from('refresh_tokens').insert({
    user_id: userId,
    token_hash: hashRefreshToken(rawToken),
    expires_at: expiresAt,
  });
  if (error) {
    console.warn('[authStore] Refresh token insert failed:', error.message);
    return null;
  }
  return rawToken;
}

export async function rotateRefreshToken(
  rawToken: string
): Promise<{ user: PublicUser; nextRefreshToken: string } | null> {
  if (!supabase || !rawToken) return null;

  const tokenHash = hashRefreshToken(rawToken);
  const { data: record, error } = await supabase
    .from('refresh_tokens')
    .select('id, user_id, expires_at, revoked_at')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error || !record || record.revoked_at || new Date(record.expires_at).getTime() <= Date.now()) {
    return null;
  }

  await supabase
    .from('refresh_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', record.id);

  const { data: userRow } = await supabase
    .from('users')
    .select('id, full_name, email, global_role, created_at')
    .eq('id', record.user_id)
    .maybeSingle();

  if (!userRow) return null;

  const nextRefreshToken = await issueRefreshToken(userRow.id);
  if (!nextRefreshToken) return null;

  return {
    user: {
      id: userRow.id,
      name: userRow.full_name,
      email: userRow.email,
      globalRole: (userRow.global_role as 'owner' | 'staff') || 'owner',
      createdAt: userRow.created_at,
    },
    nextRefreshToken,
  };
}

export async function changeUserPassword(
  userId: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  if (!supabase) {
    throw new AuthError('Password update requires database connection', 400, 'DB_REQUIRED');
  }
  const { data: userRow, error } = await supabase
    .from('users')
    .select('id, password_hash')
    .eq('id', userId)
    .maybeSingle();

  if (error || !userRow) {
    throw new AuthError('Account not found', 404, 'USER_NOT_FOUND');
  }

  const { valid } = await verifyPasswordHash(currentPassword, userRow.password_hash || '');
  if (!valid) {
    throw new AuthError('Current password is incorrect', 401, 'INVALID_CREDENTIALS');
  }

  const nextHash = await hashPassword(newPassword);
  const { error: updErr } = await supabase
    .from('users')
    .update({ password_hash: nextHash, updated_at: new Date().toISOString() })
    .eq('id', userId);

  if (updErr) {
    throw new AuthError(updErr.message || 'Failed to update password', 500, 'UPDATE_FAILED');
  }
}

export async function revokeRefreshToken(rawToken?: string): Promise<void> {
  if (!supabase || !rawToken) return;
  await supabase
    .from('refresh_tokens')
    .update({ revoked_at: new Date().toISOString() })
    .eq('token_hash', hashRefreshToken(rawToken));
}
