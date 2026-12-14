-- ============================================================================
--  SIM Toolkit — Secret Messaging & Calling Platform
--  Complete Supabase SQL schema (tables, RLS, realtime, storage, triggers)
--  Project: wmrwansizwevtzriiwpe
-- ============================================================================

create extension if not exists pgcrypto;

-- ============================================================================
-- 1. PROFILES  (public — never contains email addresses)
-- ============================================================================
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text not null default '',
  avatar_url   text,
  about        text not null default 'Hey there! I am using SIM Toolkit.',
  last_seen    timestamptz not null default now(),
  created_at   timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_authenticated" on public.profiles;
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);  -- emails are NEVER stored here; they live only in auth.users

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles for delete
  to authenticated
  using (auth.uid() = id);

-- Auto-create a profile when a new auth user signs up (username from metadata)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
  v_base     text;
  v_suffix   int := 0;
begin
  v_base := lower(coalesce(
    new.raw_user_meta_data ->> 'username',
    split_part(coalesce(new.email, 'user'), '@', 1)
  ));
  v_base := regexp_replace(v_base, '[^a-z0-9_]', '', 'g');
  if length(v_base) < 3 then
    v_base := 'user_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  if length(v_base) > 20 then
    v_base := substr(v_base, 1, 20);
  end if;

  v_username := v_base;
  while exists (select 1 from public.profiles where username = v_username) loop
    v_suffix := v_suffix + 1;
    v_username := substr(v_base, 1, 16) || '_' || v_suffix::text;
  end loop;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    v_username,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), v_username)
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- 2. CHATS
-- ============================================================================
create table if not exists public.chats (
  id             uuid primary key default gen_random_uuid(),
  type           text not null default 'direct' check (type in ('direct', 'group')),
  name           text,
  avatar_url     text,
  created_by     uuid references public.profiles (id) on delete set null,
  last_message_at timestamptz,
  created_at     timestamptz not null default now()
);

alter table public.chats enable row level security;

