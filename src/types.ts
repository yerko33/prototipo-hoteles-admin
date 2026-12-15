export type UserRole = 'admin' | 'receptionist';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active?: boolean;
  created_at?: string;
}

export interface RoomTypeItem {
  id: string;
  slug: string;
  label: string;
  description: string;
  sort_order: number;
}

export interface RoomUnitItem {
  id: string;
  room_id: string;
  unit_number: string;
  status: 'activa' | 'fuera_servicio';
}

export interface RoomItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  category_label: string;
  short_desc: string;
  full_desc: string;
  capacity: string;
  max_guests: number;
  size_sqm: number;
  bed_type: string;
  price_clp: number;
  price_usd: number;
  images: string[];
  view_type: string;
  available: boolean;
  units?: RoomUnitItem[];
}

export interface ServiceCatalogItem {
  id: string;
  name: string;
  category: 'comida' | 'bebida' | 'spa' | 'extra' | 'otro' | string;
  price_clp: number;
  active: boolean;
}

export interface BookingChargeItem {
  id: string;
  booking_id: string;
  service_id: string | null;
  description: string;
  category: string;
  quantity: number;
  unit_price_clp: number;
  created_by: string;
  created_at: string;
}

export interface BookingItem {
  id: string;
  booking_code: string;
  room_id: string;
  room_title: string;
  check_in: string;
  check_out: string;
  nights: number;
  adults: number;
  children: number;
  guests: number;
  extras: string[];
  room_total_clp: number;
  extras_total_clp: number;
  total_clp: number;
  charges_total_clp?: number;
  guest_name: string;
  guest_email: string;
  guest_phone: string;
  guest_country: string;
  special_requests: string;
  status: 'confirmada' | 'pendiente' | 'hospedado' | 'completada' | 'cancelada' | string;
  unit_id?: string | null;
  unit_number?: string | null;
  checked_in_at?: string | null;
  checked_out_at?: string | null;
  processing_blocked?: boolean;
  anonymized_at?: string | null;
  created_at: string;
}

export interface PrivacyRequestItem {
  id: string;
  booking_code: string;
  guest_email: string;
  request_type: string;
  details: string;
  status: string;
  created_at: string;
  resolved_at: string | null;
}
