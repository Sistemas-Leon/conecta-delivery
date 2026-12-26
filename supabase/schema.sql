create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('store', 'courier')),
  display_name text not null check (char_length(display_name) between 1 and 80),
  organization_name text not null default '',
  city text not null check (char_length(city) between 1 and 80),
  created_at timestamptz not null default now(),
  constraint store_has_name check (role <> 'store' or char_length(organization_name) between 1 and 100)
);

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.profiles (id) on delete cascade,
  courier_id uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(title) between 1 and 100),
  pickup_address text not null check (char_length(pickup_address) between 1 and 200),
  dropoff_address text not null check (char_length(dropoff_address) between 1 and 200),
  notes text check (notes is null or char_length(notes) <= 500),
  offered_amount numeric(12, 2) not null check (offered_amount >= 0),
  city text not null check (char_length(city) between 1 and 80),
  status text not null default 'open' check (status in ('open', 'accepted', 'picked_up', 'delivered', 'cancelled')),
  created_at timestamptz not null default now(),
  constraint delivery_assignment_matches_status check (
    (status in ('open', 'cancelled') and courier_id is null)
    or (status in ('accepted', 'picked_up', 'delivered') and courier_id is not null)
  )
);

create index deliveries_open_by_city on public.deliveries (city, created_at desc) where status = 'open';
create index deliveries_store_by_date on public.deliveries (store_id, created_at desc);
create index deliveries_courier_by_date on public.deliveries (courier_id, created_at desc);

create function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  user_role text := new.raw_user_meta_data ->> 'role';
  user_name text := btrim(coalesce(new.raw_user_meta_data ->> 'display_name', ''));
  organization text := btrim(coalesce(new.raw_user_meta_data ->> 'organization_name', ''));
  user_city text := btrim(coalesce(new.raw_user_meta_data ->> 'city', ''));
begin
  if user_role not in ('store', 'courier')
     or char_length(user_name) not between 1 and 80
     or char_length(user_city) not between 1 and 80
     or (user_role = 'store' and char_length(organization) not between 1 and 100) then
    raise exception 'Datos de perfil incompletos o inválidos';
  end if;

  insert into public.profiles (id, role, display_name, organization_name, city)
  values (new.id, user_role, user_name, organization, user_city);
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.create_profile_for_new_user();

alter table public.profiles enable row level security;
alter table public.deliveries enable row level security;

create policy "Authenticated users can view profiles"
on public.profiles for select to authenticated using (true);

create policy "Users can update their own profile"
on public.profiles for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy "Stores can create their own deliveries"
on public.deliveries for insert to authenticated
with check (
  store_id = (select auth.uid())
  and courier_id is null
  and status = 'open'
  and exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'store'
  )
);

create policy "Users can view relevant deliveries"
on public.deliveries for select to authenticated
using (
  store_id = (select auth.uid())
  or courier_id = (select auth.uid())
  or (
    status = 'open'
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid()) and role = 'courier'
    )
  )
);

grant select on public.profiles, public.deliveries to authenticated;
grant update (display_name, organization_name, city) on public.profiles to authenticated;
grant insert (store_id, title, pickup_address, dropoff_address, notes, offered_amount, city)
on public.deliveries to authenticated;

create function public.accept_delivery(p_delivery_id uuid)
returns public.deliveries
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.deliveries;
begin
  if not exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'courier'
  ) then
    raise exception 'Solo un repartidor puede aceptar pedidos';
  end if;

  update public.deliveries
  set courier_id = (select auth.uid()), status = 'accepted'
  where id = p_delivery_id and status = 'open'
  returning * into result;

  if not found then
    raise exception 'Este pedido ya no está disponible';
  end if;
  return result;
end;
$$;

create function public.set_delivery_status(p_delivery_id uuid, p_status text)
returns public.deliveries
language plpgsql
security definer
set search_path = ''
as $$
declare
  result public.deliveries;
  current_delivery public.deliveries;
  caller_role text;
begin
  select role into caller_role
  from public.profiles where id = (select auth.uid());

  select * into current_delivery
  from public.deliveries where id = p_delivery_id for update;

  if not found then
    raise exception 'No encontramos el pedido';
  end if;

  if caller_role = 'store'
     and current_delivery.store_id = (select auth.uid())
     and current_delivery.status = 'open'
     and p_status = 'cancelled' then
    update public.deliveries set status = 'cancelled'
    where id = p_delivery_id returning * into result;
    return result;
  end if;

  if caller_role = 'courier'
     and current_delivery.courier_id = (select auth.uid())
     and (
       (current_delivery.status = 'accepted' and p_status = 'picked_up')
       or (current_delivery.status = 'picked_up' and p_status = 'delivered')
     ) then
    update public.deliveries set status = p_status
    where id = p_delivery_id returning * into result;
    return result;
  end if;

  raise exception 'No puedes cambiar el estado de este pedido';
end;
$$;

revoke all on function public.accept_delivery(uuid) from public;
revoke all on function public.set_delivery_status(uuid, text) from public;
grant execute on function public.accept_delivery(uuid) to authenticated;
grant execute on function public.set_delivery_status(uuid, text) to authenticated;
