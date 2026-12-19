-- Run this in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  object_key text not null unique,
  content_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  status text not null default 'uploading' check (status in ('uploading','ready','failed')),
  created_at timestamptz not null default now()
);

create table if not exists public.stream_destinations (
  user_id uuid primary key references auth.users(id) on delete cascade,
  rtmp_url text not null,
  key_ciphertext text not null,
  key_iv text not null,
  key_tag text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.streams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id uuid not null references public.videos(id) on delete restrict,
  status text not null default 'starting' check (status in ('starting','live','stopping','stopped','error')),
  resolution text not null default '1280x720',
  fps integer not null default 30,
  bitrate text not null default '2500k',
  error_message text,
  started_at timestamptz,
  stopped_at timestamptz,
  created_at timestamptz not null default now()
);

-- Database-level guarantee: no more than one active stream for each user.
create unique index if not exists one_active_stream_per_user
on public.streams(user_id)
where status in ('starting','live','stopping');

alter table public.videos enable row level security;
alter table public.stream_destinations enable row level security;
alter table public.streams enable row level security;

create policy "Users can view own videos" on public.videos for select to authenticated using (auth.uid() = user_id);
-- Video writes are performed by server routes after verifying the session and R2 object.
-- Destination table has no authenticated SELECT policy. Server routes use the service role only after verifying the caller.
create policy "Users can view own streams" on public.streams for select to authenticated using (auth.uid() = user_id);
-- Stream writes are performed by server routes after verifying the session.

grant select on public.videos to authenticated;
grant select on public.streams to authenticated;
