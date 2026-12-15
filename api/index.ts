import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import { neon } from '@neondatabase/serverless';
import { put } from '@vercel/blob';
import crypto from 'crypto';

dotenv.config({ path: '.env.local' });
dotenv.config();

function getDatabaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL;
}

function getSql() {
  const url = getDatabaseUrl();
  if (!url) throw new Error('DATABASE_URL is not configured');
  return neon(url);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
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

interface SessionPayload {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'receptionist';
  tv: number;
  exp: number;
}

function signSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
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

function verifySessionToken(token: string | undefined): SessionPayload | null {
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

async function ensureSchema(): Promise<void> {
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
    CREATE TABLE IF NOT EXISTS room_units (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      unit_number TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'activa',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      UNIQUE(room_id, unit_number)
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
      unit_id TEXT,
      unit_number TEXT,
      checked_in_at TIMESTAMPTZ,
      checked_out_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS unit_id TEXT`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS unit_number TEXT`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS checked_out_at TIMESTAMPTZ`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS privacy_policy_version TEXT NOT NULL DEFAULT '1.0'`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS consent_timestamp TIMESTAMPTZ`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS processing_blocked BOOLEAN NOT NULL DEFAULT FALSE`;
  await sql`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMPTZ`;
  await sql`
    CREATE TABLE IF NOT EXISTS privacy_requests (
      id TEXT PRIMARY KEY,
      booking_code TEXT NOT NULL,
      guest_email TEXT NOT NULL,
      request_type TEXT NOT NULL,
      details TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'completada',
      created_at TIMESTAMPTZ DEFAULT NOW(),
      resolved_at TIMESTAMPTZ
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_id TEXT DEFAULT '',
      details TEXT DEFAULT '',
      ip_address TEXT DEFAULT '',
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_active_unit
    ON bookings(unit_id)
    WHERE status = 'hospedado' AND unit_id IS NOT NULL
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS service_catalog (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'extra',
      price_clp INTEGER NOT NULL DEFAULT 0,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS booking_charges (
      id TEXT PRIMARY KEY,
      booking_id TEXT NOT NULL,
      service_id TEXT,
      description TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'extra',
      quantity INTEGER NOT NULL DEFAULT 1,
      unit_price_clp INTEGER NOT NULL DEFAULT 0,
      created_by TEXT DEFAULT '',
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
      token_version INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await sql`ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1`;

  // Seed initial users only from environment variables when table is empty
  const existingUsers = await sql`SELECT COUNT(*)::int AS count FROM admin_users`;
  if ((existingUsers[0]?.count ?? 0) === 0) {
    const adminPass = process.env.INITIAL_ADMIN_PASSWORD;
    const recepPass = process.env.INITIAL_RECEPTIONIST_PASSWORD;
    if (adminPass) {
      await sql`
        INSERT INTO admin_users (id, name, email, password_hash, role, active, token_version)
        VALUES ('usr-admin-1', 'Administrador Nativa', 'admin@nativahotel.cl', ${hashPassword(adminPass)}, 'admin', TRUE, 1)
        ON CONFLICT (email) DO NOTHING
      `;
    }
    if (recepPass) {
      await sql`
        INSERT INTO admin_users (id, name, email, password_hash, role, active, token_version)
        VALUES ('usr-recep-1', 'Recepción Nativa', 'recepcion@nativahotel.cl', ${hashPassword(recepPass)}, 'receptionist', TRUE, 1)
        ON CONFLICT (email) DO NOTHING
      `;
    }
  }

  // Seed 2 initial physical units per room if room_units is empty
  const existingUnits = await sql`SELECT COUNT(*)::int AS count FROM room_units`;
  if ((existingUnits[0]?.count ?? 0) === 0) {
    const existingRooms = await sql`SELECT id FROM rooms ORDER BY created_at ASC`;
    let unitSeq = 101;
    for (const r of existingRooms) {
      for (let i = 0; i < 2; i++) {
        const num = String(unitSeq++);
        await sql`
          INSERT INTO room_units (id, room_id, unit_number, status)
          VALUES (${`unit-${r.id}-${num}`}, ${r.id}, ${num}, 'activa')
          ON CONFLICT DO NOTHING
        `;
      }
    }
  }

  // Seed default hotel services catalog if empty
  const existingServices = await sql`SELECT COUNT(*)::int AS count FROM service_catalog`;
  if ((existingServices[0]?.count ?? 0) === 0) {
    const defaults = [
      { id: 'srv-desayuno-suite', name: 'Desayuno Campesino a la Habitación', category: 'comida', price: 18000 },
      { id: 'srv-cena-raices', name: 'Cena Maridaje 4 Tiempos Restaurante Raíces', category: 'comida', price: 55000 },
      { id: 'srv-tabla-vinos', name: 'Tabla Artesanal & Copa de Vino Reserva', category: 'bebida', price: 28000 },
      { id: 'srv-hottub', name: 'Sesión Privada Hot Tub con Eucalipto', category: 'spa', price: 42000 },
      { id: 'srv-masaje-duo', name: 'Masaje Descontracturante en Pareja (60 min)', category: 'spa', price: 85000 },
      { id: 'srv-late-checkout', name: 'Late Check-Out Extendido (15:00 hrs)', category: 'extra', price: 45000 },
    ];
    for (const s of defaults) {
      await sql`
        INSERT INTO service_catalog (id, name, category, price_clp, active)
        VALUES (${s.id}, ${s.name}, ${s.category}, ${s.price}, TRUE)
        ON CONFLICT (id) DO NOTHING
      `;
    }
  }
}

const app = express();
const COOKIE_NAME = 'nativa_session';
app.use(express.json({ limit: '8mb' }));

interface AuthedRequest extends Request {
  user?: SessionPayload;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

function setSessionCookie(res: Response, token: string) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}${isProd ? '; Secure' : ''}`
  );
}

function clearSessionCookie(res: Response) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isProd ? '; Secure' : ''}`
  );
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    await ensureSchema();
    const cookies = parseCookies(req.headers.cookie);
    const session = verifySessionToken(cookies[COOKIE_NAME]);
    if (!session) {
      return res.status(401).json({ error: 'Sesión no válida o expirada' });
    }
    const sql = getSql();
    const rows = await sql`
      SELECT id, name, email, role, active, token_version
      FROM admin_users
      WHERE id = ${session.id}
      LIMIT 1
    `;
    const dbUser = rows[0];
    if (!dbUser || !dbUser.active || (session.tv ?? 1) !== (dbUser.token_version ?? 1)) {
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Sesión expirada o usuario inactivo' });
    }
    req.user = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
      tv: dbUser.token_version ?? 1,
      exp: session.exp,
    };
    return next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    return res.status(500).json({ error: 'Error de autenticación' });
  }
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Acceso restringido a perfil Administrador' });
  }
  return next();
}

function requireReceptionist(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'receptionist') {
    return res.status(403).json({ error: 'Acceso restringido a perfil Recepcionista' });
  }
  return next();
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isSafeImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === 'localhost');
  } catch {
    return false;
  }
}

function getClientIp(req: Request): string {
  return (
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'unknown'
  );
}

async function recordAuditLog(
  sql: ReturnType<typeof getSql>,
  req: AuthedRequest,
  action: string,
  targetId: string,
  details: string
) {
  if (!req.user) return;
  try {
    const id = `aud-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
    await sql`
      INSERT INTO audit_logs (id, actor_id, actor_email, actor_role, action, target_id, details, ip_address)
      VALUES (${id}, ${req.user.id}, ${req.user.email}, ${req.user.role}, ${action}, ${targetId}, ${details}, ${getClientIp(req)})
    `;
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  if (loginAttempts.size > 100) {
    for (const [k, v] of loginAttempts.entries()) {
      if (v.resetAt < now) loginAttempts.delete(k);
    }
  }
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    return true;
  }
  return entry.count < 10;
}