-- ============================================================================
-- 3. CHAT_MEMBERS  (per-user chat controls: mute / pin / archived live here)
-- ============================================================================
create table if not exists public.chat_members (
  chat_id   uuid not null references public.chats (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  role      text not null default 'member' check (role in ('member', 'admin')),
  muted     boolean not null default false,
  pinned    boolean not null default false,
  archived  boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (chat_id, user_id)
);

alter table public.chat_members enable row level security;

-- Helper: am I a member of this chat?
create or replace function public.is_chat_member(p_chat_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.chat_members
    where chat_id = p_chat_id and user_id = auth.uid()
  );
$$;

-- Helper: am I an admin of this chat?
create or replace function public.is_chat_admin(p_chat_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.chat_members
    where chat_id = p_chat_id and user_id = auth.uid() and role = 'admin'
  );
$$;

grant execute on function public.is_chat_member(uuid) to authenticated;
grant execute on function public.is_chat_admin(uuid) to authenticated;

-- CHATS policies
drop policy if exists "chats_select_member" on public.chats;
create policy "chats_select_member"
  on public.chats for select
  to authenticated
  using (public.is_chat_member(id));

drop policy if exists "chats_insert_creator" on public.chats;
create policy "chats_insert_creator"
  on public.chats for insert
  to authenticated
  with check (auth.uid() = created_by);

drop policy if exists "chats_update_member" on public.chats;
create policy "chats_update_member"
  on public.chats for update
  to authenticated
  using (public.is_chat_member(id))
  with check (public.is_chat_member(id));

drop policy if exists "chats_delete_creator" on public.chats;
create policy "chats_delete_creator"
  on public.chats for delete
  to authenticated
  using (auth.uid() = created_by);

-- CHAT_MEMBERS policies
drop policy if exists "chat_members_select" on public.chat_members;
create policy "chat_members_select"
  on public.chat_members for select
  to authenticated
  using (user_id = auth.uid() or public.is_chat_member(chat_id));

drop policy if exists "chat_members_insert" on public.chat_members;
create policy "chat_members_insert"
  on public.chat_members for insert
  to authenticated
  with check (
    user_id = auth.uid()
    or exists (
      select 1 from public.chats c
      where c.id = chat_id and c.created_by = auth.uid()
    )
    or public.is_chat_admin(chat_id)
  );

drop policy if exists "chat_members_update_self" on public.chat_members;
create policy "chat_members_update_self"
  on public.chat_members for update
  to authenticated
  using (user_id = auth.uid() or public.is_chat_admin(chat_id))
  with check (user_id = auth.uid() or public.is_chat_admin(chat_id));

drop policy if exists "chat_members_delete" on public.chat_members;
create policy "chat_members_delete"
  on public.chat_members for delete
  to authenticated
  using (user_id = auth.uid() or public.is_chat_admin(chat_id));

-- ============================================================================
-- 4. MESSAGES
-- ============================================================================
create table if not exists public.messages (
  id                   uuid primary key default gen_random_uuid(),
  chat_id              uuid not null references public.chats (id) on delete cascade,
  sender_id            uuid not null references public.profiles (id) on delete cascade,
  type                 text not null default 'text'
                       check (type in ('text', 'image', 'video', 'document', 'voice', 'system')),
  content              text not null default '',
  media_url            text,
  media_meta           jsonb not null default '{}'::jsonb,
  reply_to             uuid references public.messages (id) on delete set null,
  forwarded_from       uuid,
  starred_by           uuid[] not null default '{}',
  edited_at            timestamptz,
  deleted_for_everyone boolean not null default false,
  created_at           timestamptz not null default now()
);

alter table public.messages enable row level security;

create index if not exists messages_chat_created_idx
  on public.messages (chat_id, created_at desc);
create index if not exists messages_sender_idx
  on public.messages (sender_id);

-- Guard: only the sender may edit / delete-for-everyone their own message.
-- Other chat members may only toggle their own star flag.
create or replace function public.messages_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.sender_id = auth.uid() then
    return new;
  end if;

  -- Non-senders: only starred_by may change
  if new.id = old.id
     and new.chat_id = old.chat_id
     and new.sender_id = old.sender_id
     and new.type = old.type
     and new.content = old.content
     and new.media_url = old.media_url
     and new.media_meta = old.media_meta
     and new.reply_to is not distinct from old.reply_to
     and new.forwarded_from is not distinct from old.forwarded_from
     and new.edited_at is not distinct from old.edited_at
     and new.deleted_for_everyone = old.deleted_for_everyone
     and new.created_at = old.created_at then
    return new;
  end if;

  raise exception 'Only the sender can modify this message';
end;
$$;

drop trigger if exists messages_before_update on public.messages;
create trigger messages_before_update
  before update on public.messages
  for each row execute function public.messages_before_update();

-- MESSAGES policies
drop policy if exists "messages_select_member" on public.messages;
create policy "messages_select_member"
  on public.messages for select
  to authenticated
  using (public.is_chat_member(chat_id));

drop policy if exists "messages_insert_member" on public.messages;
create policy "messages_insert_member"
  on public.messages for insert
  to authenticated
  with check (public.is_chat_member(chat_id) and sender_id = auth.uid());

drop policy if exists "messages_update_member" on public.messages;
create policy "messages_update_member"
  on public.messages for update
  to authenticated
  using (public.is_chat_member(chat_id))
  with check (public.is_chat_member(chat_id));

drop policy if exists "messages_delete_sender" on public.messages;
create policy "messages_delete_sender"
  on public.messages for delete
  to authenticated
  using (public.is_chat_member(chat_id) and sender_id = auth.uid());

-- Keep chats.last_message_at fresh
create or replace function public.touch_chat_last_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.chats
  set last_message_at = new.created_at
  where id = new.chat_id;
  return new;
end;
$$;

drop trigger if exists messages_touch_chat on public.messages;
create trigger messages_touch_chat
  after insert on public.messages
  for each row execute function public.touch_chat_last_message();

-- ============================================================================
-- 5. MESSAGE_RECEIPTS  (delivered / read ticks)
-- ============================================================================
create table if not exists public.message_receipts (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  status     text not null check (status in ('delivered', 'read')),
  updated_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

alter table public.message_receipts enable row level security;

create index if not exists message_receipts_user_idx
  on public.message_receipts (user_id, updated_at desc);

drop policy if exists "receipts_select_member" on public.message_receipts;
create policy "receipts_select_member"
  on public.message_receipts for select
  to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_chat_member(m.chat_id)
    )
  );

