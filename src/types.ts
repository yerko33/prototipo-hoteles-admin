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
  guest_name: string;
  guest_email: string;
  guest_phone: string;
  guest_country: string;
  special_requests: string;
  status: 'confirmada' | 'pendiente' | 'completada' | 'cancelada' | string;
  created_at: string;
}