function recordFailedLogin(key: string) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 5 * 60_000 });
  } else {
    entry.count += 1;
  }
}

// --- AUTH ---
app.post('/api/auth/login', async (req, res) => {
  try {
    await ensureSchema();
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Ingresa correo y contraseña' });
    }
    const clientIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'unknown';
    const normalizedEmail = String(email).trim().toLowerCase();
    const rateKey = `${clientIp}:${normalizedEmail}`;
    if (!checkLoginRateLimit(rateKey)) {
      return res.status(429).json({
        error: 'Demasiados intentos fallidos. Espera 5 minutos antes de intentar nuevamente.',
      });
    }

    const sql = getSql();
    const rows = await sql`
      SELECT id, name, email, password_hash, role, active, token_version
      FROM admin_users
      WHERE LOWER(email) = ${normalizedEmail}
      LIMIT 1
    `;
    const user = rows[0];
    if (!user || !user.active || !verifyPassword(String(password), user.password_hash)) {
      recordFailedLogin(rateKey);
      return res.status(401).json({ error: 'Credenciales inválidas o cuenta inactiva' });
    }
    loginAttempts.delete(rateKey);

    const token = signSessionToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      tv: user.token_version ?? 1,
    });
    setSessionCookie(res, token);

    return res.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Error al iniciar sesión' });
  }
});

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  return res.json({ success: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  return res.json({
    user: {
      id: req.user!.id,
      name: req.user!.name,
      email: req.user!.email,
      role: req.user!.role,
    },
  });
});

// --- MI CUENTA (AMBOS PERFILES) ---
app.post('/api/account/password', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword || String(newPassword).length < 6) {
      return res.status(400).json({
        error: 'La nueva contraseña debe tener al menos 6 caracteres',
      });
    }
    const sql = getSql();
    const rows = await sql`
      SELECT id, password_hash FROM admin_users WHERE id = ${req.user!.id} LIMIT 1
    `;
    const user = rows[0];
    if (!user || !verifyPassword(String(currentPassword), user.password_hash)) {
      return res.status(400).json({ error: 'La contraseña actual es incorrecta' });
    }
    const nextHash = hashPassword(String(newPassword));
    const updatedRows = await sql`
      UPDATE admin_users
      SET password_hash = ${nextHash}, token_version = COALESCE(token_version, 1) + 1, updated_at = NOW()
      WHERE id = ${req.user!.id}
      RETURNING id, name, email, role, token_version
    `;
    const updatedUser = updatedRows[0];
    if (updatedUser) {
      const freshToken = signSessionToken({
        id: updatedUser.id,
        email: updatedUser.email,
        name: updatedUser.name,
        role: updatedUser.role,
        tv: updatedUser.token_version ?? 1,
      });
      setSessionCookie(res, freshToken);
    }
    await recordAuditLog(sql, req, 'password_change', req.user!.id, 'Actualización de contraseña propia');
    return res.json({ success: true, message: 'Contraseña actualizada correctamente' });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Error al actualizar contraseña' });
  }
});

// --- SUBIDA DE IMAGEN OPTIMIZADA A VERCEL BLOB (SOLO ADMIN) ---
app.post('/api/upload', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { filename, contentType, dataBase64 } = req.body || {};
    if (!dataBase64 || !contentType) {
      return res.status(400).json({ error: 'Archivo de imagen inválido' });
    }
    const allowed = ['image/webp', 'image/jpeg', 'image/png'];
    if (!allowed.includes(String(contentType))) {
      return res.status(400).json({ error: 'Formato no permitido. Usa JPG, PNG o WebP.' });
    }
    const base64Clean = String(dataBase64).replace(/^data:image\/\w+;base64,/, '');
    const buffer = Buffer.from(base64Clean, 'base64');
    if (buffer.length > 4 * 1024 * 1024) {
      return res.status(400).json({ error: 'La imagen optimizada supera los 4 MB' });
    }
    const ext = contentType === 'image/webp' ? 'webp' : contentType === 'image/png' ? 'png' : 'jpg';
    const safeName = slugify(String(filename || 'habitacion').replace(/\.[^.]+$/, '')) || 'habitacion';
    const blob = await put(`rooms/${safeName}-${Date.now()}.${ext}`, buffer, {
      access: 'public',
      contentType: String(contentType),
    });
    return res.status(201).json({ url: blob.url });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ error: 'Error al subir la imagen a Vercel Blob' });
  }
});

