import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BedDouble,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Coffee,
  DoorOpen,
  Edit3,
  KeyRound,
  Layers,
  LogOut,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  AdminUser,
  BookingChargeItem,
  BookingItem,
  PrivacyRequestItem,
  RoomItem,
  RoomTypeItem,
  RoomUnitItem,
  ServiceCatalogItem,
} from './types';
import { optimizeImageFile } from './utils/imageOptimizer';

type TabKey =
  | 'reservas'
  | 'recepcion'
  | 'dashboard'
  | 'privacidad'
  | 'habitaciones'
  | 'tipos'
  | 'servicios'
  | 'recepcionistas'
  | 'cuenta';

interface DashboardData {
  guestsReceived: { today: number; week: number; month: number };
  statusCounts: {
    confirmada: number;
    pendiente: number;
    hospedado: number;
    completada: number;
    cancelada: number;
  };
  availableByType: {
    slug: string;
    label: string;
    totalUnits: number;
    occupiedUnits: number;
    availableUnits: number;
  }[];
  availableByRoom: {
    id: string;
    title: string;
    categoryLabel: string;
    totalUnits: number;
    occupiedUnits: number;
    availableUnits: number;
    availableUnitNumbers: string[];
  }[];
  rooms: { id: string; title: string; price_clp: number; category_label: string }[];
}

function groupByKey<T>(list: T[], getKey: (item: T) => string): [string, T[]][] {
  const map = new Map<string, T[]>();
  for (const item of list) {
    const key = getKey(item);
    const arr = map.get(key) || [];
    arr.push(item);
    map.set(key, arr);
  }
  return Array.from(map.entries());
}

function groupByRoom(list: BookingItem[]): [string, BookingItem[]][] {
  return groupByKey(list, (item) => item.room_title || 'Sin habitación');
}

