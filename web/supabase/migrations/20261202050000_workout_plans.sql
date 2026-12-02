-- Guided workout plans and the record of each plan run.
-- Applied to the FormPulse Supabase project on 2026-12-02 (migrations
-- "workout_plans" and "workout_session_results").

create table public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null,
  name text not null check (char_length(name) between 1 and 60),
  steps jsonb not null check (jsonb_typeof(steps) = 'array'),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id text not null,
  plan_client_id text,
  plan_name text not null,
  started_at timestamptz not null,
  finished_at timestamptz,
  total_sets integer not null default 0,
  completed_sets integer not null default 0,
  valid_reps integer not null default 0,
  partial_reps integer not null default 0,
  form_score integer,
  set_client_ids text[] not null default '{}',
  results jsonb not null default '[]'::jsonb check (jsonb_typeof(results) = 'array'),
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);

create index workout_sessions_user_started on public.workout_sessions (user_id, started_at desc);

alter table public.workout_plans enable row level security;
alter table public.workout_sessions enable row level security;

create policy "own plans select" on public.workout_plans for select to authenticated using ((select auth.uid()) = user_id);
create policy "own plans insert" on public.workout_plans for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own plans update" on public.workout_plans for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own plans delete" on public.workout_plans for delete to authenticated using ((select auth.uid()) = user_id);

create policy "own workouts select" on public.workout_sessions for select to authenticated using ((select auth.uid()) = user_id);
create policy "own workouts insert" on public.workout_sessions for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own workouts update" on public.workout_sessions for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own workouts delete" on public.workout_sessions for delete to authenticated using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.workout_plans, public.workout_sessions to authenticated;