drop policy if exists "receipts_insert_self" on public.message_receipts;
create policy "receipts_insert_self"
  on public.message_receipts for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_chat_member(m.chat_id)
    )
  );

drop policy if exists "receipts_update_self" on public.message_receipts;
create policy "receipts_update_self"
  on public.message_receipts for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ============================================================================
-- 6. CALL_LOGS
-- ============================================================================
create table if not exists public.call_logs (
  id         uuid primary key default gen_random_uuid(),
  caller_id  uuid not null references public.profiles (id) on delete cascade,
  callee_id  uuid not null references public.profiles (id) on delete cascade,
  type       text not null check (type in ('audio', 'video')),
  direction  text not null check (direction in ('incoming', 'outgoing')),
  status     text not null default 'completed'
             check (status in ('completed', 'missed', 'declined', 'failed')),
  duration   integer not null default 0,
  started_at timestamptz not null default now(),
  ended_at   timestamptz
);

alter table public.call_logs enable row level security;

create index if not exists call_logs_caller_idx on public.call_logs (caller_id, started_at desc);
create index if not exists call_logs_callee_idx on public.call_logs (callee_id, started_at desc);

drop policy if exists "call_logs_select_own" on public.call_logs;
create policy "call_logs_select_own"
  on public.call_logs for select
  to authenticated
  using (caller_id = auth.uid() or callee_id = auth.uid());

drop policy if exists "call_logs_insert_own" on public.call_logs;
create policy "call_logs_insert_own"
  on public.call_logs for insert
  to authenticated
  with check (caller_id = auth.uid() or callee_id = auth.uid());

drop policy if exists "call_logs_update_own" on public.call_logs;
create policy "call_logs_update_own"
  on public.call_logs for update
  to authenticated
  using (caller_id = auth.uid() or callee_id = auth.uid())
  with check (caller_id = auth.uid() or callee_id = auth.uid());

drop policy if exists "call_logs_delete_own" on public.call_logs;
create policy "call_logs_delete_own"
  on public.call_logs for delete
  to authenticated
  using (caller_id = auth.uid() or callee_id = auth.uid());

-- ============================================================================
-- 7. STATUS / UPDATES  (24h status stories)
-- ============================================================================
create table if not exists public.statuses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       text not null default 'text' check (type in ('text', 'image')),
  content    text not null default '',
  media_url  text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours')
);

alter table public.statuses enable row level security;

create index if not exists statuses_user_idx on public.statuses (user_id, created_at desc);

drop policy if exists "statuses_select_authenticated" on public.statuses;
create policy "statuses_select_authenticated"
  on public.statuses for select
  to authenticated
  using (expires_at > now());

drop policy if exists "statuses_insert_own" on public.statuses;
create policy "statuses_insert_own"
  on public.statuses for insert
  to authenticated
  with check (user_id = auth.uid());

drop policy if exists "statuses_delete_own" on public.statuses;
create policy "statuses_delete_own"
  on public.statuses for delete
  to authenticated
  using (user_id = auth.uid());

create table if not exists public.status_views (
  status_id uuid not null references public.statuses (id) on delete cascade,
  viewer_id uuid not null references public.profiles (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (status_id, viewer_id)
);

alter table public.status_views enable row level security;

drop policy if exists "status_views_select" on public.status_views;
create policy "status_views_select"
  on public.status_views for select
  to authenticated
  using (true);

drop policy if exists "status_views_insert_self" on public.status_views;
create policy "status_views_insert_self"
  on public.status_views for insert
  to authenticated
  with check (viewer_id = auth.uid());

-- ============================================================================
-- 8. USERNAME SEARCH INDEX  (users are searched by username ONLY, never email)
-- ============================================================================
create index if not exists profiles_username_lower_idx
  on public.profiles (lower(username) text_pattern_ops);

-- ============================================================================
-- 9. STORAGE  (chat-media bucket — private, read via signed URLs)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 104857600, null)
on conflict (id) do nothing;

drop policy if exists "media_select_authenticated" on storage.objects;
create policy "media_select_authenticated"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'chat-media');