const DEFAULT_FALLBACK_IMAGE = 'https://prototipo-hoteles.vercel.app/images/about_cabin_interior.jpg';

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
  const [activeTab, setActiveTab] = useState<TabKey>('habitaciones');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Shared Data
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [privacyRequests, setPrivacyRequests] = useState<PrivacyRequestItem[]>([]);
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomTypeItem[]>([]);
  const [services, setServices] = useState<ServiceCatalogItem[]>([]);
  const [receptionists, setReceptionists] = useState<AdminUser[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Receptionist state
  const [deskSubTab, setDeskSubTab] = useState<'llegadas' | 'hospedados' | 'completadas'>('llegadas');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('todas');
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [selectedDashboardRoom, setSelectedDashboardRoom] = useState<
    DashboardData['availableByRoom'][number] | null
  >(null);
  const [expandedDashboardCategories, setExpandedDashboardCategories] = useState<
    Record<string, boolean>
  >({});

  // Edit booking modal
  const [editingBooking, setEditingBooking] = useState<BookingItem | null>(null);
  const [editBookingForm, setEditBookingForm] = useState({
    guestName: '',
    guestEmail: '',
    guestPhone: '',
    roomId: '',
    checkIn: '',
    checkOut: '',
  });

  // Check-in modal
  const [checkInBooking, setCheckInBooking] = useState<BookingItem | null>(null);
  const [availableUnits, setAvailableUnits] = useState<RoomUnitItem[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState('');
  const [unitsLoading, setUnitsLoading] = useState(false);

  // Check-out modal
  const [checkOutBooking, setCheckOutBooking] = useState<BookingItem | null>(null);
  const [checkOutLoading, setCheckOutLoading] = useState(false);

  // Folio modal
  const [folioBooking, setFolioBooking] = useState<BookingItem | null>(null);
  const [folioCharges, setFolioCharges] = useState<BookingChargeItem[]>([]);
  const [folioServices, setFolioServices] = useState<ServiceCatalogItem[]>([]);
  const [folioTotals, setFolioTotals] = useState({ chargesTotalClp: 0, grandTotalClp: 0 });
  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [chargeQty, setChargeQty] = useState(1);

  // Admin: Room Modal & Desktop Image Upload
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<RoomItem | null>(null);
  const [roomForm, setRoomForm] = useState({
    title: '',
    category: 'suite',
    maxGuests: 2,
    priceClp: 240000,
    shortDesc: '',
    imageUrl: '',
    available: true,
    initialUnits: 2,
    startNumber: 201,
  });
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadStats, setUploadStats] = useState('');

  // Admin: Units Modal
  const [unitsModalRoom, setUnitsModalRoom] = useState<RoomItem | null>(null);
  const [bulkUnitsCount, setBulkUnitsCount] = useState(2);
  const [bulkStartNumber, setBulkStartNumber] = useState(101);
  const [singleUnitNumber, setSingleUnitNumber] = useState('');

  // Admin: Room Type Modal
  const [typeModalOpen, setTypeModalOpen] = useState(false);
  const [editingType, setEditingType] = useState<RoomTypeItem | null>(null);
  const [typeForm, setTypeForm] = useState({ label: '', slug: '', description: '' });

  // Admin: Service Catalog Modal
  const [serviceModalOpen, setServiceModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceCatalogItem | null>(null);
  const [serviceForm, setServiceForm] = useState({
    name: '',
    category: 'comida',
    priceClp: 15000,
    active: true,
  });

  // Admin: Receptionists Modal
  const [recModalOpen, setRecModalOpen] = useState(false);
  const [editingRec, setEditingRec] = useState<AdminUser | null>(null);
  const [recForm, setRecForm] = useState({ name: '', email: '', password: '', active: true });

  // Account Password
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    apiFetch<{ user: AdminUser }>('/api/auth/me')
      .then((d) => {
        setUser(d.user);
        setActiveTab(d.user.role === 'admin' ? 'tipos' : 'reservas');
      })
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  const loadWorkspaceData = async (currentUser: AdminUser) => {
    setLoadingData(true);
    try {
      if (currentUser.role === 'admin') {
        const [roomsRes, typesRes, srvRes, recsRes] = await Promise.all([
          apiFetch<{ rooms: RoomItem[] }>('/api/rooms'),
          apiFetch<{ roomTypes: RoomTypeItem[] }>('/api/room-types'),
          apiFetch<{ services: ServiceCatalogItem[] }>('/api/services'),
          apiFetch<{ receptionists: AdminUser[] }>('/api/receptionists'),
        ]);
        setRooms(roomsRes.rooms);
        setRoomTypes(typesRes.roomTypes);
        setServices(srvRes.services);
        setReceptionists(recsRes.receptionists);
      } else {
        const [bookingsRes, dashRes, privRes] = await Promise.all([
          apiFetch<{ bookings: BookingItem[] }>('/api/bookings'),
          apiFetch<DashboardData>('/api/dashboard'),
          apiFetch<{ requests: PrivacyRequestItem[] }>('/api/privacy-requests').catch(() => ({
            requests: [],
          })),
        ]);
        setBookings(bookingsRes.bookings);
        setDashboardData(dashRes);
        setPrivacyRequests(privRes.requests);
      }
    } catch (err: any) {
      showToast('err', err.message || 'Error al cargar datos');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (user) {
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
      setActiveTab(data.user.role === 'admin' ? 'tipos' : 'reservas');
    } catch (err: any) {
      setLoginError(err.message || 'No se pudo iniciar sesión');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleResolvePrivacyRequest = async (
    id: string,
    status: 'completada' | 'rechazada'
  ) => {
    try {
      await apiFetch(`/api/privacy-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast('ok', `Solicitud marcada como ${status}`);
      if (user) await loadWorkspaceData(user);
    } catch (err: any) {
      showToast('err', err.message || 'No se pudo actualizar la solicitud');
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => null);
    setUser(null);
    setBookings([]);
    setRooms([]);
    setRoomTypes([]);
    setServices([]);
    setReceptionists([]);
  };

  // --- RECEPTIONIST: ARRIVALS, CHECK-IN, FOLIO & CHECK-OUT ---
  const arrivalsBookings = useMemo(
    () => bookings.filter((b) => ['confirmada', 'pendiente'].includes((b.status || '').toLowerCase())),
    [bookings]
  );
  const inHouseBookings = useMemo(
    () => bookings.filter((b) => (b.status || '').toLowerCase() === 'hospedado'),
    [bookings]
  );
  const completedBookings = useMemo(
    () => bookings.filter((b) => (b.status || '').toLowerCase() === 'completada'),
    [bookings]
  );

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
        b.room_title.toLowerCase().includes(q) ||
        (b.unit_number || '').toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [bookings, bookingSearch, bookingStatusFilter]);

  const openCheckInModal = async (booking: BookingItem) => {
    setCheckInBooking(booking);
    setUnitsLoading(true);
    setSelectedUnitId('');
    try {
      const res = await apiFetch<{ units: RoomUnitItem[] }>(
        `/api/bookings/${booking.id}/available-units`
      );
      setAvailableUnits(res.units);
      if (res.units[0]) setSelectedUnitId(res.units[0].id);
    } catch (err: any) {
      showToast('err', err.message);
    } finally {
      setUnitsLoading(false);
    }
  };

  const handleConfirmCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkInBooking || !selectedUnitId) return;
    try {
      const res = await apiFetch<{ booking: BookingItem }>(
        `/api/bookings/${checkInBooking.id}/checkin`,
        {
          method: 'POST',
          body: JSON.stringify({ unitId: selectedUnitId }),
        }
      );
      setBookings((prev) => prev.map((b) => (b.id === checkInBooking.id ? res.booking : b)));
      setCheckInBooking(null);
      setDeskSubTab('hospedados');
      showToast('ok', `Check-in realizado en habitación N° ${res.booking.unit_number}`);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const openFolioModal = async (booking: BookingItem) => {
    setFolioBooking(booking);
    try {
      const res = await apiFetch<{
        booking: BookingItem;
        charges: BookingChargeItem[];
        services: ServiceCatalogItem[];
        chargesTotalClp: number;
        grandTotalClp: number;
      }>(`/api/bookings/${booking.id}/folio`);
      setFolioCharges(res.charges);
      setFolioServices(res.services);
      setFolioTotals({
        chargesTotalClp: res.chargesTotalClp,
        grandTotalClp: res.grandTotalClp,
      });
      setSelectedServiceId(res.services[0]?.id || '');
      setChargeQty(1);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleAddCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folioBooking || !selectedServiceId) return;
    try {
      await apiFetch(`/api/bookings/${folioBooking.id}/charges`, {
        method: 'POST',
        body: JSON.stringify({ serviceId: selectedServiceId, quantity: chargeQty }),
      });
      await openFolioModal(folioBooking);
      if (user) loadWorkspaceData(user);
      showToast('ok', 'Consumo registrado en el folio');
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleDeleteCharge = async (chargeId: string) => {
    if (!folioBooking) return;
    try {
      await apiFetch(`/api/bookings/${folioBooking.id}/charges/${chargeId}`, {
        method: 'DELETE',
      });
      await openFolioModal(folioBooking);
      if (user) loadWorkspaceData(user);
      showToast('ok', 'Consumo eliminado');
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleSaveBookingEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    try {
      const res = await apiFetch<{ booking: BookingItem }>(`/api/bookings/${editingBooking.id}`, {
        method: 'PUT',
        body: JSON.stringify(editBookingForm),
      });
      setBookings((prev) => prev.map((b) => (b.id === editingBooking.id ? res.booking : b)));
      setEditingBooking(null);
      if (user) loadWorkspaceData(user);
      showToast('ok', `Reserva ${res.booking.booking_code} actualizada`);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const confirmCheckOut = async () => {
    if (!checkOutBooking) return;
    setCheckOutLoading(true);
    try {
      const res = await apiFetch<{ booking: BookingItem }>(
        `/api/bookings/${checkOutBooking.id}/checkout`,
        { method: 'POST' }
      );
      setBookings((prev) => prev.map((b) => (b.id === checkOutBooking.id ? res.booking : b)));
      const unitNum = checkOutBooking.unit_number;
      setCheckOutBooking(null);
      setFolioBooking(null);
      if (user) loadWorkspaceData(user);
      showToast('ok', `Check-out completado. Habitación ${unitNum || ''} liberada.`);
    } catch (err: any) {
      showToast('err', err.message);
    } finally {
      setCheckOutLoading(false);
    }
  };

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

  // --- ADMIN: DESKTOP IMAGE UPLOAD + ROOMS CRUD ---
  const handleDesktopImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setUploadStats('');
    try {
      const optimized = await optimizeImageFile(file, 1400, 0.82);
      const res = await apiFetch<{ url: string }>('/api/upload', {
        method: 'POST',
        body: JSON.stringify({
          filename: file.name,
          contentType: optimized.contentType,
          dataBase64: optimized.dataBase64,
        }),
      });
      setRoomForm((prev) => ({ ...prev, imageUrl: res.url }));
      const origKb = Math.round(optimized.originalBytes / 1024);
      const optKb = Math.round(optimized.optimizedBytes / 1024);
      setUploadStats(`Optimizada: ${origKb} KB → ${optKb} KB (${optimized.contentType.split('/')[1].toUpperCase()})`);
      showToast('ok', 'Imagen optimizada y subida correctamente');
    } catch (err: any) {
      showToast('err', err.message || 'Error al subir imagen');
    } finally {
      setUploadingImage(false);
    }
  };

  const openCreateRoom = () => {
    setEditingRoom(null);
    setUploadStats('');
    setRoomForm({
      title: '',
      category: roomTypes[0]?.slug || 'suite',
      maxGuests: 2,
      priceClp: 220000,
      shortDesc: '',
      imageUrl: '',
      available: true,
      initialUnits: 2,
      startNumber: 201,
    });
    setRoomModalOpen(true);
  };

  const openEditRoom = (room: RoomItem) => {
    setEditingRoom(room);
    setUploadStats('');
    setRoomForm({
      title: room.title,
      category: room.category,
      maxGuests: room.max_guests,
      priceClp: room.price_clp,
      shortDesc: room.short_desc,
      imageUrl: room.images?.[0] || DEFAULT_FALLBACK_IMAGE,
      available: room.available,
      initialUnits: room.units?.length || 0,
      startNumber: 101,
    });
    setRoomModalOpen(true);
  };

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomForm.imageUrl) {
      showToast('err', 'Debes cargar una imagen desde tu computador');
      return;
    }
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
        showToast('ok', 'Habitación creada con sus unidades');
      }
      setRoomModalOpen(false);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleDeleteRoom = async (room: RoomItem) => {
    if (!window.confirm(`¿Eliminar la habitación "${room.title}" y todas sus unidades?`)) return;
    try {
      await apiFetch(`/api/rooms/${room.id}`, { method: 'DELETE' });
      setRooms((prev) => prev.filter((r) => r.id !== room.id));
      showToast('ok', 'Habitación eliminada');
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  // --- ADMIN: PHYSICAL UNITS ---
  const openUnitsModal = (room: RoomItem) => {
    setUnitsModalRoom(room);
    setBulkUnitsCount(2);
    setBulkStartNumber(101);
    setSingleUnitNumber('');
  };

  const syncRoomUnits = (roomId: string, units: RoomUnitItem[]) => {
    setRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, units } : r)));
    setUnitsModalRoom((prev) => (prev && prev.id === roomId ? { ...prev, units } : prev));
  };

  const handleBulkAddUnits = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitsModalRoom) return;
    try {
      const res = await apiFetch<{ units: RoomUnitItem[] }>(
        `/api/rooms/${unitsModalRoom.id}/units/bulk`,
        {
          method: 'POST',
          body: JSON.stringify({ count: bulkUnitsCount, startNumber: bulkStartNumber }),
        }
      );
      syncRoomUnits(unitsModalRoom.id, res.units);
      showToast('ok', 'Unidades generadas');
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleAddSingleUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitsModalRoom || !singleUnitNumber.trim()) return;
    try {
      const res = await apiFetch<{ unit: RoomUnitItem }>(
        `/api/rooms/${unitsModalRoom.id}/units`,
        {
          method: 'POST',
          body: JSON.stringify({ unitNumber: singleUnitNumber }),
        }
      );
      const next = [...(unitsModalRoom.units || []), res.unit];
      syncRoomUnits(unitsModalRoom.id, next);
      setSingleUnitNumber('');
      showToast('ok', `Habitación ${res.unit.unit_number} agregada`);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleToggleUnitStatus = async (unit: RoomUnitItem) => {
    if (!unitsModalRoom) return;
    const nextStatus = unit.status === 'activa' ? 'fuera_servicio' : 'activa';
    try {
      const res = await apiFetch<{ unit: RoomUnitItem }>(`/api/units/${unit.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      const next = (unitsModalRoom.units || []).map((u) => (u.id === unit.id ? res.unit : u));
      syncRoomUnits(unitsModalRoom.id, next);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleDeleteUnit = async (unit: RoomUnitItem) => {
    if (!unitsModalRoom) return;
    try {
      await apiFetch(`/api/units/${unit.id}`, { method: 'DELETE' });
      const next = (unitsModalRoom.units || []).filter((u) => u.id !== unit.id);
      syncRoomUnits(unitsModalRoom.id, next);
      showToast('ok', `Unidad ${unit.unit_number} eliminada`);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  // --- ADMIN: ROOM TYPES ---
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

  // --- ADMIN: SERVICES CATALOG ---
  const openCreateService = () => {
    setEditingService(null);
    setServiceForm({ name: '', category: 'comida', priceClp: 15000, active: true });
    setServiceModalOpen(true);
  };

  const openEditService = (srv: ServiceCatalogItem) => {
    setEditingService(srv);
    setServiceForm({
      name: srv.name,
      category: srv.category,
      priceClp: srv.price_clp,
      active: srv.active,
    });
    setServiceModalOpen(true);
  };

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingService) {
        const res = await apiFetch<{ service: ServiceCatalogItem }>(
          `/api/services/${editingService.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(serviceForm),
          }
        );
        setServices((prev) => prev.map((s) => (s.id === editingService.id ? res.service : s)));
        showToast('ok', 'Servicio actualizado');
      } else {
        const res = await apiFetch<{ service: ServiceCatalogItem }>('/api/services', {
          method: 'POST',
          body: JSON.stringify(serviceForm),
        });
        setServices((prev) => [...prev, res.service]);
        showToast('ok', 'Servicio agregado al catálogo');
      }
      setServiceModalOpen(false);
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  const handleDeleteService = async (srv: ServiceCatalogItem) => {
    if (!window.confirm(`¿Eliminar el servicio "${srv.name}"?`)) return;
    try {
      await apiFetch(`/api/services/${srv.id}`, { method: 'DELETE' });
      setServices((prev) => prev.filter((s) => s.id !== srv.id));
      showToast('ok', 'Servicio eliminado');
    } catch (err: any) {
      showToast('err', err.message);
    }
  };

  // --- ADMIN: RECEPTIONISTS ---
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
        const res = await apiFetch<{ receptionist: AdminUser }>(
          `/api/receptionists/${editingRec.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(recForm),
          }
        );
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

            <p className="text-[11px] text-[#5a7666] leading-relaxed border-t border-[#2f4137]/10 pt-3">
              Acceso restringido a personal autorizado. Toda consulta y modificación de datos personales queda registrada (Ley N° 19.628 y Ley N° 21.719).
            </p>
          </form>
        </div>
      </div>
    );
  }

  const isAdmin = user.role === 'admin';
  const navItems: {
    key: TabKey;
    label: string;
    icon: React.ReactNode;
    role: 'admin' | 'receptionist' | 'both';
  }[] = [
    { key: 'reservas', label: 'Todas las Reservas', icon: <CalendarCheck className="w-4 h-4 shrink-0" />, role: 'receptionist' },
    { key: 'recepcion', label: 'Llegadas y Huéspedes', icon: <DoorOpen className="w-4 h-4 shrink-0" />, role: 'receptionist' },
    { key: 'tipos', label: 'Categoría de Habitaciones', icon: <Layers className="w-4 h-4 shrink-0" />, role: 'admin' },
    { key: 'habitaciones', label: 'Habitaciones', icon: <BedDouble className="w-4 h-4 shrink-0" />, role: 'admin' },
    { key: 'servicios', label: 'Catálogo Servicios', icon: <Coffee className="w-4 h-4 shrink-0" />, role: 'admin' },
    { key: 'recepcionistas', label: 'Recepcionistas', icon: <Users className="w-4 h-4 shrink-0" />, role: 'admin' },
    { key: 'cuenta', label: 'Mi Cuenta', icon: <KeyRound className="w-4 h-4 shrink-0" />, role: 'both' },
    { key: 'dashboard', label: 'Dashboard', icon: <BarChart3 className="w-4 h-4 shrink-0" />, role: 'receptionist' },
    { key: 'privacidad', label: 'Privacidad (ARCOPB)', icon: <ShieldCheck className="w-4 h-4 shrink-0" />, role: 'receptionist' },
  ];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#faf7f2] text-[#2f4137]">
      <aside className="w-full lg:w-72 bg-[#2f4137] text-white flex flex-col justify-between shrink-0 border-r border-[#d39364]/25">
        <div>
          <div className="p-6 border-b border-[#faf7f2]/15">
            <span className="text-[10px] uppercase tracking-[0.26em] text-[#d39364] block">
              Nativa Hotel Boutique
            </span>
            <h1 className="font-serif text-2xl text-white mt-0.5">Gestión Hotelera</h1>
          </div>

          <nav className="p-4 space-y-1.5">
            {navItems
              .filter((item) => item.role === 'both' || item.role === user.role)
              .map((item) => {
                const active = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 text-[13px] text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#d39364] text-white font-medium'
                        : 'text-[#faf7f2]/80 hover:bg-[#faf7f2]/10'
                    }`}
                  >
                    {item.icon}
                    <span className="whitespace-nowrap">{item.label}</span>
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

        {/* RECEPCIONISTA: LLEGADAS, CHECK-IN, HOSPEDADOS & CONSUMOS */}
        {activeTab === 'recepcion' && !isAdmin && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Llegadas, Check-In y Estadías</h2>
                <p className="text-sm text-[#5a7666]">
                  Asigna el número de habitación al llegar y registra consumos en el folio del huésped.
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

            <div className="flex flex-wrap gap-2 border-b border-[#2f4137]/15 pb-3">
              {[
                { key: 'llegadas' as const, label: `Por Llegar (${arrivalsBookings.length})` },
                { key: 'hospedados' as const, label: `Hospedados (${inHouseBookings.length})` },
                { key: 'completadas' as const, label: `Check-Out Completado (${completedBookings.length})` },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setDeskSubTab(t.key)}
                  className={`px-4 py-2 text-xs uppercase tracking-widest border cursor-pointer transition-colors ${
                    deskSubTab === t.key
                      ? 'bg-[#2f4137] text-white border-[#2f4137]'
                      : 'bg-white text-[#2f4137] border-[#2f4137]/20 hover:border-[#d39364]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {deskSubTab === 'llegadas' && (
              <div className="space-y-8">
                {groupByRoom(arrivalsBookings).map(([roomName, list]) => (
                  <div key={roomName} className="space-y-3">
                    <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-2">
                      <h3 className="font-serif text-2xl text-[#2f4137]">{roomName}</h3>
                      <span className="text-xs uppercase tracking-widest px-2.5 py-1 bg-[#f7eee3] text-[#2f4137] font-medium">
                        {list.length} {list.length === 1 ? 'llegada' : 'llegadas'}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {list.map((b) => (
                        <div
                          key={b.id}
                          className="w-full bg-white border border-[#2f4137]/15 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm"
                        >
                          <div className="space-y-1.5 flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="font-mono text-xs font-semibold text-[#d39364]">
                                {b.booking_code}
                              </span>
                              <span className="px-2.5 py-0.5 text-[10px] uppercase tracking-widest bg-[#f7eee3] text-[#2f4137]">
                                {b.status}
                              </span>
                            </div>
                            <h4 className="font-serif text-2xl text-[#2f4137]">{b.guest_name}</h4>
                            <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#5a7666]">
                              <span>
                                <strong>Estadía:</strong> {b.check_in} → {b.check_out} ({b.nights} noches)
                              </span>
                              <span>
                                <strong>Huéspedes:</strong> {b.guests}
                              </span>
                              <span>
                                <strong>Contacto:</strong> {b.guest_email}
                                {b.guest_phone ? ` · ${b.guest_phone}` : ''}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#2f4137]/10 shrink-0">
                            <span className="font-semibold text-base tabular-nums text-[#2f4137]">
                              ${Number(b.total_clp || 0).toLocaleString('es-CL')} CLP
                            </span>
                            <button
                              type="button"
                              onClick={() => openCheckInModal(b)}
                              className="inline-flex items-center gap-2 px-4 py-2 bg-[#d39364] hover:bg-[#b57647] text-white text-xs uppercase tracking-widest cursor-pointer"
                            >
                              <DoorOpen className="w-4 h-4" />
                              Hacer Check-In
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
                {arrivalsBookings.length === 0 && (
                  <div className="bg-white border border-[#2f4137]/15 p-10 text-center text-[#5a7666]">
                    No hay reservas pendientes de llegada.
                  </div>
                )}
              </div>
            )}

            {deskSubTab === 'hospedados' && (
              <div className="space-y-8">
                {groupByRoom(inHouseBookings).map(([roomName, list]) => (
                  <div key={roomName} className="space-y-3">
                    <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-2">
                      <h3 className="font-serif text-2xl text-[#2f4137]">{roomName}</h3>
                      <span className="text-xs uppercase tracking-widest px-2.5 py-1 bg-[#2f4137] text-white font-medium">
                        {list.length} {list.length === 1 ? 'hospedado' : 'hospedados'}
                      </span>
                    </div>
                    <div className="space-y-3">
                      {list.map((b) => {
                        const totalStayPlusCharges =
                          Number(b.total_clp || 0) + Number(b.charges_total_clp || 0);
                        return (
                          <div
                            key={b.id}
                            className="w-full bg-white border border-[#2f4137]/15 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm"
                          >
                            <div className="space-y-1.5 flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <span className="px-3 py-1 bg-[#2f4137] text-white text-xs font-semibold tracking-wider">
                                  Habitación N° {b.unit_number || '—'}
                                </span>
                                <span className="font-mono text-xs text-[#5a7666]">
                                  {b.booking_code}
                                </span>
                              </div>
                              <h4 className="font-serif text-2xl text-[#2f4137]">{b.guest_name}</h4>
                              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-[#5a7666]">
                                <span>
                                  <strong>Check-Out:</strong> {b.check_out}
                                </span>
                                <span>
                                  <strong>Estadía base:</strong> $
                                  {Number(b.total_clp || 0).toLocaleString('es-CL')} CLP
                                </span>
                                <span className="text-[#d39364] font-medium">
                                  <strong>Consumos:</strong> $
                                  {Number(b.charges_total_clp || 0).toLocaleString('es-CL')} CLP
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-[#2f4137]/10 shrink-0">
                              <span className="font-semibold text-base tabular-nums text-[#2f4137]">
                                Total: ${totalStayPlusCharges.toLocaleString('es-CL')} CLP
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => openFolioModal(b)}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2f4137] text-white text-xs uppercase tracking-widest cursor-pointer"
                                >
                                  <Receipt className="w-3.5 h-3.5" />
                                  Folio / Consumos
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setCheckOutBooking(b)}
                                  className="inline-flex items-center gap-1.5 px-4 py-2 border border-[#2f4137]/30 hover:border-[#d39364] text-xs uppercase tracking-widest cursor-pointer"
                                >
                                  Check-Out
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
                {inHouseBookings.length === 0 && (
                  <div className="bg-white border border-[#2f4137]/15 p-10 text-center text-[#5a7666]">
                    No hay huéspedes hospedados en este momento.
                  </div>
                )}
              </div>
            )}

            {deskSubTab === 'completadas' && (
              <div className="bg-white border border-[#2f4137]/15 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#f7eee3] text-xs uppercase tracking-wider border-b border-[#2f4137]/15">
                    <tr>
                      <th className="py-3 px-4">Código</th>
                      <th className="py-3 px-4">Huésped</th>
                      <th className="py-3 px-4">Habitación</th>
                      <th className="py-3 px-4">Estadía</th>
                      <th className="py-3 px-4">Total Final CLP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2f4137]/10">
                    {completedBookings.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 px-4 font-mono text-xs">{b.booking_code}</td>
                        <td className="py-3 px-4 font-medium">{b.guest_name}</td>
                        <td className="py-3 px-4">
                          {b.room_title} {b.unit_number ? `(N° ${b.unit_number})` : ''}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {b.check_in} → {b.check_out}
                        </td>
                        <td className="py-3 px-4 font-semibold tabular-nums">
                          ${(Number(b.total_clp || 0) + Number(b.charges_total_clp || 0)).toLocaleString('es-CL')}
                        </td>
                      </tr>
                    ))}
                    {completedBookings.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[#5a7666]">
                          Aún no hay check-outs completados.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* RECEPCIONISTA: TODAS LAS RESERVAS */}
        {activeTab === 'reservas' && !isAdmin && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Todas las Reservas</h2>
                <p className="text-sm text-[#5a7666]">
                  Historial completo de reservas ingresadas desde el sitio web.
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
                  placeholder="Buscar por código, huésped, N° habitación..."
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
                <option value="hospedado">Hospedado</option>
                <option value="completada">Completada</option>
                <option value="cancelada">Cancelada</option>
              </select>
            </div>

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
                    <th className="py-3.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2f4137]/10">
                  {filteredBookings.map((b) => {
                    const st = (b.status || 'confirmada').toLowerCase();
                    const isPrivacyLocked = Boolean(b.processing_blocked || b.anonymized_at);
                    const isLockedState = st === 'hospedado' || st === 'completada' || isPrivacyLocked;
                    return (
                      <tr key={b.id} className="hover:bg-[#faf7f2]/70">
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold">
                          <div>{b.booking_code}</div>
                          {b.anonymized_at ? (
                            <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] uppercase bg-stone-200 text-stone-700 font-sans">
                              Anonimizado
                            </span>
                          ) : b.processing_blocked ? (
                            <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] uppercase bg-amber-100 text-amber-800 font-sans">
                              Bloqueado ARCOPB
                            </span>
                          ) : null}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium">{b.guest_name}</div>
                          <div className="text-xs text-[#5a7666]">{b.guest_email}</div>
                          {b.guest_phone && (
                            <div className="text-xs text-[#5a7666]">{b.guest_phone}</div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium">{b.room_title}</div>
                          {b.unit_number && (
                            <span className="text-xs text-[#d39364] font-semibold">
                              Hab. N° {b.unit_number}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-xs tabular-nums">
                          <div>{b.check_in} → {b.check_out}</div>
                          <div className="text-[#5a7666]">{b.nights} noche(s)</div>
                        </td>
                        <td className="py-3.5 px-4 font-semibold tabular-nums">
                          ${(Number(b.total_clp || 0) + Number(b.charges_total_clp || 0)).toLocaleString('es-CL')}
                        </td>
                        <td className="py-3.5 px-4">
                          {isLockedState ? (
                            <span className="inline-block px-2.5 py-1 text-xs uppercase tracking-wider bg-[#f7eee3] text-[#2f4137] font-medium">
                              {st}
                            </span>
                          ) : (
                            <select
                              value={st}
                              onChange={(e) => handleBookingStatus(b.id, e.target.value)}
                              className="bg-[#faf7f2] border border-[#2f4137]/20 px-2.5 py-1.5 text-xs uppercase tracking-wider"
                            >
                              <option value="confirmada">Confirmada</option>
                              <option value="pendiente">Pendiente</option>
                              <option value="cancelada">Cancelada</option>
                            </select>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            type="button"
                            disabled={isPrivacyLocked}
                            title={
                              isPrivacyLocked
                                ? 'Reserva bloqueada o anonimizada por privacidad'
                                : 'Editar reserva'
                            }
                            onClick={() => {
                              setEditingBooking(b);
                              setEditBookingForm({
                                guestName: b.guest_name,
                                guestEmail: b.guest_email,
                                guestPhone: b.guest_phone || '',
                                roomId: b.room_id,
                                checkIn: b.check_in,
                                checkOut: b.check_out,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#2f4137]/20 bg-white hover:border-[#d39364] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Editar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredBookings.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[#5a7666]">
                        No hay reservas que coincidan con el filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* RECEPCIONISTA: DASHBOARD */}
        {activeTab === 'dashboard' && !isAdmin && (
          <section className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Dashboard Operativo</h2>
                <p className="text-sm text-[#5a7666]">
                  Resumen en tiempo real de huéspedes recibidos, disponibilidad y estado de reservas.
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

            {/* Huéspedes recibidos */}
            <div className="space-y-3">
              <h3 className="text-xs uppercase tracking-[0.2em] text-[#d39364] font-semibold">
                Huéspedes Recibidos (Check-In)
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div className="bg-white border border-[#2f4137]/15 p-6 shadow-sm">
                  <span className="text-xs uppercase tracking-wider text-[#5a7666] block">
                    Día Actual (Hoy)
                  </span>
                  <span className="font-serif text-4xl text-[#2f4137] mt-2 block tabular-nums">
                    {dashboardData?.guestsReceived.today ?? 0}
                  </span>
                </div>
                <div className="bg-white border border-[#2f4137]/15 p-6 shadow-sm">
                  <span className="text-xs uppercase tracking-wider text-[#5a7666] block">
                    Semana Actual
                  </span>
                  <span className="font-serif text-4xl text-[#2f4137] mt-2 block tabular-nums">
                    {dashboardData?.guestsReceived.week ?? 0}
                  </span>
                </div>
                <div className="bg-white border border-[#2f4137]/15 p-6 shadow-sm">
                  <span className="text-xs uppercase tracking-wider text-[#5a7666] block">
                    Mes Actual
                  </span>
                  <span className="font-serif text-4xl text-[#2f4137] mt-2 block tabular-nums">
                    {dashboardData?.guestsReceived.month ?? 0}
                  </span>
                </div>
              </div>
            </div>

            {/* Habitaciones disponibles por habitación/modelo */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs uppercase tracking-[0.2em] text-[#d39364] font-semibold">
                  Habitaciones Disponibles por Alojamiento (haz clic para ver los N°)
                </h3>
              </div>
              <div className="space-y-3">
                {groupByKey(
                  dashboardData?.availableByRoom || [],
                  (r) => r.categoryLabel || 'Sin categoría',
                ).map(([categoryName, categoryRooms]) => {
                  const catAvailable = categoryRooms.reduce((sum, r) => sum + r.availableUnits, 0);
                  const catTotal = categoryRooms.reduce((sum, r) => sum + r.totalUnits, 0);
                  const isOpen = !!expandedDashboardCategories[categoryName];
                  return (
                    <div
                      key={categoryName}
                      className="bg-white border border-[#2f4137]/15 shadow-sm"
                    >
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setExpandedDashboardCategories((prev) => ({
                            ...prev,
                            [categoryName]: !prev[categoryName],
                          }))
                        }
                        className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-[#faf7f2] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <ChevronDown
                            className={`w-5 h-5 text-[#d39364] shrink-0 transition-transform duration-200 ${
                              isOpen ? 'rotate-180' : ''
                            }`}
                          />
                          <h4 className="font-serif text-xl sm:text-2xl text-[#2f4137] truncate">
                            {categoryName}
                          </h4>
                          <span className="text-xs text-[#5a7666] hidden sm:inline">
                            ({categoryRooms.length}{' '}
                            {categoryRooms.length === 1 ? 'alojamiento' : 'alojamientos'})
                          </span>
                        </div>
                        <span className="text-xs uppercase tracking-widest px-2.5 py-1 bg-[#f7eee3] text-[#2f4137] font-medium tabular-nums shrink-0">
                          {catAvailable} / {catTotal} disp.
                        </span>
                      </button>
                      {isOpen && (
                        <div className="border-t border-[#2f4137]/15 bg-[#faf7f2]/60 p-4 space-y-3">
                          {categoryRooms.map((r) => {
                            const pct =
                              r.totalUnits > 0
                                ? Math.round((r.availableUnits / r.totalUnits) * 100)
                                : 0;
                            return (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => setSelectedDashboardRoom(r)}
                                className="w-full text-left bg-white border border-[#2f4137]/15 hover:border-[#d39364] p-4 sm:p-5 shadow-sm transition-colors cursor-pointer group flex flex-col md:flex-row md:items-center md:justify-between gap-4"
                              >
                                <div className="min-w-0 md:w-1/3">
                                  <span className="text-[10px] uppercase tracking-widest text-[#d39364] font-semibold block">
                                    {r.categoryLabel}
                                  </span>
                                  <span className="font-serif text-xl sm:text-2xl text-[#2f4137] group-hover:text-[#b57647] transition-colors block truncate">
                                    {r.title}
                                  </span>
                                </div>
                                <div className="flex-1 min-w-0 space-y-1.5">
                                  <div className="flex items-center justify-between text-xs text-[#5a7666]">
                                    <span>Ocupadas ahora: {r.occupiedUnits}</span>
                                    <span className="tabular-nums font-medium text-[#2f4137]">
                                      {pct}% disponible
                                    </span>
                                  </div>
                                  <div className="h-2 bg-[#faf7f2] border border-[#2f4137]/10 overflow-hidden">
                                    <div
                                      className="h-full bg-[#d39364] transition-all"
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center justify-between md:justify-end gap-4 shrink-0">
                                  <span className="text-xs font-semibold text-[#2f4137] bg-[#f7eee3] px-3 py-1.5 tabular-nums">
                                    {r.availableUnits} / {r.totalUnits} disp.
                                  </span>
                                  <span className="text-xs text-[#d39364] font-medium group-hover:underline whitespace-nowrap">
                                    Ver disponibles →
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Cantidad de reservas por estado */}
            <div className="space-y-3">
              <h3 className="text-xs uppercase tracking-[0.2em] text-[#d39364] font-semibold">
                Cantidad de Reservas por Estado
              </h3>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#2f4137]/15 p-5 shadow-sm">
                  <span className="text-xs uppercase tracking-wider text-[#5a7666] block">
                    Confirmadas
                  </span>
                  <span className="font-serif text-3xl text-[#2f4137] mt-1 block tabular-nums">
                    {dashboardData?.statusCounts.confirmada ?? 0}
                  </span>
                </div>
                <div className="bg-white border border-[#2f4137]/15 p-5 shadow-sm">
                  <span className="text-xs uppercase tracking-wider text-[#5a7666] block">
                    Pendientes
                  </span>
                  <span className="font-serif text-3xl text-[#d39364] mt-1 block tabular-nums">
                    {dashboardData?.statusCounts.pendiente ?? 0}
                  </span>
                </div>
                <div className="bg-white border border-[#2f4137]/15 p-5 shadow-sm">
                  <span className="text-xs uppercase tracking-wider text-[#5a7666] block">
                    Completadas
                  </span>
                  <span className="font-serif text-3xl text-emerald-700 mt-1 block tabular-nums">
                    {dashboardData?.statusCounts.completada ?? 0}
                  </span>
                </div>
                <div className="bg-white border border-[#2f4137]/15 p-5 shadow-sm">
                  <span className="text-xs uppercase tracking-wider text-[#5a7666] block">
                    Canceladas
                  </span>
                  <span className="font-serif text-3xl text-red-700 mt-1 block tabular-nums">
                    {dashboardData?.statusCounts.cancelada ?? 0}
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ADMIN: HABITACIONES Y UNIDADES FÍSICAS */}
        {activeTab === 'habitaciones' && isAdmin && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Configuración de Habitaciones</h2>
                <p className="text-sm text-[#5a7666]">
                  Sube imágenes optimizadas desde tu computador y define las unidades físicas de cada tipo.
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
              {rooms.map((room) => {
                const units = room.units || [];
                const activeUnitsCount = units.filter((u) => u.status === 'activa').length;
                const oooCount = units.filter((u) => u.status === 'fuera_servicio').length;
                return (
                  <div
                    key={room.id}
                    className="bg-white border border-[#2f4137]/15 overflow-hidden flex flex-col justify-between shadow-sm"
                  >
                    <div>
                      <div className="h-48 bg-[#2f4137]/10 relative overflow-hidden">
                        <img
                          src={room.images?.[0] || DEFAULT_FALLBACK_IMAGE}
                          alt={room.title}
                          className="w-full h-full object-cover"
                        />
                        <span
                          className={`absolute top-3 right-3 px-2.5 py-1 text-[10px] uppercase tracking-widest font-medium ${
                            room.available ? 'bg-[#2f4137] text-white' : 'bg-red-700 text-white'
                          }`}
                        >
                          {room.available ? 'Visible en Web' : 'Oculta'}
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
                            ${Number(room.price_clp).toLocaleString('es-CL')} CLP
                          </span>
                        </div>
                        <div className="text-xs bg-[#faf7f2] px-3 py-2 border border-[#2f4137]/10 flex items-center justify-between">
                          <span>
                            <strong>{activeUnitsCount}</strong> unidades activas
                            {oooCount > 0 ? ` · ${oooCount} fuera de servicio` : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => openUnitsModal(room)}
                            className="text-[#d39364] hover:underline font-semibold cursor-pointer"
                          >
                            Gestionar N°
                          </button>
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
                );
              })}
            </div>
          </section>
        )}

        {/* ADMIN: CATEGORÍAS DE HABITACIONES */}
        {activeTab === 'tipos' && isAdmin && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Categorías de Habitaciones</h2>
                <p className="text-sm text-[#5a7666]">
                  Agrega, edita o elimina las categorías de alojamiento del hotel (Suites, Cabañas, Familiar, Premium o nuevas).
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateType}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#d39364] hover:bg-[#b57647] text-white text-xs uppercase tracking-widest cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nueva Categoría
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

        {/* ADMIN: CATÁLOGO DE SERVICIOS */}
        {activeTab === 'servicios' && isAdmin && (
          <section className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#2f4137]/15 pb-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">Catálogo de Servicios y Consumos</h2>
                <p className="text-sm text-[#5a7666]">
                  Define los servicios y comidas con precio fijo que recepción puede cargar al folio del huésped.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateService}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#d39364] hover:bg-[#b57647] text-white text-xs uppercase tracking-widest cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nuevo Servicio
              </button>
            </div>

            <div className="bg-white border border-[#2f4137]/15 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7eee3] text-xs uppercase tracking-wider border-b border-[#2f4137]/15">
                  <tr>
                    <th className="py-3.5 px-4">Servicio / Producto</th>
                    <th className="py-3.5 px-4">Categoría</th>
                    <th className="py-3.5 px-4">Precio CLP</th>
                    <th className="py-3.5 px-4">Estado</th>
                    <th className="py-3.5 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2f4137]/10">
                  {services.map((srv) => (
                    <tr key={srv.id}>
                      <td className="py-3.5 px-4 font-medium">{srv.name}</td>
                      <td className="py-3.5 px-4 uppercase text-xs tracking-wider text-[#5a7666]">
                        {srv.category}
                      </td>
                      <td className="py-3.5 px-4 font-semibold tabular-nums">
                        ${Number(srv.price_clp).toLocaleString('es-CL')}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`px-2.5 py-1 text-[10px] uppercase tracking-wider ${
                            srv.active ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {srv.active ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditService(srv)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-[#2f4137]/20 hover:border-[#d39364] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteService(srv)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Eliminar
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* ADMIN: RECEPCIONISTAS */}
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

        {/* PRIVACIDAD ARCOPB (RECEPCIONISTA) */}
        {activeTab === 'privacidad' && !isAdmin && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-serif text-3xl text-[#2f4137]">
                  Solicitudes de Privacidad (ARCOPB)
                </h2>
                <p className="text-sm text-[#5a7666]">
                  Registro de derechos ejercidos por titulares (plazo legal de respuesta: 2 días hábiles, Art. 16° Ley N° 19.628).
                </p>
              </div>
              <button
                type="button"
                onClick={() => user && loadWorkspaceData(user)}
                className="inline-flex items-center gap-2 px-4 py-2 border border-[#2f4137]/25 bg-white text-xs uppercase tracking-wider hover:border-[#d39364] cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
                Actualizar
              </button>
            </div>

            {privacyRequests.length === 0 ? (
              <div className="bg-white border border-[#2f4137]/15 p-10 text-center text-sm text-[#5a7666]">
                No hay solicitudes ARCOPB registradas aún.
              </div>
            ) : (
              <div className="bg-white border border-[#2f4137]/15 overflow-x-auto shadow-sm">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#f7eee3] text-xs uppercase tracking-wider text-[#2f4137] border-b border-[#2f4137]/15">
                    <tr>
                      <th className="py-3.5 px-4">Fecha</th>
                      <th className="py-3.5 px-4">Reserva</th>
                      <th className="py-3.5 px-4">Titular</th>
                      <th className="py-3.5 px-4">Derecho</th>
                      <th className="py-3.5 px-4">Detalle</th>
                      <th className="py-3.5 px-4">Estado</th>
                      <th className="py-3.5 px-4 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2f4137]/10">
                    {privacyRequests.map((pr) => (
                      <tr key={pr.id} className="hover:bg-[#faf7f2]/70">
                        <td className="py-3 px-4 text-xs tabular-nums text-[#5a7666]">
                          {new Date(pr.created_at).toLocaleString('es-CL')}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold">
                          {pr.booking_code}
                        </td>
                        <td className="py-3 px-4 text-xs">{pr.guest_email}</td>
                        <td className="py-3 px-4 text-xs uppercase font-medium text-[#2f4137]">
                          {pr.request_type}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#5a7666]">{pr.details}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] uppercase tracking-wider ${
                              pr.status === 'pendiente'
                                ? 'bg-amber-100 text-amber-800 font-semibold'
                                : 'bg-[#f7eee3] text-[#2f4137]'
                            }`}
                          >
                            {pr.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {pr.status === 'pendiente' ? (
                            <div className="inline-flex gap-2">
                              <button
                                type="button"
                                onClick={() => handleResolvePrivacyRequest(pr.id, 'completada')}
                                className="px-2.5 py-1 bg-[#2f4137] text-white text-xs cursor-pointer"
                              >
                                Resolver
                              </button>
                              <button
                                type="button"
                                onClick={() => handleResolvePrivacyRequest(pr.id, 'rechazada')}
                                className="px-2.5 py-1 border border-red-300 text-red-700 text-xs cursor-pointer"
                              >
                                Rechazar
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[#5a7666]">Cerrada</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* MI CUENTA (AMBOS PERFILES) */}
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
                  className="w-full border border-[#2f4137]/20 px-3.5 py-2 text-sm"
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
                  className="w-full border border-[#2f4137]/20 px-3.5 py-2 text-sm"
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
                  className="w-full border border-[#2f4137]/20 px-3.5 py-2 text-sm"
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

      {/* MODAL: CHECK-IN Y ASIGNACIÓN DE HABITACIÓN */}
      {checkInBooking && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md p-6 space-y-5 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <h3 className="font-serif text-2xl text-[#2f4137]">Realizar Check-In</h3>
              <button
                type="button"
                onClick={() => setCheckInBooking(null)}
                className="p-1 text-[#5a7666] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#faf7f2] p-4 border border-[#2f4137]/15 text-sm space-y-1">
              <p className="font-semibold text-[#2f4137]">{checkInBooking.guest_name}</p>
              <p className="text-xs text-[#5a7666]">{checkInBooking.room_title}</p>
              <p className="text-xs text-[#5a7666]">
                {checkInBooking.check_in} → {checkInBooking.check_out}
              </p>
            </div>

            <form onSubmit={handleConfirmCheckIn} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1.5 font-medium">
                  Selecciona el Número de Habitación Disponible *
                </label>
                {unitsLoading ? (
                  <p className="text-xs text-[#5a7666]">Consultando unidades libres...</p>
                ) : availableUnits.length === 0 ? (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-3">
                    No hay unidades físicas libres para este tipo en este momento.
                  </p>
                ) : (
                  <select
                    required
                    value={selectedUnitId}
                    onChange={(e) => setSelectedUnitId(e.target.value)}
                    className="w-full border border-[#2f4137]/25 px-3 py-2.5 text-sm"
                  >
                    {availableUnits.map((u) => (
                      <option key={u.id} value={u.id}>
                        Habitación N° {u.unit_number}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#2f4137]/15">
                <button
                  type="button"
                  onClick={() => setCheckInBooking(null)}
                  className="px-4 py-2 text-xs uppercase tracking-wider border border-[#2f4137]/20 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={availableUnits.length === 0 || !selectedUnitId}
                  className="px-5 py-2 text-xs uppercase tracking-wider bg-[#2f4137] text-white cursor-pointer disabled:opacity-50"
                >
                  Confirmar Check-In
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: FOLIO DE CONSUMOS Y CHECK-OUT */}
      {folioBooking && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <div>
                <h3 className="font-serif text-2xl text-[#2f4137]">
                  Folio de Estadía · Hab. N° {folioBooking.unit_number}
                </h3>
                <p className="text-xs text-[#5a7666]">
                  {folioBooking.guest_name} · {folioBooking.booking_code}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFolioBooking(null)}
                className="p-1 text-[#5a7666] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleAddCharge}
              className="bg-[#faf7f2] p-4 border border-[#2f4137]/15 space-y-3"
            >
              <span className="text-xs uppercase tracking-widest font-semibold text-[#2f4137] block">
                Registrar Consumo o Servicio Extra
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-stretch">
                <select
                  required
                  value={selectedServiceId}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  className="sm:col-span-7 w-full min-w-0 bg-white border border-[#2f4137]/20 px-3 py-2.5 text-sm focus:outline-none focus:border-[#d39364]"
                >
                  {folioServices.map((s) => (
                    <option key={s.id} value={s.id}>
                      [{s.category.toUpperCase()}] {s.name} — $
                      {Number(s.price_clp).toLocaleString('es-CL')} CLP
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  max={20}
                  aria-label="Cantidad"
                  title="Cantidad"
                  value={chargeQty}
                  onChange={(e) => setChargeQty(Math.max(1, Number(e.target.value)))}
                  className="sm:col-span-2 w-full bg-white border border-[#2f4137]/20 px-3 py-2.5 text-sm text-center focus:outline-none focus:border-[#d39364]"
                />
                <button
                  type="submit"
                  className="sm:col-span-3 w-full px-4 py-2.5 bg-[#d39364] hover:bg-[#b57647] text-white text-xs uppercase tracking-widest font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar
                </button>
              </div>
            </form>

            <div className="border border-[#2f4137]/15 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f7eee3] text-xs uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-3">Concepto</th>
                    <th className="py-2.5 px-3">Cant.</th>
                    <th className="py-2.5 px-3">Subtotal</th>
                    <th className="py-2.5 px-3"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2f4137]/10">
                  <tr>
                    <td className="py-2.5 px-3">
                      Alojamiento ({folioBooking.room_title}, {folioBooking.nights} noches)
                    </td>
                    <td className="py-2.5 px-3">1</td>
                    <td className="py-2.5 px-3 font-medium tabular-nums">
                      ${Number(folioBooking.total_clp || 0).toLocaleString('es-CL')} CLP
                    </td>
                    <td className="py-2.5 px-3"></td>
                  </tr>
                  {folioCharges.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 px-3">
                        <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 bg-[#faf7f2] border border-[#2f4137]/15 mr-2">
                          {c.category}
                        </span>
                        {c.description}
                      </td>
                      <td className="py-2.5 px-3">{c.quantity}</td>
                      <td className="py-2.5 px-3 font-medium tabular-nums">
                        ${(Number(c.quantity) * Number(c.unit_price_clp)).toLocaleString('es-CL')} CLP
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteCharge(c.id)}
                          className="text-red-600 hover:text-red-800 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-[#2f4137] text-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs uppercase tracking-widest text-[#d39364] block">
                  Total Final del Folio
                </span>
                <span className="font-serif text-3xl tabular-nums">
                  ${folioTotals.grandTotalClp.toLocaleString('es-CL')} CLP
                </span>
              </div>
              <button
                type="button"
                onClick={() => setCheckOutBooking(folioBooking)}
                className="px-5 py-2.5 bg-[#d39364] hover:bg-[#b57647] text-white text-xs uppercase tracking-widest cursor-pointer"
              >
                Finalizar Estadía (Check-Out)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ADMIN: CREAR / EDITAR HABITACIÓN (CARGA DE IMAGEN DESDE ESCRITORIO) */}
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
                className="p-1 text-[#5a7666] cursor-pointer"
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

              {!editingRoom && (
                <div className="grid grid-cols-2 gap-3 bg-[#faf7f2] p-3 border border-[#2f4137]/15">
                  <div>
                    <label className="block text-xs uppercase tracking-wider mb-1">
                      Cantidad de Unidades
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={roomForm.initialUnits}
                      onChange={(e) =>
                        setRoomForm({ ...roomForm, initialUnits: Number(e.target.value) })
                      }
                      className="w-full bg-white border border-[#2f4137]/20 px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-xs uppercase tracking-wider mb-1">
                      Numeración desde
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={roomForm.startNumber}
                      onChange={(e) =>
                        setRoomForm({ ...roomForm, startNumber: Number(e.target.value) })
                      }
                      className="w-full bg-white border border-[#2f4137]/20 px-3 py-2"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs uppercase tracking-wider mb-1.5">
                  Imagen desde tu Computador * (se optimiza automáticamente a WebP)
                </label>
                <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[#2f4137]/25 hover:border-[#d39364] p-4 cursor-pointer bg-[#faf7f2] transition-colors">
                  <Upload className="w-5 h-5 text-[#d39364]" />
                  <span className="text-xs font-medium text-[#2f4137]">
                    {uploadingImage
                      ? 'Optimizando y subiendo a Vercel Blob...'
                      : 'Haz clic para seleccionar una imagen (JPG, PNG o WebP)'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploadingImage}
                    onChange={handleDesktopImageSelect}
                    className="hidden"
                  />
                </label>
                {uploadStats && (
                  <p className="text-[11px] text-emerald-700 mt-1.5 font-medium">{uploadStats}</p>
                )}
                {roomForm.imageUrl && (
                  <div className="mt-2 h-32 w-full overflow-hidden border border-[#2f4137]/15">
                    <img
                      src={roomForm.imageUrl}
                      alt="Vista previa"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">Descripción *</label>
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
                  Visible en el sitio público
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
                  disabled={uploadingImage}
                  className="px-5 py-2 text-xs uppercase tracking-wider bg-[#2f4137] text-white cursor-pointer disabled:opacity-50"
                >
                  Guardar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL ADMIN: GESTIONAR UNIDADES FÍSICAS DE UNA HABITACIÓN */}
      {unitsModalRoom && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-5 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <div>
                <h3 className="font-serif text-2xl text-[#2f4137]">
                  Unidades · {unitsModalRoom.title}
                </h3>
                <p className="text-xs text-[#5a7666]">
                  Define cuántas habitaciones físicas existen y sus números.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUnitsModalRoom(null)}
                className="p-1 text-[#5a7666] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={handleBulkAddUnits}
              className="bg-[#faf7f2] p-4 border border-[#2f4137]/15 space-y-3 text-sm"
            >
              <span className="text-xs uppercase tracking-widest font-semibold block">
                Generar Lote de Unidades
              </span>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-[11px] text-[#5a7666] mb-1">Cantidad</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={bulkUnitsCount}
                    onChange={(e) => setBulkUnitsCount(Number(e.target.value))}
                    className="w-full bg-white border border-[#2f4137]/20 px-3 py-1.5"
                  />
                </div>
                <div className="flex-1">
                  <label className="block text-[11px] text-[#5a7666] mb-1">Desde el N°</label>
                  <input
                    type="number"
                    min={1}
                    value={bulkStartNumber}
                    onChange={(e) => setBulkStartNumber(Number(e.target.value))}
                    className="w-full bg-white border border-[#2f4137]/20 px-3 py-1.5"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#2f4137] text-white text-xs uppercase tracking-wider cursor-pointer"
                >
                  Generar
                </button>
              </div>
            </form>

            <form onSubmit={handleAddSingleUnit} className="flex gap-2 text-sm">
              <input
                type="text"
                value={singleUnitNumber}
                onChange={(e) => setSingleUnitNumber(e.target.value)}
                placeholder="Agregar N° individual (ej: 109 o Cabaña A)"
                className="flex-1 border border-[#2f4137]/20 px-3 py-2"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-[#d39364] text-white text-xs uppercase tracking-wider cursor-pointer"
              >
                Agregar
              </button>
            </form>

            <div className="divide-y divide-[#2f4137]/10 border border-[#2f4137]/15">
              {(unitsModalRoom.units || []).map((u) => (
                <div key={u.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                  <div className="flex items-center gap-2.5">
                    <span className="font-semibold">Hab. N° {u.unit_number}</span>
                    <span
                      className={`text-[10px] uppercase tracking-wider px-2 py-0.5 ${
                        u.status === 'activa'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {u.status === 'activa' ? 'Activa' : 'Fuera de servicio'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleUnitStatus(u)}
                      title="Alternar mantención / fuera de servicio"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#2f4137]/20 hover:border-[#d39364] cursor-pointer"
                    >
                      <Wrench className="w-3 h-3" />
                      {u.status === 'activa' ? 'Mantención' : 'Activar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteUnit(u)}
                      className="p-1 text-red-600 hover:text-red-800 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
              {(unitsModalRoom.units || []).length === 0 && (
                <div className="p-6 text-center text-xs text-[#5a7666]">
                  Esta habitación no tiene unidades físicas asignadas (no se mostrará disponible para reservar).
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL TIPO DE HABITACIÓN */}
      {typeModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md p-6 space-y-4 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <h3 className="font-serif text-2xl text-[#2f4137]">
                {editingType ? 'Editar Categoría de Habitación' : 'Nueva Categoría de Habitación'}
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

      {/* MODAL CATÁLOGO SERVICIOS */}
      {serviceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md p-6 space-y-4 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <h3 className="font-serif text-2xl text-[#2f4137]">
                {editingService ? 'Editar Servicio' : 'Nuevo Servicio'}
              </h3>
              <button
                type="button"
                onClick={() => setServiceModalOpen(false)}
                className="p-1 text-[#5a7666] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveService} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">Nombre *</label>
                <input
                  type="text"
                  required
                  value={serviceForm.name}
                  onChange={(e) => setServiceForm({ ...serviceForm, name: e.target.value })}
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider mb-1">Categoría</label>
                  <select
                    value={serviceForm.category}
                    onChange={(e) => setServiceForm({ ...serviceForm, category: e.target.value })}
                    className="w-full border border-[#2f4137]/20 px-3 py-2"
                  >
                    <option value="comida">Comida</option>
                    <option value="bebida">Bebida</option>
                    <option value="spa">Spa / Wellness</option>
                    <option value="extra">Servicio Extra</option>
                    <option value="otro">Otro</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider mb-1">Precio CLP *</label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    required
                    value={serviceForm.priceClp}
                    onChange={(e) =>
                      setServiceForm({ ...serviceForm, priceClp: Number(e.target.value) })
                    }
                    className="w-full border border-[#2f4137]/20 px-3 py-2"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={serviceForm.active}
                  onChange={(e) => setServiceForm({ ...serviceForm, active: e.target.checked })}
                />
                <span className="text-xs uppercase tracking-wider">Activo para recepción</span>
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#2f4137]/15">
                <button
                  type="button"
                  onClick={() => setServiceModalOpen(false)}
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
                  {editingRec ? 'Nueva Contraseña (opcional)' : 'Contraseña *'}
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
      {/* MODAL EDITAR RESERVA (RECEPCIONISTA) */}
      {editingBooking && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-lg p-6 space-y-4 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <div>
                <h3 className="font-serif text-2xl text-[#2f4137]">
                  Editar Reserva · {editingBooking.booking_code}
                </h3>
                <p className="text-xs text-[#5a7666]">
                  Modifica los datos del huésped, alojamiento o fechas de estadía.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                className="p-1 text-[#5a7666] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveBookingEdit} className="space-y-4 text-sm">
              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">
                  Nombre del Huésped *
                </label>
                <input
                  type="text"
                  required
                  value={editBookingForm.guestName}
                  onChange={(e) =>
                    setEditBookingForm({
                      ...editBookingForm,
                      guestName: e.target.value.replace(/[^\p{L}\s'-]/gu, ''),
                    })
                  }
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider mb-1">
                    Correo Electrónico *
                  </label>
                  <input
                    type="email"
                    required
                    value={editBookingForm.guestEmail}
                    onChange={(e) =>
                      setEditBookingForm({ ...editBookingForm, guestEmail: e.target.value })
                    }
                    className="w-full border border-[#2f4137]/20 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider mb-1">
                    Teléfono *
                  </label>
                  <input
                    type="tel"
                    required
                    value={editBookingForm.guestPhone}
                    onChange={(e) =>
                      setEditBookingForm({
                        ...editBookingForm,
                        guestPhone: e.target.value.replace(/[^0-9+]/g, '').replace(/(?!^)\+/g, ''),
                      })
                    }
                    className="w-full border border-[#2f4137]/20 px-3 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider mb-1">
                  Habitación / Alojamiento *
                </label>
                <select
                  required
                  value={editBookingForm.roomId}
                  onChange={(e) =>
                    setEditBookingForm({ ...editBookingForm, roomId: e.target.value })
                  }
                  className="w-full border border-[#2f4137]/20 px-3 py-2"
                >
                  {(dashboardData?.rooms || []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.title} (${Number(r.price_clp).toLocaleString('es-CL')} CLP/noche)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs uppercase tracking-wider mb-1">
                    Fecha Llegada *
                  </label>
                  <input
                    type="date"
                    required
                    value={editBookingForm.checkIn}
                    onChange={(e) =>
                      setEditBookingForm({ ...editBookingForm, checkIn: e.target.value })
                    }
                    className="w-full border border-[#2f4137]/20 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs uppercase tracking-wider mb-1">
                    Fecha Salida *
                  </label>
                  <input
                    type="date"
                    required
                    min={editBookingForm.checkIn}
                    value={editBookingForm.checkOut}
                    onChange={(e) =>
                      setEditBookingForm({ ...editBookingForm, checkOut: e.target.value })
                    }
                    className="w-full border border-[#2f4137]/20 px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#2f4137]/15">
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  className="px-4 py-2 text-xs uppercase tracking-wider border border-[#2f4137]/20 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs uppercase tracking-wider bg-[#2f4137] text-white cursor-pointer"
                >
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* MODAL DASHBOARD: HABITACIONES FÍSICAS DISPONIBLES */}
      {selectedDashboardRoom && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md p-6 space-y-4 border border-[#2f4137]/20">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#d39364] font-semibold block">
                  {selectedDashboardRoom.categoryLabel}
                </span>
                <h3 className="font-serif text-2xl text-[#2f4137]">
                  {selectedDashboardRoom.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDashboardRoom(null)}
                className="p-1 text-[#5a7666] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-[#5a7666] flex items-center justify-between bg-[#faf7f2] px-3.5 py-2.5 border border-[#2f4137]/10">
              <span>Unidades disponibles ahora:</span>
              <span className="font-semibold text-[#2f4137]">
                {selectedDashboardRoom.availableUnits} de {selectedDashboardRoom.totalUnits} activas
              </span>
            </div>

            {selectedDashboardRoom.availableUnitNumbers.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#5a7666] bg-[#faf7f2] border border-[#2f4137]/10">
                No hay habitaciones físicas disponibles en este momento para {selectedDashboardRoom.title}.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-64 overflow-y-auto">
                {selectedDashboardRoom.availableUnitNumbers.map((num) => (
                  <div
                    key={num}
                    className="border border-emerald-200 bg-emerald-50 text-emerald-900 px-3 py-2.5 text-center"
                  >
                    <span className="text-[10px] uppercase tracking-wider text-emerald-700 block">
                      Disponible
                    </span>
                    <span className="font-serif text-xl font-semibold">N° {num}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex justify-end pt-3 border-t border-[#2f4137]/15">
              <button
                type="button"
                onClick={() => setSelectedDashboardRoom(null)}
                className="px-5 py-2 text-xs uppercase tracking-wider bg-[#2f4137] text-white cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL CONFIRMAR CHECK-OUT */}
      {checkOutBooking && (
        <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-md p-6 space-y-5 border border-[#2f4137]/20 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#2f4137]/15 pb-3">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#d39364] font-semibold block">
                  Cierre de Estadía
                </span>
                <h3 className="font-serif text-2xl text-[#2f4137]">Confirmar Check-Out</h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckOutBooking(null)}
                className="p-1 text-[#5a7666] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-[#faf7f2] p-4 border border-[#2f4137]/15 text-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#2f4137]">{checkOutBooking.guest_name}</span>
                <span className="px-2.5 py-0.5 bg-[#2f4137] text-white text-xs font-semibold">
                  Hab. N° {checkOutBooking.unit_number || '—'}
                </span>
              </div>
              <p className="text-xs text-[#5a7666]">
                {checkOutBooking.room_title} · {checkOutBooking.booking_code}
              </p>
              <div className="pt-2 border-t border-[#2f4137]/10 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#5a7666]">Estadía base:</span>
                  <span>${Number(checkOutBooking.total_clp || 0).toLocaleString('es-CL')} CLP</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5a7666]">Consumos extra:</span>
                  <span>
                    $
                    {Number(
                      folioBooking?.id === checkOutBooking.id
                        ? folioTotals.chargesTotalClp
                        : checkOutBooking.charges_total_clp || 0
                    ).toLocaleString('es-CL')}{' '}
                    CLP
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-sm text-[#2f4137] pt-1 border-t border-[#2f4137]/10">
                  <span>Total Final:</span>
                  <span>
                    $
                    {(
                      Number(checkOutBooking.total_clp || 0) +
                      Number(
                        folioBooking?.id === checkOutBooking.id
                          ? folioTotals.chargesTotalClp
                          : checkOutBooking.charges_total_clp || 0
                      )
                    ).toLocaleString('es-CL')}{' '}
                    CLP
                  </span>
                </div>
              </div>
            </div>

            <p className="text-xs text-[#5a7666]">
              Al confirmar, la reserva pasará a estado <strong>Completada</strong> y la habitación quedará disponible para nuevos huéspedes.
            </p>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#2f4137]/15">
              <button
                type="button"
                disabled={checkOutLoading}
                onClick={() => setCheckOutBooking(null)}
                className="px-4 py-2 text-xs uppercase tracking-wider border border-[#2f4137]/20 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={checkOutLoading}
                onClick={confirmCheckOut}
                className="px-5 py-2 text-xs uppercase tracking-wider bg-[#2f4137] hover:bg-[#23322a] text-white cursor-pointer disabled:opacity-50"
              >
                {checkOutLoading ? 'Finalizando...' : 'Confirmar Check-Out'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
