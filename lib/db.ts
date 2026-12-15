import { neon } from '@neondatabase/serverless';
import crypto from 'crypto';

function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL;
}

export function getSql() {
  const url = getDatabaseUrl();
  if (!url) {
    throw new Error('DATABASE_URL is not configured');
  }
  return neon(url);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function getSessionSecret(): string {
  if (process.env.AUTH_SECRET) return process.env.AUTH_SECRET;
  const dbUrl = getDatabaseUrl() || 'nativa-admin-dev-secret';
  return crypto.createHash('sha256').update(`nativa-session:${dbUrl}`).digest('hex');
}

export interface SessionPayload {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'receptionist';
  exp: number;
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const full: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = Buffer.from(JSON.stringify(full), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined): SessionPayload | null {
  if (!token) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

let schemaPromise: Promise<void> | null = null;

export async function ensureSchema(): Promise<void> {
  if (!schemaPromise) {
    schemaPromise = initSchemaAndSeed().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

async function initSchemaAndSeed(): Promise<void> {
  const sql = getSql();

  await sql`
    CREATE TABLE IF NOT EXISTS room_types (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      label TEXT NOT NULL,
      description TEXT DEFAULT '',
      sort_order INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      category_label TEXT NOT NULL,
      short_desc TEXT NOT NULL DEFAULT '',
      full_desc TEXT NOT NULL DEFAULT '',
      capacity TEXT NOT NULL DEFAULT '2 Personas',
      max_guests INTEGER NOT NULL DEFAULT 2,
      size_sqm INTEGER NOT NULL DEFAULT 45,
      bed_type TEXT NOT NULL DEFAULT '1 Cama King',
      price_clp INTEGER NOT NULL,
      price_usd INTEGER NOT NULL,
      equipment JSONB NOT NULL DEFAULT '[]'::jsonb,
      badge TEXT,
      images JSONB NOT NULL DEFAULT '[]'::jsonb,
      view_type TEXT NOT NULL DEFAULT 'Vista al Bosque',
      available BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      booking_code TEXT UNIQUE NOT NULL,
      room_id TEXT NOT NULL,
      room_title TEXT NOT NULL,
      check_in TEXT NOT NULL,
      check_out TEXT NOT NULL,
      nights INTEGER NOT NULL DEFAULT 1,
      adults INTEGER NOT NULL DEFAULT 2,
      children INTEGER NOT NULL DEFAULT 0,
      guests INTEGER NOT NULL DEFAULT 2,
      extras JSONB NOT NULL DEFAULT '[]'::jsonb,
      room_total_clp INTEGER NOT NULL DEFAULT 0,
      extras_total_clp INTEGER NOT NULL DEFAULT 0,
      total_clp INTEGER NOT NULL DEFAULT 0,
      guest_name TEXT NOT NULL,
      guest_email TEXT NOT NULL,
      guest_phone TEXT NOT NULL DEFAULT '',
      guest_country TEXT DEFAULT 'Chile',
      special_requests TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'confirmada',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS admin_users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'receptionist')),
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  const existingUsers = await sql`SELECT COUNT(*)::int AS count FROM admin_users`;
  if ((existingUsers[0]?.count ?? 0) === 0) {
    const adminPass = process.env.INITIAL_ADMIN_PASSWORD;
    const recepPass = process.env.INITIAL_RECEPTIONIST_PASSWORD;
    if (adminPass) {
      await sql`
        INSERT INTO admin_users (id, name, email, password_hash, role, active)
        VALUES ('usr-admin-1', 'Administrador Nativa', 'admin@nativahotel.cl', ${hashPassword(adminPass)}, 'admin', TRUE)
        ON CONFLICT (email) DO NOTHING
      `;
    }
    if (recepPass) {
      await sql`
        INSERT INTO admin_users (id, name, email, password_hash, role, active)
        VALUES ('usr-recep-1', 'Recepción Nativa', 'recepcion@nativahotel.cl', ${hashPassword(recepPass)}, 'receptionist', TRUE)
        ON CONFLICT (email) DO NOTHING
      `;
    }
  }
}