// --- RESERVAS, CHECK-IN, FOLIO Y CHECK-OUT (SOLO RECEPCIONISTA) ---
app.get('/api/bookings', requireAuth, requireReceptionist, async (_req, res) => {
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT b.*,
        COALESCE((
          SELECT SUM(bc.quantity * bc.unit_price_clp)::int
          FROM booking_charges bc
          WHERE bc.booking_id = b.id
        ), 0) AS charges_total_clp
      FROM bookings b
      ORDER BY b.created_at DESC
      LIMIT 300
    `;
    return res.json({ bookings: rows });
  } catch (err) {
    console.error('Get bookings error:', err);
    return res.status(500).json({ error: 'Error al cargar reservas' });
  }
});

app.patch('/api/bookings/:id', requireAuth, requireReceptionist, async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    const allowed = ['confirmada', 'pendiente', 'cancelada'];
    if (!allowed.includes(String(status).toLowerCase())) {
      return res.status(400).json({
        error: 'Estado inválido (usa Check-In o Check-Out para hospedado/completada)',
      });
    }
    const sql = getSql();
    const existing = await sql`SELECT id, processing_blocked, anonymized_at FROM bookings WHERE id = ${id} LIMIT 1`;
    if (!existing[0]) {
      return res.status(404).json({ error: 'Reserva no encontrada' });
    }
    if (existing[0].processing_blocked || existing[0].anonymized_at) {
      return res.status(423).json({
        error: 'El tratamiento de esta reserva está bloqueado temporalmente o anonimizado (Ley N° 21.719).',
      });
    }
    const updated = await sql`
      UPDATE bookings
      SET status = ${String(status).toLowerCase()}
      WHERE id = ${id}
      RETURNING *
    `;
    await recordAuditLog(sql, req, 'booking_status_change', id, `Estado -> ${String(status).toLowerCase()}`);
    return res.json({ booking: updated[0] });
  } catch (err) {
    console.error('Update booking error:', err);
    return res.status(500).json({ error: 'Error al actualizar reserva' });
  }
});

app.put('/api/bookings/:id', requireAuth, requireReceptionist, async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const b = req.body || {};
    const guestName = String(b.guestName || '').trim();
    const guestEmail = String(b.guestEmail || '').trim();
    const guestPhone = String(b.guestPhone || '').trim();
    const roomId = String(b.roomId || '').trim();
    const checkIn = String(b.checkIn || '').trim();
    const checkOut = String(b.checkOut || '').trim();

    if (!/^[\p{L}\s'-]{2,120}$/u.test(guestName)) {
      return res.status(400).json({ error: 'El nombre debe contener solo letras y espacios' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(guestEmail)) {
      return res.status(400).json({ error: 'Correo electrónico inválido' });
    }
    if (!/^\+?[0-9]{7,15}$/.test(guestPhone)) {
      return res.status(400).json({ error: 'Teléfono inválido (solo números y + opcional al inicio)' });
    }
    const isoDateRe = /^\d{4}-\d{2}-\d{2}$/;
    if (!roomId || !isoDateRe.test(checkIn) || !isoDateRe.test(checkOut)) {
      return res.status(400).json({ error: 'Habitación y fechas válidas son obligatorias' });
    }
    const startMs = Date.parse(`${checkIn}T00:00:00Z`);
    const endMs = Date.parse(`${checkOut}T00:00:00Z`);
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
      return res.status(400).json({ error: 'La fecha de salida debe ser posterior a la de llegada' });
    }
    const nights = Math.min(90, Math.max(1, Math.round((endMs - startMs) / 86_400_000)));

    const sql = getSql();
    const existingRows = await sql`SELECT * FROM bookings WHERE id = ${id} LIMIT 1`;
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Reserva no encontrada' });
    if (existing.processing_blocked || existing.anonymized_at) {
      return res.status(423).json({
        error: 'El tratamiento de esta reserva está bloqueado temporalmente o anonimizado (Ley N° 21.719).',
      });
    }

    const roomRows = await sql`SELECT id, title, price_clp FROM rooms WHERE id = ${roomId} LIMIT 1`;
    const room = roomRows[0];
    if (!room) return res.status(404).json({ error: 'Habitación no encontrada' });

    // Check availability excluding current booking
    const unitRow = await sql`
      SELECT COUNT(*)::int AS active_units
      FROM room_units
      WHERE room_id = ${room.id} AND status = 'activa'
    `;
    const activeUnits = Number(unitRow[0]?.active_units ?? 0);
    const overlapRow = await sql`
      SELECT COUNT(*)::int AS booked_count
      FROM bookings
      WHERE room_id = ${room.id}
        AND id <> ${id}
        AND status IN ('confirmada', 'pendiente', 'hospedado')
        AND check_in < ${checkOut}
        AND check_out > ${checkIn}
    `;
    const bookedCount = Number(overlapRow[0]?.booked_count ?? 0);
    if (activeUnits - bookedCount <= 0) {
      return res.status(409).json({
        error: `No hay disponibilidad en ${room.title} para las fechas seleccionadas`,
      });
    }

    const roomTotalClp = Number(room.price_clp) * nights;
    const totalClp = roomTotalClp + Number(existing.extras_total_clp || 0);
    const roomChanged = existing.room_id !== room.id;

    const updated = await sql`
      UPDATE bookings
      SET
        guest_name = ${guestName},
        guest_email = ${guestEmail},
        guest_phone = ${guestPhone},
        room_id = ${room.id},
        room_title = ${room.title},
        check_in = ${checkIn},
        check_out = ${checkOut},
        nights = ${nights},
        room_total_clp = ${roomTotalClp},
        total_clp = ${totalClp},
        unit_id = ${roomChanged ? null : existing.unit_id},
        unit_number = ${roomChanged ? null : existing.unit_number}
      WHERE id = ${id}
      RETURNING *
    `;

    await recordAuditLog(sql, req, 'booking_edit', id, `Edición de reserva ${existing.booking_code}`);
    return res.json({ booking: updated[0] });
  } catch (err) {
    console.error('Edit booking error:', err);
    return res.status(500).json({ error: 'Error al editar la reserva' });
  }
});

app.get('/api/dashboard', requireAuth, requireReceptionist, async (_req, res) => {
  try {
    const sql = getSql();

    const guestsRow = await sql`
      SELECT
        COALESCE(SUM(CASE WHEN checked_in_at >= CURRENT_DATE THEN guests ELSE 0 END), 0)::int AS today,
        COALESCE(SUM(CASE WHEN checked_in_at >= date_trunc('week', CURRENT_DATE) THEN guests ELSE 0 END), 0)::int AS week,
        COALESCE(SUM(CASE WHEN checked_in_at >= date_trunc('month', CURRENT_DATE) THEN guests ELSE 0 END), 0)::int AS month
      FROM bookings
      WHERE status IN ('hospedado', 'completada')
        AND checked_in_at IS NOT NULL
    `;

    const statusRows = await sql`
      SELECT status, COUNT(*)::int AS count
      FROM bookings
      GROUP BY status
    `;
    const statusCounts: Record<string, number> = {
      confirmada: 0,
      pendiente: 0,
      hospedado: 0,
      completada: 0,
      cancelada: 0,
    };
    for (const s of statusRows) {
      const key = String(s.status || '').toLowerCase();
      if (key in statusCounts) {
        statusCounts[key] = Number(s.count || 0);
      }
    }

    const typeRows = await sql`
      SELECT
        rt.slug,
        rt.label,
        COUNT(DISTINCT CASE WHEN ru.status = 'activa' THEN ru.id END)::int AS total_units,
        COUNT(DISTINCT CASE WHEN b.status = 'hospedado' AND b.unit_id = ru.id THEN ru.id END)::int AS occupied_units
      FROM room_types rt
      LEFT JOIN rooms r ON r.category = rt.slug
      LEFT JOIN room_units ru ON ru.room_id = r.id
      LEFT JOIN bookings b ON b.unit_id = ru.id AND b.status = 'hospedado'
      GROUP BY rt.slug, rt.label, rt.sort_order
      ORDER BY rt.sort_order ASC, rt.label ASC
    `;

    const availableByType = typeRows.map((t: any) => {
      const total = Number(t.total_units || 0);
      const occupied = Number(t.occupied_units || 0);
      return {
        slug: t.slug,
        label: t.label,
        totalUnits: total,
        occupiedUnits: occupied,
        availableUnits: Math.max(0, total - occupied),
      };
    });

    const roomsList = await sql`
      SELECT id, title, price_clp, category_label
      FROM rooms
      ORDER BY created_at ASC
    `;

    const unitsRows = await sql`
      SELECT
        ru.id,
        ru.room_id,
        ru.unit_number,
        ru.status,
        EXISTS (
          SELECT 1 FROM bookings b
          WHERE b.unit_id = ru.id AND b.status = 'hospedado'
        ) AS is_occupied
      FROM room_units ru
      ORDER BY ru.unit_number ASC
    `;

    const unitsByRoomMap = new Map<string, { total: number; occupied: number; availableNumbers: string[] }>();
    for (const u of unitsRows) {
      if (u.status !== 'activa') continue;
      const entry = unitsByRoomMap.get(u.room_id) || { total: 0, occupied: 0, availableNumbers: [] };
      entry.total += 1;
      if (u.is_occupied) {
        entry.occupied += 1;
      } else {
        entry.availableNumbers.push(u.unit_number);
      }
      unitsByRoomMap.set(u.room_id, entry);
    }

    const availableByRoom = roomsList.map((r: any) => {
      const stats = unitsByRoomMap.get(r.id) || { total: 0, occupied: 0, availableNumbers: [] };
      return {
        id: r.id,
        title: r.title,
        categoryLabel: r.category_label,
        totalUnits: stats.total,
        occupiedUnits: stats.occupied,
        availableUnits: stats.availableNumbers.length,
        availableUnitNumbers: stats.availableNumbers,
      };
    });

    return res.json({
      guestsReceived: {
        today: Number(guestsRow[0]?.today || 0),
        week: Number(guestsRow[0]?.week || 0),
        month: Number(guestsRow[0]?.month || 0),
      },
      statusCounts,
      availableByType,
      availableByRoom,
      rooms: roomsList,
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    return res.status(500).json({ error: 'Error al cargar dashboard' });
  }
});

app.get('/api/bookings/:id/available-units', requireAuth, requireReceptionist, async (req, res) => {
  try {
    const { id } = req.params;
    const sql = getSql();
    const bookingRows = await sql`SELECT * FROM bookings WHERE id = ${id} LIMIT 1`;
    const booking = bookingRows[0];
    if (!booking) {
      return res.status(404).json({ error: 'Reserva no encontrada' });
    }

    const units = await sql`
      SELECT u.*
      FROM room_units u
      WHERE u.room_id = ${booking.room_id}
        AND u.status = 'activa'
        AND NOT EXISTS (
          SELECT 1 FROM bookings b2
          WHERE b2.unit_id = u.id
            AND b2.id <> ${booking.id}
            AND b2.status = 'hospedado'
        )
      ORDER BY u.unit_number ASC
    `;
    return res.json({ units });
  } catch (err) {
    console.error('Available units error:', err);
    return res.status(500).json({ error: 'Error al consultar unidades disponibles' });
  }
});

app.post('/api/bookings/:id/checkin', requireAuth, requireReceptionist, async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const { unitId } = req.body || {};
    if (!unitId) {
      return res.status(400).json({ error: 'Debes seleccionar un número de habitación' });
    }
    const sql = getSql();
    const bookingRows = await sql`SELECT * FROM bookings WHERE id = ${id} LIMIT 1`;
    const booking = bookingRows[0];
    if (!booking) return res.status(404).json({ error: 'Reserva no encontrada' });
    if (booking.processing_blocked || booking.anonymized_at) {
      return res.status(423).json({
        error: 'El tratamiento de esta reserva está bloqueado temporalmente o anonimizado.',
      });
    }
    if (booking.status !== 'confirmada' && booking.status !== 'pendiente') {
      return res.status(400).json({ error: 'Solo se puede hacer check-in a reservas confirmadas o pendientes' });
    }

    const unitRows = await sql`
      SELECT * FROM room_units WHERE id = ${String(unitId)} AND room_id = ${booking.room_id} LIMIT 1
    `;
    const unit = unitRows[0];
    if (!unit || unit.status !== 'activa') {
      return res.status(400).json({ error: 'La habitación seleccionada no está activa' });
    }

    const occupied = await sql`
      SELECT id FROM bookings WHERE unit_id = ${unit.id} AND status = 'hospedado' AND id <> ${booking.id} LIMIT 1
    `;
    if (occupied[0]) {
      return res.status(409).json({ error: `La habitación ${unit.unit_number} ya está ocupada` });
    }

    const updated = await sql`
      UPDATE bookings
      SET
        status = 'hospedado',
        unit_id = ${unit.id},
        unit_number = ${unit.unit_number},
        checked_in_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;
    await recordAuditLog(sql, req, 'booking_checkin', id, `Check-In unidad ${unit.unit_number}`);
    return res.json({ booking: updated[0] });
  } catch (err: any) {
    if (err?.code === '23505') {
      return res.status(409).json({ error: 'La habitación seleccionada ya fue ocupada simultáneamente' });
    }
    console.error('Check-in error:', err);
    return res.status(500).json({ error: 'Error al registrar check-in' });
  }
});

