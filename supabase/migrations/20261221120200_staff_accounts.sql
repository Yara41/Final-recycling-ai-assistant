-- Al-Zaytoonah pilot: staff accounts.
--   * providers: the waste companies a university works with.
--   * Officials (admin, facilities) and company users (provider) sign in with an email code and get
--     their role only from an invite bound to their email, created by an admin of the university.
--   * Universities with invite_codes_allowed = false refuse the older shared invite codes.
--   * Universities may fix their list of faculties (onboarding then offers a choice, not free text).

set local search_path = public, extensions;

alter table public.universities
  add column if not exists invite_codes_allowed boolean not null default true,
  add column if not exists faculties text[],
  add column if not exists pilot_faculty text;

create table if not exists public.providers (
  id uuid primary key default gen_random_uuid(),
  university_id uuid not null references public.universities (id) on delete cascade,
  name text not null,
  contact_email text,
  whatsapp text,
  ack_hours int not null default 24 check (ack_hours between 1 and 720),
  pickup_hours int not null default 72 check (pickup_hours between 1 and 720),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists providers_university on public.providers (university_id);

alter table public.profiles add column if not exists provider_id uuid references public.providers (id) on delete set null;
alter table public.profiles drop constraint if exists profiles_provider_matches_role;
alter table public.profiles add constraint profiles_provider_matches_role
  check ((role = 'provider') = (provider_id is not null));

alter table public.role_invites
  add column if not exists email text,
  add column if not exists provider_id uuid references public.providers (id) on delete cascade,
  add column if not exists created_by uuid references auth.users (id) on delete set null,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists redeemed_at timestamptz,
  alter column code_hash drop not null;
alter table public.role_invites drop constraint if exists role_invites_role_check;
alter table public.role_invites add constraint role_invites_role_check check (role in ('facilities', 'admin', 'provider'));
create unique index if not exists role_invites_open_email on public.role_invites (university_id, email)
  where email is not null and redeemed_at is null;

create function public.my_provider() returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select provider_id from public.profiles where user_id = auth.uid()
$$;

alter table public.providers enable row level security;
create policy "providers: officials of the university, or the company itself" on public.providers
  for select to authenticated using (
    (university_id = public.my_university() and public.my_role() in ('admin', 'facilities'))
    or id = public.my_provider()
  );
revoke insert, update, delete on public.providers from anon, authenticated;

-- Admin of a university: invite an official or a company user by email (re-inviting replaces).
create function public.create_staff_invite(p_email text, p_role public.user_role, p_provider uuid default null)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uni uuid := public.my_university();
  v_email text := lower(trim(coalesce(p_email, '')));
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if public.my_role() is distinct from 'admin' then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  if p_role not in ('facilities', 'admin', 'provider') then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'invalid_email'; end if;
  if p_role = 'provider' and not exists (select 1 from public.providers where id = p_provider and university_id = v_uni) then
    raise exception 'invalid_provider';
  end if;
  if p_role <> 'provider' and p_provider is not null then raise exception 'invalid_provider'; end if;
  delete from public.role_invites where university_id = v_uni and email = v_email and redeemed_at is null;
  insert into public.role_invites (university_id, role, email, provider_id, created_by, uses_left, expires_at)
  values (v_uni, p_role, v_email, case when p_role = 'provider' then p_provider end, auth.uid(), 1, now() + interval '30 days')
  returning id into v_id;
  return v_id;
end $$;

-- A signed-in, non-anonymous user takes the invite made for their email.
create function public.redeem_staff_invite() returns public.profiles
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_user auth.users;
  v_invite public.role_invites;
  v_result public.profiles;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_user from auth.users where id = v_uid;
  if coalesce(v_user.is_anonymous, false) or coalesce(v_user.email, '') = '' then raise exception 'invalid_invite'; end if;
  select * into v_invite from public.role_invites
   where email = lower(trim(v_user.email)) and redeemed_at is null and uses_left > 0
     and (expires_at is null or expires_at > now())
   order by created_at desc limit 1
   for update;
  if not found then raise exception 'invalid_invite'; end if;
  update public.role_invites set uses_left = 0, redeemed_at = now() where id = v_invite.id;
  insert into public.profiles (user_id, university_id, role, provider_id)
  values (v_uid, v_invite.university_id, v_invite.role, v_invite.provider_id)
  on conflict (user_id) do update
    set university_id = excluded.university_id, role = excluded.role, provider_id = excluded.provider_id
  returning * into v_result;
  return v_result;
end $$;

-- Shared codes: only where the university still allows them.
create or replace function public.redeem_invite(p_code text) returns public.profiles
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.role_invites;
  v_result public.profiles;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select i.* into v_invite from public.role_invites i
    join public.universities u on u.id = i.university_id
   where i.code_hash = encode(extensions.digest(upper(trim(coalesce(p_code, ''))), 'sha256'), 'hex')
     and i.role in ('facilities', 'admin')
     and i.uses_left > 0 and (i.expires_at is null or i.expires_at > now())
     and u.invite_codes_allowed
   for update of i;
  if not found then
    raise exception 'invalid_invite';
  end if;
  update public.role_invites set uses_left = uses_left - 1 where id = v_invite.id;
  insert into public.profiles (user_id, university_id, role)
  values (v_uid, v_invite.university_id, v_invite.role)
  on conflict (user_id) do update set university_id = excluded.university_id, role = excluded.role, provider_id = null
  returning * into v_result;
  return v_result;
end $$;

-- Self-service members; staff and company accounts keep their role here.
create or replace function public.create_profile(
  p_university uuid, p_role public.user_role, p_faculty text, p_display_name text
) returns public.profiles
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_existing public.profiles;
  v_faculties text[];
  v_result public.profiles;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_role not in ('student', 'faculty', 'staff') then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  select faculties into v_faculties from public.universities where id = p_university and active;
  if not found then
    raise exception 'invalid_university';
  end if;
  if v_faculties is not null and not (p_faculty = any (v_faculties)) then
    raise exception 'invalid_faculty';
  end if;

  select * into v_existing from public.profiles where user_id = v_uid;
  if found and v_existing.role in ('facilities', 'admin', 'provider') then
    if v_existing.university_id <> p_university then
      raise exception 'insufficient_privilege' using errcode = '42501';
    end if;
    update public.profiles
       set faculty = left(p_faculty, 120), display_name = left(p_display_name, 80)
     where user_id = v_uid returning * into v_result;
    return v_result;
  end if;

  insert into public.profiles (user_id, university_id, role, faculty, display_name)
  values (v_uid, p_university, p_role, left(p_faculty, 120), left(p_display_name, 80))
  on conflict (user_id) do update
    set university_id = excluded.university_id, role = excluded.role,
        faculty = excluded.faculty, display_name = excluded.display_name
  returning * into v_result;
  return v_result;
end $$;

create function public.list_staff(p_university uuid)
returns table (user_id uuid, email text, role public.user_role, provider_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if p_university is distinct from public.my_university() or public.my_role() is distinct from 'admin' then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return query
    select p.user_id, u.email::text, p.role, pr.name, p.created_at
      from public.profiles p
      join auth.users u on u.id = p.user_id
      left join public.providers pr on pr.id = p.provider_id
     where p.university_id = p_university and p.role in ('admin', 'facilities', 'provider')
     order by p.created_at;
end $$;

create function public.list_invites(p_university uuid)
returns table (id uuid, email text, role public.user_role, provider_name text, created_at timestamptz,
               expires_at timestamptz, redeemed_at timestamptz)
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if p_university is distinct from public.my_university() or public.my_role() is distinct from 'admin' then
    raise exception 'insufficient_privilege' using errcode = '42501';
  end if;
  return query
    select i.id, i.email, i.role, pr.name, i.created_at, i.expires_at, i.redeemed_at
      from public.role_invites i
      left join public.providers pr on pr.id = i.provider_id
     where i.university_id = p_university and i.email is not null
     order by i.created_at desc;
end $$;

-- Admin of a university adds a waste company.
create function public.add_provider(p_name text, p_contact_email text, p_whatsapp text,
                                    p_ack_hours int default 24, p_pickup_hours int default 72)
returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare v_id uuid;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'insufficient_privilege' using errcode = '42501'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'invalid_provider'; end if;
  insert into public.providers (university_id, name, contact_email, whatsapp, ack_hours, pickup_hours)
  values (public.my_university(), left(trim(p_name), 120), nullif(lower(trim(p_contact_email)), ''),
          nullif(regexp_replace(coalesce(p_whatsapp, ''), '[^0-9]', '', 'g'), ''), p_ack_hours, p_pickup_hours)
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function
  public.my_provider(), public.create_staff_invite(text, public.user_role, uuid), public.redeem_staff_invite(),
  public.list_staff(uuid), public.list_invites(uuid), public.add_provider(text, text, text, int, int)
from public, anon;
grant execute on function
  public.my_provider(), public.create_staff_invite(text, public.user_role, uuid), public.redeem_staff_invite(),
  public.list_staff(uuid), public.list_invites(uuid), public.add_provider(text, text, text, int, int)
to authenticated, service_role;
