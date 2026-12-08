import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import { neon } from '@neondatabase/serverless';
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
    const adminHash = hashPassword('AdminNativa2026!');
    const recepHash = hashPassword('RecepcionNativa2026!');
    await sql`
      INSERT INTO admin_users (id, name, email, password_hash, role, active)
      VALUES
        ('usr-admin-1', 'Administrador Nativa', 'admin@nativahotel.cl', ${adminHash}, 'admin', TRUE),
        ('usr-recep-1', 'Recepción Nativa', 'recepcion@nativahotel.cl', ${recepHash}, 'receptionist', TRUE)
      ON CONFLICT (email) DO NOTHING
    `;
  }
}

const app = express();
const COOKIE_NAME = 'nativa_session';
app.use(express.json());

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
      SELECT id, name, email, role, active
      FROM admin_users
      WHERE id = ${session.id}
      LIMIT 1
    `;
    const dbUser = rows[0];
    if (!dbUser || !dbUser.active) {
      clearSessionCookie(res);
      return res.status(401).json({ error: 'Usuario inactivo o no encontrado' });
    }
    req.user = {
      id: dbUser.id,
      name: dbUser.name,
      email: dbUser.email,
      role: dbUser.role,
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

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

app.post('/api/auth/login', async (req, res) => {
  try {
    await ensureSchema();
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Ingresa correo y contraseña' });
    }
    const sql = getSql();
    const rows = await sql`
      SELECT id, name, email, password_hash, role, active
      FROM admin_users
      WHERE LOWER(email) = LOWER(${String(email).trim()})
      LIMIT 1
    `;
    const user = rows[0];
    if (!user || !user.active || !verifyPassword(String(password), user.password_hash)) {
      return res.status(401).json({ error: 'Credenciales inválidas o cuenta inactiva' });
    }

    const token = signSessionToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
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
    await sql`
      UPDATE admin_users
      SET password_hash = ${nextHash}, updated_at = NOW()
      WHERE id = ${req.user!.id}
    `;
    return res.json({ success: true, message: 'Contraseña actualizada correctamente' });
  } catch (err) {
    console.error('Change password error:', err);
    return res.status(500).json({ error: 'Error al actualizar contraseña' });
  }
});

app.get('/api/bookings', requireAuth, async (_req, res) => {
  try {
    const sql = getSql();
    const rows = await sql`SELECT * FROM bookings ORDER BY created_at DESC LIMIT 300`;
    return res.json({ bookings: rows });
  } catch (err) {
    console.error('Get bookings error:', err);
    return res.status(500).json({ error: 'Error al cargar reservas' });
  }
});

app.patch('/api/bookings/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    const allowed = ['confirmada', 'pendiente', 'completada', 'cancelada'];
    if (!allowed.includes(String(status).toLowerCase())) {
      return res.status(400).json({ error: 'Estado de reserva inválido' });
    }
    const sql = getSql();
    const updated = await sql`
      UPDATE bookings
      SET status = ${String(status).toLowerCase()}
      WHERE id = ${id}
      RETURNING *
    `;
    if (!updated[0]) {
      return res.status(404).json({ error: 'Reserva no encontrada' });
    }
    return res.json({ booking: updated[0] });
  } catch (err) {
    console.error('Update booking error:', err);
    return res.status(500).json({ error: 'Error al actualizar reserva' });
  }
});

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
    if (!label) {
      return res.status(400).json({ error: 'El nombre del tipo es obligatorio' });
    }
    const cleanSlug = slugify(String(slug || label));
    if (!cleanSlug) {
      return res.status(400).json({ error: 'Slug inválido' });
    }
    const sql = getSql();
    const existing = await sql`SELECT id FROM room_types WHERE slug = ${cleanSlug} LIMIT 1`;
    if (existing[0]) {
      return res.status(409).json({ error: 'Ya existe un tipo con ese identificador' });
    }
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
    if (!label) {
      return res.status(400).json({ error: 'El nombre del tipo es obligatorio' });
    }
    const sql = getSql();
    const updated = await sql`
      UPDATE room_types
      SET label = ${String(label).trim()}, description = ${String(description || '').trim()}
      WHERE id = ${id}
      RETURNING *
    `;
    if (!updated[0]) {
      return res.status(404).json({ error: 'Tipo de habitación no encontrado' });
    }
    await sql`
      UPDATE rooms
      SET category_label = ${String(label).trim()}, updated_at = NOW()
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
      return res.status(400).json({
        error: 'No puedes eliminar este tipo porque hay habitaciones asignadas a él',
      });
    }
    await sql`DELETE FROM room_types WHERE id = ${id}`;
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete room type error:', err);
    return res.status(500).json({ error: 'Error al eliminar tipo de habitación' });
  }
});