app.get('/api/bookings/:id/folio', requireAuth, requireReceptionist, async (req, res) => {
  try {
    const { id } = req.params;
    const sql = getSql();
    const bookingRows = await sql`SELECT * FROM bookings WHERE id = ${id} LIMIT 1`;
    const booking = bookingRows[0];
    if (!booking) return res.status(404).json({ error: 'Reserva no encontrada' });

    const charges = await sql`
      SELECT * FROM booking_charges WHERE booking_id = ${id} ORDER BY created_at DESC
    `;
    const services = await sql`
      SELECT * FROM service_catalog WHERE active = TRUE ORDER BY category ASC, name ASC
    `;
    const chargesTotalClp = charges.reduce(
      (sum: number, c: any) => sum + Number(c.quantity) * Number(c.unit_price_clp),
      0
    );
    return res.json({
      booking,
      charges,
      services,
      chargesTotalClp,
      grandTotalClp: Number(booking.total_clp || 0) + chargesTotalClp,
    });
  } catch (err) {
    console.error('Get folio error:', err);
    return res.status(500).json({ error: 'Error al cargar folio de consumos' });
  }
});

app.post('/api/bookings/:id/charges', requireAuth, requireReceptionist, async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const { serviceId, quantity } = req.body || {};
    const qty = Math.min(100, Math.max(1, Math.floor(Number(quantity) || 1)));
    if (!serviceId) {
      return res.status(400).json({ error: 'Selecciona un servicio del catálogo' });
    }
    const sql = getSql();
    const bookingRows = await sql`SELECT id, status FROM bookings WHERE id = ${id} LIMIT 1`;
    if (!bookingRows[0]) return res.status(404).json({ error: 'Reserva no encontrada' });
    if (bookingRows[0].status !== 'hospedado') {
      return res.status(400).json({ error: 'Solo se pueden cargar consumos a huéspedes con check-in activo' });
    }

    const srvRows = await sql`
      SELECT * FROM service_catalog WHERE id = ${String(serviceId)} AND active = TRUE LIMIT 1
    `;
    const srv = srvRows[0];
    if (!srv) return res.status(404).json({ error: 'Servicio no encontrado o inactivo' });

    const chargeId = `chg-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const inserted = await sql`
      INSERT INTO booking_charges (id, booking_id, service_id, description, category, quantity, unit_price_clp, created_by)
      VALUES (${chargeId}, ${id}, ${srv.id}, ${srv.name}, ${srv.category}, ${qty}, ${srv.price_clp}, ${req.user!.name})
      RETURNING *
    `;
    return res.status(201).json({ charge: inserted[0] });
  } catch (err) {
    console.error('Add charge error:', err);
    return res.status(500).json({ error: 'Error al agregar consumo' });
  }
});

app.delete('/api/bookings/:id/charges/:chargeId', requireAuth, requireReceptionist, async (req, res) => {
  try {
    const { id, chargeId } = req.params;
    const sql = getSql();
    const bookingRows = await sql`SELECT id, status FROM bookings WHERE id = ${id} LIMIT 1`;
    if (!bookingRows[0]) return res.status(404).json({ error: 'Reserva no encontrada' });
    if (bookingRows[0].status !== 'hospedado') {
      return res.status(400).json({ error: 'No se pueden eliminar consumos de un folio ya cerrado' });
    }
    await sql`DELETE FROM booking_charges WHERE id = ${chargeId} AND booking_id = ${id}`;
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete charge error:', err);
    return res.status(500).json({ error: 'Error al eliminar consumo' });
  }
});

app.post('/api/bookings/:id/checkout', requireAuth, requireReceptionist, async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const sql = getSql();
    const updated = await sql`
      UPDATE bookings
      SET status = 'completada', checked_out_at = NOW()
      WHERE id = ${id} AND status = 'hospedado'
      RETURNING *
    `;
    if (!updated[0]) {
      return res.status(400).json({ error: 'La reserva debe estar en estado Hospedado para hacer check-out' });
    }
    await recordAuditLog(sql, req, 'booking_checkout', id, `Check-Out reserva ${updated[0].booking_code}`);
    return res.json({ booking: updated[0] });
  } catch (err) {
    console.error('Check-out error:', err);
    return res.status(500).json({ error: 'Error al realizar check-out' });
  }
});

// --- TIPOS DE HABITACIÓN (SOLO ADMIN) ---
app.get('/api/room-types', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT id, slug, label, description, sort_order, created_at
      FROM room_types
      ORDER BY sort_order ASC, created_at ASC
    `;
    return res.json({ roomTypes: rows });
  } catch (err) {
    console.error('Get room types error:', err);
    return res.status(500).json({ error: 'Error al cargar tipos de habitación' });
  }
});

