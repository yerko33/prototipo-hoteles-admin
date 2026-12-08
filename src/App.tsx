import React, { useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  CalendarCheck,
  CheckCircle2,
  Edit3,
  KeyRound,
  Layers,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { AdminUser, BookingItem, RoomItem, RoomTypeItem } from './types';

type TabKey = 'reservas' | 'habitaciones' | 'tipos' | 'recepcionistas' | 'cuenta';

const HOTEL_IMAGE_PRESETS = [
  { label: 'Suite Bosque Interior', url: 'https://prototipo-hoteles.vercel.app/images/about_cabin_interior.jpg' },
  { label: 'Tina Exenta Suite', url: 'https://prototipo-hoteles.vercel.app/images/suite_freestanding_tub.jpg' },
  { label: 'Cabaña Alpina', url: 'https://prototipo-hoteles.vercel.app/images/promo_video_banner.jpg' },
  { label: 'Valle Fluvial', url: 'https://prototipo-hoteles.vercel.app/images/misty_river_valley.jpg' },
  { label: 'Salón Refugio Familiar', url: 'https://prototipo-hoteles.vercel.app/images/family_lodge_living.jpg' },
  { label: 'Lodge Jacuzzi Nocturno', url: 'https://prototipo-hoteles.vercel.app/images/lodge_jacuzzi_night.jpg' },
  { label: 'Hot Tub Ciprés', url: 'https://prototipo-hoteles.vercel.app/images/about_hot_tub_detail.jpg' },
  { label: 'Santuario Exterior', url: 'https://prototipo-hoteles.vercel.app/images/hero_resort_sanctuary.jpg' },
];

async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Error ${res.status}`);
  }
  return data as T;
}

export default function App() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('reservas');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Data state
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomTypeItem[]>([]);
  const [receptionists, setReceptionists] = useState<AdminUser[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Filters
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('todas');

  // Modals
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomItem | null>(null);
  const [roomForm, setRoomForm] = useState({
    title: '',
    category: 'suite',
    maxGuests: 2,
    priceClp: 240000,
    shortDesc: '',
    imageUrl: HOTEL_IMAGE_PRESETS[0].url,
    available: true,
  });

  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<RoomTypeItem | null>(null);
  const [typeForm, setTypeForm] = useState({ label: '', slug: '', description: '' });

  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<AdminUser | null>(null);
  const [recForm, setRecForm] = useState({ name: '', email: '', password: '', active: true });

  // Account password form
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    apiFetch<{ user: AdminUser }>('/api/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  const loadWorkspaceData = async (currentUser: AdminUser) => {
    setLoadingData(true);
    try {
      const bookingsRes = await apiFetch<{ bookings: BookingItem[] }>('/api/bookings');
      setBookings(bookingsRes.bookings);

      if (currentUser.role === 'admin') {
        const [roomsRes, typesRes, recsRes] = await Promise.all([
          apiFetch<{ rooms: RoomItem[] }>('/api/rooms'),
          apiFetch<{ roomTypes: RoomTypeItem[] }>('/api/room-types'),
          apiFetch<{ receptionists: AdminUser[] }>('/api/receptionists'),
        ]);
        setRooms(roomsRes.rooms);
        setRoomTypes(typesRes.roomTypes);
        setReceptionists(recsRes.receptionists);
      }
    } catch (err: any) {
      showToast('err', err.message || 'Error al cargar datos');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (user) {
      if (user.role !== 'admin' && ['habitaciones', 'tipos', 'recepcionistas'].includes(activeTab)) {
        setActiveTab('reservas');
      }
      loadWorkspaceData(user);
    }
  }, [user]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginLoading(true);
    try {
      const data = await apiFetch<{ user: AdminUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      setUser(data.user);
      setActiveTab('reservas');
    } catch (err: any) {
      setLoginError(err.message || 'No se pudo iniciar sesión');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
    setUser(null);
    setBookings([]);
    setRooms([]);
    setRoomTypes([]);
    setReceptionists([]);
  };

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      const matchesStatus =
        bookingStatusFilter === 'todas' || (b.status || '').toLowerCase() === bookingStatusFilter;
      const q = bookingSearch.trim().toLowerCase();
      const matchesSearch =
        !q ||
        b.booking_code.toLowerCase().includes(q) ||
        b.guest_name.toLowerCase().includes(q) ||
        b.guest_email.toLowerCase().includes(q) ||
        b.room_title.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [bookings, bookingSearch, bookingStatusFilter]);

  const handleBookingStatus = async (id: string, status: string) => {
    try {
      const res = await apiFetch<{ booking: BookingItem }>(`/api/bookings/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setBookings((prev) => prev.map((b) => (b.id === id ? res.booking : b)));
      showToast('ok', `Reserva ${res.booking.booking_code} actualizada a ${status}`);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  // Rooms CRUD
  const openCreateRoom = () => {
    setEditingRoom(null);
    setRoomForm({
      title: '',
      category: roomTypes[0]?.slug || 'suite',
      maxGuests: 2,
      priceClp: 220000,
      shortDesc: '',
      imageUrl: HOTEL_IMAGE_PRESETS[0].url,
      available: true,
    });
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: RoomItem) => {
    setEditingRoom(room);
    setRoomForm({
      title: room.title,
      category: room.category,
      maxGuests: room.max_guests,
      priceClp: room.price_clp,
      shortDesc: room.short_desc,
      imageUrl: room.images?.[0] || HOTEL_IMAGE_PRESETS[0].url,
      available: room.available,
    });
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingRoom) {
        const res = await apiFetch<{ room: RoomItem }>(`/api/rooms/${editingRoom.id}`, {
          method: 'PUT',
          body: JSON.stringify(roomForm),
        });
        setRooms((prev) => prev.map((r) => (r.id === editingRoom.id ? res.room : r)));
        showToast('ok', 'Habitación actualizada');
      } else {
        const res = await apiFetch<{ room: RoomItem }>('/api/rooms', {
          method: 'POST',
          body: JSON.stringify(roomForm),
        });
        setRooms((prev) => [...prev, res.room]);
        showToast('ok', 'Habitación creada');
      }
      setRoomModalOpen(false);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleDeleteRoom = async (room: RoomItem) => {
    if (!window.confirm(`¿Eliminar la habitación "${room.title}"?`)) return;
    try {
      await apiFetch(`/api/rooms/${room.id}`, { method: 'DELETE' });
      setRooms((prev) => prev.filter((r) => r.id !== room.id));
      showToast('ok', 'Habitación eliminada');
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  // Room Types CRUD
  const openCreateType = () => {
    setEditingType(null);
    setTypeForm({ label: '', slug: '', description: '' });
    setTypeModalOpen(true);
  };

  const openEditType = (rt: RoomTypeItem) => {
    setEditingType(rt);
    setTypeForm({ label: rt.label, slug: rt.slug, description: rt.description || '' });
    setTypeModalOpen(true);
  };

  const handleSaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingType) {
        const res = await apiFetch<{ roomType: RoomTypeItem }>(`/api/room-types/${editingType.id}`, {
          method: 'PUT',
          body: JSON.stringify(typeForm),
        });
        setRoomTypes((prev) => prev.map((t) => (t.id === editingType.id ? res.roomType : t)));
        if (user) loadWorkspaceData(user);
        showToast('ok', 'Tipo de habitación actualizado');
      } else {
        const res = await apiFetch<{ roomType: RoomTypeItem }>('/api/room-types', {
          method: 'POST',
          body: JSON.stringify(typeForm),
        });
        setRoomTypes((prev) => [...prev, res.roomType]);
        showToast('ok', 'Tipo de habitación creado');
      }
      setTypeModalOpen(false);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleDeleteType = async (rt: RoomTypeItem) => {
    if (!window.confirm(`¿Eliminar el tipo "${rt.label}"?`)) return;
    try {
      await apiFetch(`/api/room-types/${rt.id}`, { method: 'DELETE' });
      setRoomTypes((prev) => prev.filter((t) => t.id !== rt.id));
      showToast('ok', 'Tipo eliminado');
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  // Receptionists CRUD
  const openCreateRec = () => {
    setEditingRec(null);
    setRecForm({ name: '', email: '', password: '', active: true });
    setRecModalOpen(true);
  };

  const openEditRec = (rec: AdminUser) => {
    setEditingRec(rec);
    setRecForm({ name: rec.name, email: rec.email, password: '', active: rec.active !== false });
    setRecModalOpen(true);
  };

  const handleSaveRec = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingRec) {
        const res = await apiFetch<{ receptionist: AdminUser }>(`/api/receptionists/${editingRec.id}`, {
          method: 'PUT',
          body: JSON.stringify(recForm),
        });
        setReceptionists((prev) => prev.map((r) => (r.id === editingRec.id ? res.receptionist : r)));
        showToast('ok', 'Recepcionista actualizado');
      } else {
        const res = await apiFetch<{ receptionist: AdminUser }>('/api/receptionists', {
          method: 'POST',
          body: JSON.stringify(recForm),
        });
        setReceptionists((prev) => [res.receptionist, ...prev]);
        showToast('ok', 'Recepcionista creado');
      }
      setRecModalOpen(false);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleDeleteRec = async (rec: AdminUser) => {
    if (!window.confirm(`¿Eliminar al recepcionista "${rec.name}"?`)) return;
    try {
      await apiFetch(`/api/receptionists/${rec.id}`, { method: 'DELETE' });
      setReceptionists((prev) => prev.filter((r) => r.id !== rec.id));
      showToast('ok', 'Recepcionista eliminado');
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  // Change own password
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      showToast('err', 'Las contraseñas nuevas no coinciden');
      return;
    }
    setPwSaving(true);
    try {
      await apiFetch('/api/account/password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        }),
      });
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast('ok', 'Contraseña actualizada correctamente');
    } catch (err: any) {
      showToast('err', err.message);
    } finally {
      setPwSaving(false);
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#2f4137] text-[#faf7f2]">
        <span className="font-serif text-2xl tracking-wide">Cargando Nativa Admin...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#2f4137] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#faf7f2] border border-[#d39364]/40 shadow-2xl p-8 space-y-6">
          <div className="text-center space-y-2 border-b border-[#2f4137]/15 pb-5">
            <span className="text-[11px] uppercase tracking-[0.26em] text-[#d39364] font-semibold">
              Nativa Hotel Boutique
            </span>
            <h1 className="font-serif text-4xl text-[#2f4137]">Panel Administrativo</h1>
            <p className="text-xs text-[#5a7666]">
              Acceso para perfiles Administrador y Recepcionista
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs uppercase tracking-widest text-[#2f4137] mb-1.5 font-medium">
                Correo Electrónico
              </label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="correo@nativahotel.cl"
                className="w-full bg-white border border-[#2f4137]/25 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#d39364]"
              />
            </div>

            <div>
              <label className="block text-xs uppercase tracking-widest text-[#2f4137] mb-1.5 font-medium">
                Contraseña
              </label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-white border border-[#2f4137]/25 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#d39364]"
              />
            </div>

            {loginError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-[#2f4137] hover:bg-[#23322a] text-white py-3 text-xs uppercase tracking-[0.2em] font-medium transition-colors cursor-pointer disabled:opacity-60"
            >
              {loginLoading ? 'Ingresando...' : 'Iniciar Sesión'}
            </button>
          </form>

          <div className="border-t border-[#2f4137]/15 pt-4 space-y-2">
            <span className="block text-[11px] uppercase tracking-widest text-[#5a7666] text-center">
              Accesos Rápidos Demo
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setLoginEmail('admin@nativahotel.cl');
                  setLoginPassword('AdminNativa2026!');
                }}
                className="text-xs py-2 px-2.5 bg-white border border-[#2f4137]/20 hover:border-[#d39364] text-[#2f4137] transition-colors cursor-pointer"
              >
                Administrador
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginEmail('recepcion@nativahotel.cl');
                  setLoginPassword('RecepcionNativa2026!');
                }}
                className="text-xs py-2 px-2.5 bg-white border border-[#2f4137]/20 hover:border-[#d39364] text-[#2f4137] transition-colors cursor-pointer"
              >
                Recepcionista
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isAdmin = user.role === 'admin';
  const navItems: { key: TabKey; label: string; icon: React.ReactNode; adminOnly?: boolean }[] = [
    { key: 'reservas', label: 'Reservas', icon: <CalendarCheck className="w-4 h-4" /> },
    { key: 'habitaciones', label: 'Habitaciones', icon: <BedDouble className="w-4 h-4" />, adminOnly: true },
    { key: 'tipos', label: 'Tipos de Habitación', icon: <Layers className="w-4 h-4" />, adminOnly: true },
    { key: 'recepcionistas', label: 'Recepcionistas', icon: <Users className="w-4 h-4" />, adminOnly: true },
    { key: 'cuenta', label: 'Mi Cuenta', icon: <KeyRound className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#faf7f2] text-[#2f4137]">
      {/* Sidebar */}
      <aside className="w-full lg:w-68 bg-[#2f4137] text-white flex flex-col justify-between shrink-0 border-r border-[#d39364]/25">
        <div>
          <div className="p-6 border-b border-[#faf7f2]/15">
            <span className="text-[10px] uppercase tracking-[0.26em] text-[#d39364] block">
              Nativa Hotel Boutique
            </span>
            <h1 className="font-serif text-2xl text-white mt-0.5">Gestión Hotelera</h1>
          </div>

          <nav className="p-4 space-y-1.5">
            {navItems
              .filter((item) => !item.adminOnly || isAdmin)
              .map((item) => {
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className={`w-full flex items-center gap-3 px-4 py-3 text-sm transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#d39364] text-white font-medium'
                        : 'text-[#faf7f2]/80 hover:bg-[#faf7f2]/10'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="p-5 border-t border-[#faf7f2]/15 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-[#d39364]/20 border border-[#d39364] flex items-center justify-center text-[#d39364]">
              {isAdmin ? <Shield className="w-4 h-4" /> : <UserCheck className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">{user.name}</p>
              <p className="text-[11px] uppercase tracking-wider text-[#d39364]">
                {isAdmin ? 'Administrador' : 'Recepcionista'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 py-2 text-xs uppercase tracking-widest border border-[#faf7f2]/25 hover:bg-[#faf7f2]/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Cerrar Sesión
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 lg:p-10 max-w-[1300px] w-full space-y-6">
        {toast && (
          <div
            className={`fixed top-5 right-5 z-50 px-5 py-3 shadow-lg border text-sm flex items-center gap-2 ${
              toast.type === 'ok'
                ? 'bg-[#2f4137] text-white border-[#d39364]'
                : 'bg-red-800 text-white border-red-400'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 text-[#d39364]" />
            <span>{toast.text}</span>
          </div>
        )}

        {/* TAB: RESERVAS */}
        {activeTab === 'reservas' && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Reservas Ingresadas</h2>
                <p className="text-sm text-[#5a7666]">
                  Visualiza y gestiona las reservas directas enviadas desde el sitio público.
                </p>
              </div>
              <button
                type="button"
                onClick={() => user && loadWorkspaceData(user)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#2f4137]/20 text-xs uppercase tracking-widest hover:border-[#d39364] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#5a7666] absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={bookingSearch}
                  onChange={(e) => setBookingSearch(e.target.value)}
                  placeholder="Buscar por código, huésped, correo o habitación..."
                  className="w-full bg-white border border-[#2f4137]/20 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:border-[#d39364]"
                />
              </div>
              <select
                value={bookingStatusFilter}
                onChange={(e) => setBookingStatusFilter(e.target.value)}
                className="bg-white border border-[#2f4137]/20 px-4 py-2.5 text-sm focus:outline-none focus:border-[#d39364]"
              >
                <option value="todas">Todos los estados</option>
                <option value="confirmada">Confirmada</option>
                <option value="pendiente">Pendiente</option>
                <option value="completada">Completada</option>
                <option value="cancelada">Cancelada</option>
              </select>
            </div>

            {filteredBookings.length === 0 ? (
              <div className="bg-white border border-[#2f4137]/15 p-12 text-center text-[#5a7666]">
                No hay reservas registradas que coincidan con los filtros.
              </div>
            ) : (
              <div className="bg-white border border-[#2f4137]/15 overflow-x-auto shadow-sm">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#f7eee3] text-xs uppercase tracking-wider text-[#2f4137] border-b border-[#2f4137]/15">
                    <tr>
                      <th className="py-3.5 px-4">Código</th>
                      <th className="py-3.5 px-4">Huésped</th>
                      <th className="py-3.5 px-4">Alojamiento</th>
                      <th className="py-3.5 px-4">Estadía</th>
                      <th className="py-3.5 px-4">Total CLP</th>
                      <th className="py-3.5 px-4">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2f4137]/10">
                    {filteredBookings.map((b) => (
                      <tr key={b.id} className="hover:bg-[#faf7f2]/70">
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#2f4137]">
                          {b.booking_code}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[#2f4137]">{b.guest_name}</div>
                          <div className="text-xs text-[#5a7666]">{b.guest_email}</div>
                          {b.guest_phone && (
                            <div className="text-xs text-[#5a7666]">{b.guest_phone}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium">{b.room_title}</div>
                          <div className="text-xs text-[#5a7666]">
                            {b.adults} adultos{b.children ? `, ${b.children} niños` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs tabular-nums">
                          <div>{b.check_in} → {b.check_out}</div>
                          <div className="text-[#5a7666]">{b.nights} noche(s)</div>
                        </td>
                        <td className="py-3.5 px-4 font-semibold tabular-nums">
                          ${Number(b.total_clp || 0).toLocaleString('es-CL')}
                        </td>
                        <td className="py-3.5 px-4">
                          <select
                            value={(b.status || 'confirmada').toLowerCase()}
                            onChange={(e) => handleBookingStatus(b.id, e.target.value)}
                            className="bg-[#faf7f2] border border-[#2f4137]/20 px-2.5 py-1.5 text-xs uppercase tracking-wider"
                          >
                            <option value="confirmada">Confirmada</option>
                            <option value="pendiente">Pendiente</option>
                            <option value="completada">Completada</option>
                            <option value="cancelada">Cancelada</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB: HABITACIONES (SOLO ADMIN) */}
        {activeTab === 'habitaciones' && isAdmin && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Configuración de Habitaciones</h2>
                <p className="text-sm text-[#5a7666]">
                  Agrega, edita o elimina habitaciones y controla su disponibilidad en el sitio público.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateRoom}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#d39364] hover:bg-[#b57647] text-white text-xs uppercase tracking-widest cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nueva Habitación
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className="bg-white border border-[#2f4137]/15 overflow-hidden flex flex-col justify-between shadow-sm"
                >
                  <div>
                    <div className="h-48 bg-[#2f4137]/10 relative overflow-hidden">
                      <img
                        src={room.images?.[0] || HOTEL_IMAGE_PRESETS[0].url}
                        alt={room.title}
                        className="w-full h-full object-cover"
                      />
                      <span
                        className={`absolute top-3 right-3 px-2.5 py-1 text-[10px] uppercase tracking-widest font-medium ${
                          room.available
                            ? 'bg-[#2f4137] text-white'
                            : 'bg-red-700 text-white'
                        }`}
                      >
                        {room.available ? 'Disponible' : 'Oculta'}
                      </span>
                    </div>
                    <div className="p-5 space-y-2">
                      <span className="text-[11px] uppercase tracking-widest text-[#d39364] font-semibold">
                        {room.category_label} ({room.category})
                      </span>
                      <h3 className="font-serif text-2xl text-[#2f4137]">{room.title}</h3>
                      <p className="text-xs text-[#5a7666] line-clamp-2">{room.short_desc}</p>
                      <div className="pt-2 flex items-center justify-between text-xs text-[#2f4137] border-t border-[#2f4137]/10">
                        <span>Capacidad: {room.max_guests} pers.</span>
                        <span className="font-semibold text-sm tabular-nums">
                          ${Number(room.price_clp).toLocaleString('es-CL')} CLP / noche
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 py-3 bg-[#faf7f2] border-t border-[#2f4137]/10 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEditRoom(room)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#2f4137]/20 bg-white hover:border-[#d39364] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRoom(room)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-red-200 text-red-700 bg-white hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB: TIPOS DE HABITACIÓN (SOLO ADMIN) */}
        {activeTab === 'tipos' && isAdmin && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Tipos de Habitación</h2>
                <p className="text-sm text-[#5a7666]">
                  Administra las categorías disponibles (Suite, Cabañas, Familiar, Premium o nuevas).
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateType}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#d39364] hover:bg-[#b57647] text-white text-xs uppercase tracking-widest cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nuevo Tipo
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {roomTypes.map((rt) => (
                <div
                  key={rt.id}
                  className="bg-white border border-[#2f4137]/15 p-5 flex flex-col justify-between gap-4"
                >
                  <div>
                    <span className="text-[11px] font-mono uppercase tracking-wider text-[#d39364]">
                      #{rt.slug}
                    </span>
                    <h3 className="font-serif text-2xl text-[#2f4137] mt-1">{rt.label}</h3>
                    <p className="text-sm text-[#5a7666] mt-1">
                      {rt.description || 'Sin descripción configurada.'}
                    </p>
                  </div>
                  <div className="flex justify-end gap-2 pt-3 border-t border-[#2f4137]/10">
                    <button
                      type="button"
                      onClick={() => openEditType(rt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#2f4137]/20 hover:border-[#d39364] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteType(rt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Eliminar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* TAB: RECEPCIONISTAS (SOLO ADMIN) */}
        {activeTab === 'recepcionistas' && isAdmin && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Gestión de Recepcionistas</h2>
                <p className="text-sm text-[#5a7666]">
                  Crea, edita o elimina cuentas con perfil Recepcionista.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateRec}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#d39364] hover:bg-[#b57647] text-white text-xs uppercase tracking-widest cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nuevo Recepcionista
              </button>
            </div>

            <div className="bg-white border border-[#2f4137]/15 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7eee3] text-xs uppercase tracking-wider border-b border-[#2f4137]/15">
                  <tr>
                    <th className="py-3.5 px-4">Nombre</th>
                    <th className="py-3.5 px-4">Correo</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2f4137]/10">
                  {receptionists.map((rec) => (
                    <tr key={rec.id}>
                      <td className="py-3.5 px-4 font-medium">{rec.name}</td>
                      <td className="py-3.5 px-4 text-[#5a7666]">{rec.email}</td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2.5 py-1 text-[10px] uppercase tracking-wider ${
                            rec.active !== false
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {rec.active !== false ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditRec(rec)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#2f4137]/20 hover:border-[#d39364] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRec(rec)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Eliminar
                        </button>
                      </td>
                    </tr>
                  ))}
                  {receptionists.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-[#5a7666]">
                        No hay recepcionistas registrados.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB: MI CUENTA (AMBOS PERFILES) */}
        {activeTab === 'cuenta' && (
          <section className="max-w-xl space-y-6">
            <div className="border-b border-[#2f4137]/15 pb-4">
              <h2 className="font-serif text-3xl text-[#2f4137]">Datos de Mi Cuenta</h2>
              <p className="text-sm text-[#5a7666]">
                Consulta tu perfil activo y actualiza tu contraseña de acceso.
              </p>
            </div>

            <div className="bg-white border border-[#2f4137]/15 p-6 space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-[#5a7666]">Nombre:</span>
                <span className="font-medium">{user.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5a7666]">Correo:</span>
                <span className="font-medium">{user.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#5a7666]">Perfil:</span>
                <span className="uppercase text-xs tracking-widest px-2.5 py-0.5 bg-[#f7eee3] text-[#2f4137] font-semibold">
                  {isAdmin ? 'Administrador' : 'Recepcionista'}
                </span>
              </div>
            </div>

            <form
              onSubmit={handleChangePassword}
              className="bg-white border border-[#2f4137]/15 p-6 space-y-4"
            >
              <h3 className="font-serif text-2xl text-[#2f4137]">Cambiar Contraseña</h3>
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">
                  Contraseña Actual
                </label>
                <input
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3.5 py-2 text-sm focus:outline-none focus:border-[#d39364]"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">
                  Nueva Contraseña (mín. 6 caracteres)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3.5 py-2 text-sm focus:outline-none focus:border-[#d39364]"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">
                  Confirmar Nueva Contraseña
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3.5 py-2 text-sm focus:outline-none focus:border-[#d39364]"
                />
              </div>
              <button
                type="submit"
                disabled={pwSaving}
                className="px-6 py-2.5 bg-[#2f4137] hover:bg-[#23322a] text-white text-xs uppercase tracking-widest cursor-pointer disabled:opacity-60"
              >
                {pwSaving ? 'Guardando...' : 'Actualizar Contraseña'}
              </button>
            </form>
          </section>
        )}
      </main>

      {/* MODAL HABITACIÓN */}
      {roomModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <h3 className="font-serif text-2xl text-[#2f4137]">
                {editingRoom ? 'Editar Habitación' : 'Nueva Habitación'}
              </h3>
              <button
                type="button"
                onClick={() => setRoomModalOpen(false)}
                className="p-1 text-[#5a7666] hover:text-[#2f4137] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRoom} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={roomForm.title}
                  onChange={(e) => setRoomForm({ ...roomForm, title: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider mb-1">Tipo *</label>
                  <select
                    value={roomForm.category}
                    onChange={(e) => setRoomForm({ ...roomForm, category: e.target.value })}
                    className="w-full border border-[#2f4137]/20 px-3 py-2"
                  >
                    {roomTypes.map((rt) => (
                      <option key={rt.id} value={rt.slug}>
                        {rt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider mb-1">
                    Capacidad (personas) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    required
                    value={roomForm.maxGuests}
                    onChange={(e) =>
                      setRoomForm({ ...roomForm, maxGuests: Number(e.target.value) })
                    }
                    className="w-full border border-[#2f4137]/20 px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">
                  Valor por Noche (CLP) *
                </label>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  required
                  value={roomForm.priceClp}
                  onChange={(e) => setRoomForm({ ...roomForm, priceClp: Number(e.target.value) })}
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">
                  URL de Imagen *
                </label>
                <input
                  type="url"
                  required
                  value={roomForm.imageUrl}
                  onChange={(e) => setRoomForm({ ...roomForm, imageUrl: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3 py-2 mb-2"
                />
                <div className="flex flex-wrap gap-1.5">
                  {HOTEL_IMAGE_PRESETS.map((p) => (
                    <button
                      key={p.url}
                      type="button"
                      onClick={() => setRoomForm({ ...roomForm, imageUrl: p.url })}
                      className="text-[11px] px-2 py-1 bg-[#faf7f2] border border-[#2f4137]/15 hover:border-[#d39364] cursor-pointer"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">
                  Descripción *
                </label>
                <textarea
                  rows={3}
                  required
                  value={roomForm.shortDesc}
                  onChange={(e) => setRoomForm({ ...roomForm, shortDesc: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={roomForm.available}
                  onChange={(e) => setRoomForm({ ...roomForm, available: e.target.checked })}
                />
                <span className="text-xs uppercase tracking-wider">
                  Disponible en el sitio público
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#2f4137]/15">
                <button
                  type="button"
                  onClick={() => setRoomModalOpen(false)}
                  className="px-4 py-2 text-xs uppercase tracking-wider border border-[#2f4137]/20 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs uppercase tracking-wider bg-[#2f4137] text-white cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL TIPO DE HABITACIÓN */}
      {typeModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md p-6 space-y-4 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <h3 className="font-serif text-2xl text-[#2f4137]">
                {editingType ? 'Editar Tipo de Habitación' : 'Nuevo Tipo de Habitación'}
              </h3>
              <button
                type="button"
                onClick={() => setTypeModalOpen(false)}
                className="p-1 text-[#5a7666] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveType} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={typeForm.label}
                  onChange={(e) => setTypeForm({ ...typeForm, label: e.target.value })}
                  placeholder="Ej: Glamping de Lujo"
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>
              {!editingType && (
                <div>
                  <label className="block text-xs uppercase tracking-wider mb-1">
                    Identificador (slug, opcional)
                  </label>
                  <input
                    type="text"
                    value={typeForm.slug}
                    onChange={(e) => setTypeForm({ ...typeForm, slug: e.target.value })}
                    placeholder="ej: glamping"
                    className="w-full border border-[#2f4137]/20 px-3 py-2"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">Descripción</label>
                <textarea
                  rows={2}
                  value={typeForm.description}
                  onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#2f4137]/15">
                <button
                  type="button"
                  onClick={() => setTypeModalOpen(false)}
                  className="px-4 py-2 text-xs uppercase tracking-wider border border-[#2f4137]/20 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs uppercase tracking-wider bg-[#2f4137] text-white cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL RECEPCIONISTA */}
      {recModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md p-6 space-y-4 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <h3 className="font-serif text-2xl text-[#2f4137]">
                {editingRec ? 'Editar Recepcionista' : 'Nuevo Recepcionista'}
              </h3>
              <button
                type="button"
                onClick={() => setRecModalOpen(false)}
                className="p-1 text-[#5a7666] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveRec} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={recForm.name}
                  onChange={(e) => setRecForm({ ...recForm, name: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">Correo *</label>
                <input
                  type="email"
                  required
                  value={recForm.email}
                  onChange={(e) => setRecForm({ ...recForm, email: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">
                  {editingRec ? 'Nueva Contraseña (dejar vacío para mantener)' : 'Contraseña *'}
                </label>
                <input
                  type="password"
                  required={!editingRec}
                  minLength={6}
                  value={recForm.password}
                  onChange={(e) => setRecForm({ ...recForm, password: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>
              {editingRec && (
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recForm.active}
                    onChange={(e) => setRecForm({ ...recForm, active: e.target.checked })}
                  />
                  <span className="text-xs uppercase tracking-wider">Cuenta activa</span>
                </label>
              )}
              <div className="flex justify-end gap-2 pt-3 border-t border-[#2f4137]/15">
                <button
                  type="button"
                  onClick={() => setRecModalOpen(false)}
                  className="px-4 py-2 text-xs uppercase tracking-wider border border-[#2f4137]/20 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs uppercase tracking-wider bg-[#2f4137] text-white cursor-pointer"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