app.get('/api/rooms', requireAuth, requireAdmin, async (_req, res) => {
  try {
    const sql = getSql();
    const rows = await sql`SELECT * FROM rooms ORDER BY created_at ASC`;
    return res.json({ rooms: rows });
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
    const images = Array.isArray(b.images) && b.images.length
      ? b.images
      : b.imageUrl
      ? [String(b.imageUrl)]
      : ['https://prototipo-hoteles.vercel.app/images/about_cabin_interior.jpg'];

    const inserted = await sql`
      INSERT INTO rooms (
        id, slug, title, category, category_label, short_desc, full_desc,
        capacity, max_guests, size_sqm, bed_type, price_clp, price_usd,
        equipment, badge, images, view_type, available
      )
      VALUES (
        ${id},
        ${id},
        ${String(b.title).trim()},
        ${String(b.category)},
        ${categoryLabel},
        ${String(b.shortDesc || b.description || '').trim()},
        ${String(b.fullDesc || b.description || b.shortDesc || '').trim()},
        ${String(b.capacity || `${maxGuests} Personas`)},
        ${maxGuests},
        ${Number(b.sizeSqm || 55)},
        ${String(b.bedType || '1 Cama King')},
        ${priceClp},
        ${priceUsd},
        ${JSON.stringify(Array.isArray(b.equipment) ? b.equipment : ['Wi-Fi Starlink', 'Desayuno Campesino incluido'])}::jsonb,
        ${b.badge ? String(b.badge) : null},
        ${JSON.stringify(images)}::jsonb,
        ${String(b.viewType || 'Vista al Bosque Nativo')},
        ${b.available !== false}
      )
      RETURNING *
    `;
    return res.status(201).json({ room: inserted[0] });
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
    if (!existing) {
      return res.status(404).json({ error: 'Habitación no encontrada' });
    }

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

    const images = Array.isArray(b.images) && b.images.length
      ? b.images
      : b.imageUrl
      ? [String(b.imageUrl), ...(Array.isArray(existing.images) ? existing.images.slice(1) : [])]
      : existing.images;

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
    return res.json({ room: updated[0] });
  } catch (err) {
    console.error('Update room error:', err);
    return res.status(500).json({ error: 'Error al actualizar habitación' });
  }
});

app.delete('/api/rooms/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const sql = getSql();
    await sql`DELETE FROM rooms WHERE id = ${id}`;
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete room error:', err);
    return res.status(500).json({ error: 'Error al eliminar habitación' });
  }
});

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

app.post('/api/receptionists', requireAuth, requireAdmin, async (req, res) => {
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
    if (existing[0]) {
      return res.status(409).json({ error: 'Ya existe un usuario con ese correo' });
    }
    const id = `usr-rec-${Date.now().toString(36)}`;
    const hash = hashPassword(String(password));
    const inserted = await sql`
      INSERT INTO admin_users (id, name, email, password_hash, role, active)
      VALUES (${id}, ${String(name).trim()}, ${String(email).trim().toLowerCase()}, ${hash}, 'receptionist', TRUE)
      RETURNING id, name, email, role, active, created_at
    `;
    return res.status(201).json({ receptionist: inserted[0] });
  } catch (err) {
    console.error('Create receptionist error:', err);
    return res.status(500).json({ error: 'Error al crear recepcionista' });
  }
});

app.put('/api/receptionists/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, email, active, password } = req.body || {};
    const sql = getSql();
    const existingRows = await sql`
      SELECT * FROM admin_users WHERE id = ${id} AND role = 'receptionist' LIMIT 1
    `;
    const existing = existingRows[0];
    if (!existing) {
      return res.status(404).json({ error: 'Recepcionista no encontrado' });
    }
    const nextPasswordHash =
      password && String(password).length >= 6
        ? hashPassword(String(password))
        : existing.password_hash;

    const updated = await sql`
      UPDATE admin_users
      SET
        name = ${name !== undefined ? String(name).trim() : existing.name},
        email = ${email !== undefined ? String(email).trim().toLowerCase() : existing.email},
        active = ${active !== undefined ? Boolean(active) : existing.active},
        password_hash = ${nextPasswordHash},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING id, name, email, role, active, created_at, updated_at
    `;
    return res.json({ receptionist: updated[0] });
  } catch (err) {
    console.error('Update receptionist error:', err);
    return res.status(500).json({ error: 'Error al actualizar recepcionista' });
  }
});

app.delete('/api/receptionists/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const sql = getSql();
    await sql`DELETE FROM admin_users WHERE id = ${id} AND role = 'receptionist'`;
    return res.json({ success: true });
  } catch (err) {
    console.error('Delete receptionist error:', err);
    return res.status(500).json({ error: 'Error al eliminar recepcionista' });
  }
});

export default app;