app.post('/api/room-types', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { label, slug, description } = req.body || {};
    if (!label) return res.status(400).json({ error: 'El nombre del tipo es obligatorio' });
    const cleanSlug = slugify(String(slug || label));
    if (!cleanSlug) return res.status(400).json({ error: 'Slug inválido' });
    const sql = getSql();
    const existing = await sql`SELECT id FROM room_types WHERE slug = ${cleanSlug} LIMIT 1`;
    if (existing[0]) return res.status(409).json({ error: 'Ya existe un tipo con ese identificador' });
    const countRows = await sql`SELECT COALESCE(MAX(sort_order), 0)::int AS max_order FROM room_types`;
    const nextOrder = (countRows[0]?.max_order ?? 0) + 1;
    const inserted = await sql`
      INSERT INTO room_types (id, slug, label, description, sort_order)
      VALUES (${cleanSlug}, ${cleanSlug}, ${String(label).trim()}, ${String(description || '').trim()}, ${nextOrder})
      RETURNING *
    `;
    return res.status(201).json({ roomType: inserted[0] });
  } catch (err) {
    console.error('Create room type error:', err);
    return res.status(500).json({ error: 'Error al crear tipo de habitación' });
  }
});

app.put('/api/room-types/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { label, description } = req.body || {};
    if (!label) return res.status(400).json({ error: 'El nombre del tipo es obligatorio' });
    const sql = getSql();
    const updated = await sql`
      UPDATE room_types
      SET label = ${String(label).trim()}, description = ${String(description || '').trim()}
      WHERE id = ${id}
      RETURNING *
    `;
    if (!updated[0]) return res.status(404).json({ error: 'Tipo de habitación no encontrado' });
    await sql`
      UPDATE rooms SET category_label = ${String(label).trim()}, updated_at = NOW()
      WHERE category = ${updated[0].slug}
    `;
    return res.json({ roomType: updated[0] });
  } catch (err) {
    console.error('Update room type error:', err);
    return res.status(500).json({ error: 'Error al actualizar tipo de habitación' });
  }
});

