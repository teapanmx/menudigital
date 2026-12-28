-- Esquema PostgreSQL / Supabase listo para producción
-- Los Hotchos del Rincón — Menú Digital, Pedidos, Loyverse y Cocina

create extension if not exists pgcrypto;

create table if not exists categories (
  id text primary key,
  name text not null,
  color text default 'RED',
  icon text default '🍽️',
  sort_order integer default 0,
  updated_at timestamptz default now()
);

create table if not exists modifiers (
  id text primary key,
  name text not null,
  modifier_options jsonb not null default '[]'::jsonb,
  updated_at timestamptz default now()
);

create table if not exists items (
  id text primary key,
  category_id text references categories(id) on delete set null,
  item_name text not null,
  description text default '',
  image_url text,
  badge text default '',
  available boolean default true,
  modifier_ids jsonb not null default '[]'::jsonb,
  variants jsonb not null default '[]'::jsonb,
  updated_at timestamptz default now()
);

create table if not exists orders (
  id text primary key default ('ord-' || encode(gen_random_bytes(6), 'hex')),
  folio text unique not null,
  status text not null default 'new'
    check (status in ('new', 'preparing', 'ready', 'delivered', 'cancelled')),
  order_type text not null default 'pickup'
    check (order_type in ('pickup', 'delivery', 'dine_in')),
  customer_name text not null,
  customer_phone text not null,
  address text default '',
  table_number text default '',
  payment_method text not null default 'cash',
  payment_type_id text,
  notes text default '',
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(10, 2) not null default 0,
  delivery_fee numeric(10, 2) not null default 0,
  total numeric(10, 2) not null default 0,
  source text default 'PWA',
  loyverse_status text default 'pending'
    check (loyverse_status in ('pending', 'synced', 'simulated', 'failed')),
  loyverse_receipt_number text,
  loyverse_error text,
  printed_count integer not null default 0,
  whatsapp_sent boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_status on orders(status);
create index if not exists idx_orders_created_at on orders(created_at desc);

create table if not exists settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now()
);

create table if not exists sync_logs (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  status text not null,
  message text not null,
  details jsonb,
  created_at timestamptz default now()
);

create sequence if not exists order_folio_seq start 1003;

-- Trigger para updated_at
create or replace function touch_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists trg_orders_updated on orders;
create trigger trg_orders_updated
  before update on orders
  for each row execute function touch_updated_at();

-- En Supabase: habilitar Realtime para la tabla orders (Cocina KDS)
-- alter publication supabase_realtime add table orders;