drop policy if exists "media_insert_authenticated" on storage.objects;
create policy "media_insert_authenticated"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'chat-media');

drop policy if exists "media_update_own" on storage.objects;
create policy "media_update_own"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'chat-media' and owner = auth.uid());

drop policy if exists "media_delete_own" on storage.objects;
create policy "media_delete_own"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'chat-media' and owner = auth.uid());

-- ============================================================================
-- 10. REALTIME PUBLICATION
-- ============================================================================
do $$
begin
  begin
    alter publication supabase_realtime add table public.messages;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.message_receipts;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.chats;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.chat_members;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.call_logs;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.profiles;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.statuses;
  exception when duplicate_object then null; end;
  begin
    alter publication supabase_realtime add table public.status_views;
  exception when duplicate_object then null; end;
end $$;

-- Full replica identity so UPDATE/DELETE realtime payloads carry old rows
alter table public.messages replica identity full;

grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.profiles, public.chats, public.chat_members,
  public.messages, public.message_receipts, public.call_logs,
  public.statuses, public.status_views
to authenticated;

-- ============================================================================
-- 11. BLOCKS  (one user blocks another — enforced client-side on messaging)
-- ============================================================================
create table if not exists public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id)
);

alter table public.blocks enable row level security;

drop policy if exists "blocks_select_own" on public.blocks;
create policy "blocks_select_own"
  on public.blocks for select
  to authenticated
  using (blocker_id = auth.uid());

drop policy if exists "blocks_insert_own" on public.blocks;
create policy "blocks_insert_own"
  on public.blocks for insert
  to authenticated
  with check (blocker_id = auth.uid());

drop policy if exists "blocks_delete_own" on public.blocks;
create policy "blocks_delete_own"
  on public.blocks for delete
  to authenticated
  using (blocker_id = auth.uid());

-- ============================================================================
-- 12. RPCs — create direct / group chats atomically (bypass RLS as definer)
-- ============================================================================
create or replace function public.get_or_create_direct_chat(p_other uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_chat uuid;
  v_me   uuid := auth.uid();
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if p_other is null or p_other = v_me then raise exception 'invalid user'; end if;
  if not exists (select 1 from public.profiles where id = p_other) then raise exception 'no such user'; end if;

  select cm1.chat_id into v_chat
  from public.chat_members cm1
  join public.chat_members cm2 on cm1.chat_id = cm2.chat_id
  join public.chats c on c.id = cm1.chat_id
  where cm1.user_id = v_me and cm2.user_id = p_other and c.type = 'direct'
  limit 1;

  if v_chat is not null then return v_chat; end if;

  insert into public.chats (type, created_by) values ('direct', v_me) returning id into v_chat;
  insert into public.chat_members (chat_id, user_id, role) values (v_chat, v_me, 'admin');
  insert into public.chat_members (chat_id, user_id) values (v_chat, p_other);
  return v_chat;
end;
$$;

create or replace function public.create_group_chat(p_name text, p_members uuid[])
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_chat uuid;
  v_me   uuid := auth.uid();
  v_uid  uuid;
begin
  if v_me is null then raise exception 'not authenticated'; end if;
  if p_name is null or length(trim(p_name)) = 0 then raise exception 'group name required'; end if;

  insert into public.chats (type, name, created_by) values ('group', trim(p_name), v_me) returning id into v_chat;
  insert into public.chat_members (chat_id, user_id, role) values (v_chat, v_me, 'admin');

  if p_members is not null then
    foreach v_uid in array p_members loop
      if v_uid <> v_me and exists (select 1 from public.profiles where id = v_uid) then
        insert into public.chat_members (chat_id, user_id) values (v_chat, v_uid)
        on conflict do nothing;
      end if;
    end loop;
  end if;
  return v_chat;
end;
$$;

grant execute on function public.get_or_create_direct_chat(uuid) to authenticated;
grant execute on function public.create_group_chat(text, uuid[]) to authenticated;
grant select, insert, update, delete on public.blocks to authenticated;

-- ============================================================================
-- Done. Tables: profiles, chats, chat_members, messages, message_receipts,
-- call_logs, statuses, status_views, blocks.
-- ============================================================================