app.delete('/api/room-types/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const sql = getSql();
    const roomsUsing = await sql`SELECT COUNT(*)::int AS count FROM rooms WHERE category = ${id}`;
    if ((roomsUsing[0]?.count ?? 0) > 0) {
      return res.status(400).json({ error: 'No puedes eliminar este tipo porque hay habitaciones asignadas a él' });
    }
    await sql`DELETE FROM room_types WHERE id = ${id}`;
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete room type error:', err);
    return res.status(500).json({ error: 'Error al eliminar tipo de habitación' });
  }
});

// --- HABITACIONES Y UNIDADES FÍSICAS (SOLO ADMIN) ---
app.get('/api/rooms', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const sql = getSql();
    const rooms = await sql`SELECT * FROM rooms ORDER BY created_at ASC`;
    const units = await sql`SELECT * FROM room_units ORDER BY unit_number ASC`;
    const unitsByRoom = new Map<string, any[]>();
    for (const u of units) {
      const list = unitsByRoom.get(u.room_id) || [];
      list.push(u);
      unitsByRoom.set(u.room_id, list);
    }
    const enriched = rooms.map((r: any) => ({
      ...r,
      units: unitsByRoom.get(r.id) || [],
    }));
    return res.json({ rooms: enriched });
  } catch (err) {
    console.error('Get rooms error:', err);
    return res.status(500).json({ error: 'Error al cargar habitaciones' });
  }
});

app.post('/api/rooms', requireAuth, requireAdmin, async (req, res) => {
  try {
    const b = req.body || {};
    if (!b.title || !b.category || !b.priceClp) {
      return res.status(400).json({ error: 'Nombre, tipo y valor por noche son obligatorios' });
    }
    const sql = getSql();
    const typeRows = await sql`SELECT label FROM room_types WHERE slug = ${String(b.category)} LIMIT 1`;
    const categoryLabel = typeRows[0]?.label || String(b.categoryLabel || b.category);
    const id = `${slugify(String(b.title))}-${Date.now().toString(36).slice(-4)}`;
    const maxGuests = Math.max(1, Number(b.maxGuests || 2));
    const priceClp = Math.max(0, Number(b.priceClp));
    const priceUsd = Math.max(0, Number(b.priceUsd || Math.round(priceClp / 900)));
    const rawImages: string[] = Array.isArray(b.images) && b.images.length
      ? b.images.map(String)
      : b.imageUrl
      ? [String(b.imageUrl)]
      : ['https://prototipo-hoteles.vercel.app/images/about_cabin_interior.jpg'];
    const images = rawImages.filter(isSafeImageUrl);
    if (images.length === 0) {
      return res.status(400).json({ error: 'La URL de imagen debe usar HTTPS válido' });
    }

    const inserted = await sql`
      INSERT INTO rooms (
        id, slug, title, category, category_label, short_desc, full_desc,
        capacity, max_guests, size_sqm, bed_type, price_clp, price_usd,
        equipment, badge, images, view_type, available
      )
      VALUES (
        ${id}, ${id}, ${String(b.title).trim()}, ${String(b.category)}, ${categoryLabel},
        ${String(b.shortDesc || b.description || '').trim()},
        ${String(b.fullDesc || b.description || b.shortDesc || '').trim()},
        ${String(b.capacity || `${maxGuests} Personas`)}, ${maxGuests},
        ${Number(b.sizeSqm || 55)}, ${String(b.bedType || '1 Cama King')},
        ${priceClp}, ${priceUsd},
        ${JSON.stringify(Array.isArray(b.equipment) ? b.equipment : ['Wi-Fi Starlink', 'Desayuno Campesino incluido'])}::jsonb,
        ${b.badge ? String(b.badge) : null}, ${JSON.stringify(images)}::jsonb,
        ${String(b.viewType || 'Vista al Bosque Nativo')}, ${b.available !== false}
      )
      RETURNING *
    `;

    // Optional initial units count
    const unitCount = Math.max(0, Math.min(30, Number(b.initialUnits || 0)));
    const startNum = Math.max(1, Number(b.startNumber || 201));
    const createdUnits: any[] = [];
    for (let i = 0; i < unitCount; i++) {
      const num = String(startNum + i);
      const u = await sql`
        INSERT INTO room_units (id, room_id, unit_number, status)
        VALUES (${`unit-${id}-${num}`}, ${id}, ${num}, 'activa')
        ON CONFLICT DO NOTHING
        RETURNING *
      `;
      if (u[0]) createdUnits.push(u[0]);
    }

    return res.status(201).json({ room: { ...inserted[0], units: createdUnits } });
  } catch (err) {
    console.error('Create room error:', err);
    return res.status(500).json({ error: 'Error al crear habitación' });
  }
});

app.put('/api/rooms/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const b = req.body || {};
    const sql = getSql();
    const existingRows = await sql`SELECT * FROM rooms WHERE id = ${id} LIMIT 1`;
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Habitación no encontrada' });

    const nextCategory = b.category ? String(b.category) : existing.category;
    const typeRows = await sql`SELECT label FROM room_types WHERE slug = ${nextCategory} LIMIT 1`;
    const categoryLabel = typeRows[0]?.label || existing.category_label;
    const maxGuests = b.maxGuests !== undefined ? Math.max(1, Number(b.maxGuests)) : existing.max_guests;
    const priceClp = b.priceClp !== undefined ? Math.max(0, Number(b.priceClp)) : existing.price_clp;
    const priceUsd =
      b.priceUsd !== undefined
        ? Math.max(0, Number(b.priceUsd))
        : b.priceClp !== undefined
        ? Math.round(priceClp / 900)
        : existing.price_usd;

    const rawImages: string[] = Array.isArray(b.images) && b.images.length
      ? b.images.map(String)
      : b.imageUrl
      ? [String(b.imageUrl), ...(Array.isArray(existing.images) ? existing.images.slice(1) : [])]
      : existing.images;
    const images = rawImages.filter(isSafeImageUrl);
    if (images.length === 0) {
      return res.status(400).json({ error: 'La URL de imagen debe usar HTTPS válido' });
    }

    const updated = await sql`
      UPDATE rooms
      SET
        title = ${b.title !== undefined ? String(b.title).trim() : existing.title},
        category = ${nextCategory},
        category_label = ${categoryLabel},
        short_desc = ${b.shortDesc !== undefined ? String(b.shortDesc).trim() : b.description !== undefined ? String(b.description).trim() : existing.short_desc},
        full_desc = ${b.fullDesc !== undefined ? String(b.fullDesc).trim() : b.description !== undefined ? String(b.description).trim() : existing.full_desc},
        capacity = ${b.capacity !== undefined ? String(b.capacity) : `${maxGuests} Personas`},
        max_guests = ${maxGuests},
        size_sqm = ${b.sizeSqm !== undefined ? Number(b.sizeSqm) : existing.size_sqm},
        bed_type = ${b.bedType !== undefined ? String(b.bedType) : existing.bed_type},
        price_clp = ${priceClp},
        price_usd = ${priceUsd},
        images = ${JSON.stringify(images)}::jsonb,
        available = ${b.available !== undefined ? Boolean(b.available) : existing.available},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;
    const units = await sql`SELECT * FROM room_units WHERE room_id = ${id} ORDER BY unit_number ASC`;
    return res.json({ room: { ...updated[0], units } });
  } catch (err) {
    console.error('Update room error:', err);
    return res.status(500).json({ error: 'Error al actualizar habitación' });
  }
});

app.delete('/api/rooms/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const sql = getSql();
    await sql`DELETE FROM room_units WHERE room_id = ${id}`;
    await sql`DELETE FROM rooms WHERE id = ${id}`;
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete room error:', err);
    return res.status(500).json({ error: 'Error al eliminar habitación' });
  }
});

app.post('/api/rooms/:id/units/bulk', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const count = Math.max(1, Math.min(30, Number(req.body?.count || 1)));
    const startNumber = Math.max(1, Number(req.body?.startNumber || 101));
    const sql = getSql();
    const created: any[] = [];
    for (let i = 0; i < count; i++) {
      const num = String(startNumber + i);
      const u = await sql`
        INSERT INTO room_units (id, room_id, unit_number, status)
        VALUES (${`unit-${id}-${num}-${Date.now().toString(36).slice(-3)}`}, ${id}, ${num}, 'activa')
        ON CONFLICT (room_id, unit_number) DO NOTHING
        RETURNING *
      `;
      if (u[0]) created.push(u[0]);
    }
    const allUnits = await sql`SELECT * FROM room_units WHERE room_id = ${id} ORDER BY unit_number ASC`;
    return res.status(201).json({ created, units: allUnits });
  } catch (err) {
    console.error('Bulk units error:', err);
    return res.status(500).json({ error: 'Error al generar unidades' });
  }
});

app.post('/api/rooms/:id/units', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const unitNumber = String(req.body?.unitNumber || '').trim();
    if (!unitNumber) return res.status(400).json({ error: 'El número de habitación es obligatorio' });
    const sql = getSql();
    const inserted = await sql`
      INSERT INTO room_units (id, room_id, unit_number, status)
      VALUES (${`unit-${id}-${slugify(unitNumber)}-${Date.now().toString(36).slice(-3)}`}, ${id}, ${unitNumber}, 'activa')
      RETURNING *
    `;
    return res.status(201).json({ unit: inserted[0] });
  } catch (err: any) {
    if (String(err?.message || '').includes('duplicate')) {
      return res.status(409).json({ error: 'Ese número ya existe en esta habitación' });
    }
    console.error('Create unit error:', err);
    return res.status(500).json({ error: 'Error al crear unidad' });
  }
});

app.patch('/api/units/:unitId', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { unitId } = req.params;
    const { unitNumber, status } = req.body || {};
    const sql = getSql();
    const existing = await sql`SELECT * FROM room_units WHERE id = ${unitId} LIMIT 1`;
    if (!existing[0]) return res.status(404).json({ error: 'Unidad no encontrada' });

    const nextStatus = status === 'fuera_servicio' ? 'fuera_servicio' : status === 'activa' ? 'activa' : existing[0].status;
    const nextNum = unitNumber !== undefined ? String(unitNumber).trim() : existing[0].unit_number;

    const updated = await sql`
      UPDATE room_units
      SET unit_number = ${nextNum}, status = ${nextStatus}
      WHERE id = ${unitId}
      RETURNING *
    `;
    return res.json({ unit: updated[0] });
  } catch (err) {
    console.error('Update unit error:', err);
    return res.status(500).json({ error: 'Error al actualizar unidad' });
  }
});

app.delete('/api/units/:unitId', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { unitId } = req.params;
    const sql = getSql();
    const occupied = await sql`SELECT id FROM bookings WHERE unit_id = ${unitId} AND status = 'hospedado' LIMIT 1`;
    if (occupied[0]) {
      return res.status(400).json({ error: 'No puedes eliminar una unidad con huésped hospedado' });
    }
    await sql`DELETE FROM room_units WHERE id = ${unitId}`;
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete unit error:', err);
    return res.status(500).json({ error: 'Error al eliminar unidad' });
  }
});

// --- CATÁLOGO DE SERVICIOS / CONSUMOS (SOLO ADMIN) ---
app.get('/api/services', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const sql = getSql();
    const services = await sql`SELECT * FROM service_catalog ORDER BY category ASC, name ASC`;
    return res.json({ services });
  } catch (err) {
    console.error('Get services error:', err);
    return res.status(500).json({ error: 'Error al cargar catálogo de servicios' });
  }
});

app.post('/api/services', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { name, category, priceClp } = req.body || {};
    if (!name || priceClp === undefined) {
      return res.status(400).json({ error: 'Nombre y precio son obligatorios' });
    }
    const sql = getSql();
    const id = `srv-${slugify(String(name)).slice(0, 20)}-${Date.now().toString(36).slice(-4)}`;
    const inserted = await sql`
      INSERT INTO service_catalog (id, name, category, price_clp, active)
      VALUES (${id}, ${String(name).trim()}, ${String(category || 'extra')}, ${Math.max(0, Number(priceClp))}, TRUE)
      RETURNING *
    `;
    return res.status(201).json({ service: inserted[0] });
  } catch (err) {
    console.error('Create service error:', err);
    return res.status(500).json({ error: 'Error al crear servicio' });
  }
});

app.put('/api/services/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, category, priceClp, active } = req.body || {};
    const sql = getSql();
    const existing = await sql`SELECT * FROM service_catalog WHERE id = ${id} LIMIT 1`;
    if (!existing[0]) return res.status(404).json({ error: 'Servicio no encontrado' });

    const updated = await sql`
      UPDATE service_catalog
      SET
        name = ${name !== undefined ? String(name).trim() : existing[0].name},
        category = ${category !== undefined ? String(category) : existing[0].category},
        price_clp = ${priceClp !== undefined ? Math.max(0, Number(priceClp)) : existing[0].price_clp},
        active = ${active !== undefined ? Boolean(active) : existing[0].active}
      WHERE id = ${id}
      RETURNING *
    `;
    return res.json({ service: updated[0] });
  } catch (err) {
    console.error('Update service error:', err);
    return res.status(500).json({ error: 'Error al actualizar servicio' });
  }
});

app.delete('/api/services/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const sql = getSql();
    await sql`DELETE FROM service_catalog WHERE id = ${id}`;
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete service error:', err);
    return res.status(500).json({ error: 'Error al eliminar servicio' });
  }
});

// --- RECEPCIONISTAS (SOLO ADMIN) ---
app.get('/api/receptionists', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT id, name, email, role, active, created_at, updated_at
      FROM admin_users
      WHERE role = 'receptionist'
      ORDER BY created_at DESC
    `;
    return res.json({ receptionists: rows });
  } catch (err) {
    console.error('Get receptionists error:', err);
    return res.status(500).json({ error: 'Error al cargar recepcionistas' });
  }
});

app.post('/api/receptionists', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (!name || !email || !password || String(password).length < 6) {
      return res.status(400).json({
        error: 'Nombre, correo y contraseña (mínimo 6 caracteres) son obligatorios',
      });
    }
    const sql = getSql();
    const existing = await sql`
      SELECT id FROM admin_users WHERE LOWER(email) = LOWER(${String(email).trim()}) LIMIT 1
    `;
    if (existing[0]) return res.status(409).json({ error: 'Ya existe un usuario con ese correo' });
    const id = `usr-rec-${Date.now().toString(36)}`;
    const hash = hashPassword(String(password));
    const inserted = await sql`
      INSERT INTO admin_users (id, name, email, password_hash, role, active)
      VALUES (${id}, ${String(name).trim()}, ${String(email).trim().toLowerCase()}, ${hash}, 'receptionist', TRUE)
      RETURNING id, name, email, role, active, created_at
    `;
    await recordAuditLog(sql, req, 'receptionist_create', id, `Creación recepcionista ${String(email).trim().toLowerCase()}`);
    return res.status(201).json({ receptionist: inserted[0] });
  } catch (err) {
    console.error('Create receptionist error:', err);
    return res.status(500).json({ error: 'Error al crear recepcionista' });
  }
});

app.put('/api/receptionists/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const { name, email, active, password } = req.body || {};
    const sql = getSql();
    const existingRows = await sql`
      SELECT * FROM admin_users WHERE id = ${id} AND role = 'receptionist' LIMIT 1
    `;
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Recepcionista no encontrado' });

    const hasPasswordChange = Boolean(password && String(password).length >= 6);
    const nextPasswordHash = hasPasswordChange
      ? hashPassword(String(password))
      : existing.password_hash;
    const nextActive = active !== undefined ? Boolean(active) : existing.active;
    const shouldRevoke = hasPasswordChange || !nextActive;

    const updated = await sql`
      UPDATE admin_users
      SET
        name = ${name !== undefined ? String(name).trim() : existing.name},
        email = ${email !== undefined ? String(email).trim().toLowerCase() : existing.email},
        active = ${nextActive},
        password_hash = ${nextPasswordHash},
        token_version = ${shouldRevoke ? Number(existing.token_version ?? 1) + 1 : Number(existing.token_version ?? 1)},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, name, email, role, active, created_at, updated_at
    `;
    await recordAuditLog(sql, req, 'receptionist_update', id, `Actualización recepcionista ${existing.email}`);
    return res.json({ receptionist: updated[0] });
  } catch (err) {
    console.error('Update receptionist error:', err);
    return res.status(500).json({ error: 'Error al actualizar recepcionista' });
  }
});

app.delete('/api/receptionists/:id', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const sql = getSql();
    await sql`DELETE FROM admin_users WHERE id = ${id} AND role = 'receptionist'`;
    await recordAuditLog(sql, req, 'receptionist_delete', id, 'Eliminación de cuenta recepcionista');
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete receptionist error:', err);
    return res.status(500).json({ error: 'Error al eliminar recepcionista' });
  }
});

// --- SOLICITUDES DE PRIVACIDAD ARCOPB (SOLO RECEPCIONISTA) ---
app.get('/api/privacy-requests', requireAuth, requireReceptionist, async (_req, res) => {
  try {
    const sql = getSql();
    const rows = await sql`
      SELECT id, booking_code, guest_email, request_type, details, status, created_at, resolved_at
      FROM privacy_requests
      ORDER BY CASE WHEN status = 'pendiente' THEN 0 ELSE 1 END, created_at DESC
      LIMIT 150
    `;
    return res.json({ requests: rows });
  } catch (err) {
    console.error('Get privacy requests error:', err);
    return res.status(500).json({ error: 'Error al cargar solicitudes de privacidad' });
  }
});

app.patch('/api/privacy-requests/:id', requireAuth, requireReceptionist, async (req: AuthedRequest, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    const nextStatus = status === 'rechazada' ? 'rechazada' : 'completada';
    const sql = getSql();
    const updated = await sql`
      UPDATE privacy_requests
      SET status = ${nextStatus}, resolved_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;
    if (!updated[0]) return res.status(404).json({ error: 'Solicitud no encontrada' });
    await recordAuditLog(sql, req, 'privacy_request_resolve', id, `Solicitud ${updated[0].booking_code} -> ${nextStatus}`);
    return res.json({ request: updated[0] });
  } catch (err) {
    console.error('Resolve privacy request error:', err);
    return res.status(500).json({ error: 'Error al actualizar solicitud de privacidad' });
  }
});

export default app;
