-- Friends: online/offline, a friend's public progress, and seconds held per
-- workout. Profiles stay readable by their owner only (RLS); friends read
-- each other through these SECURITY DEFINER functions, which check the
-- friendship first.

alter table public.workout_history
  add column if not exists hold_seconds bigint not null default 0;

-- Set by the app while it is open (src/lib/presence.ts). Separate from
-- last_active_at, which only Nearby users share.
alter table public.profiles
  add column if not exists last_seen_at timestamptz;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.friendships f
    where f.status = 'accepted'
      and ((f.requester_id = a and f.addressee_id = b)
        or (f.requester_id = b and f.addressee_id = a))
  ) and not exists (
    select 1 from public.blocks k
    where (k.blocker_id = a and k.blocked_id = b)
       or (k.blocker_id = b and k.blocked_id = a)
  );
$$;

-- My accepted friends with when they were last in the app.
create or replace function public.get_friends_presence()
returns table (user_id uuid, username text, last_seen_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select p.id, p.username, p.last_seen_at
  from public.friendships f
  join public.profiles p
    on p.id = case when f.requester_id = auth.uid() then f.addressee_id else f.requester_id end
  where f.status = 'accepted'
    and auth.uid() in (f.requester_id, f.addressee_id)
    and public.are_friends(auth.uid(), p.id)
  order by p.last_seen_at desc nulls last;
$$;

-- A friend's progress: totals, streak, achievements, recent workouts and
-- training days of the last 5 weeks. Only for yourself or a friend.
create or replace function public.get_friend_profile(p_user_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  result jsonb;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;
  if p_user_id <> me and not public.are_friends(me, p_user_id) then
    raise exception 'Only friends can see this profile.';
  end if;

  select jsonb_build_object(
    'username', p.username,
    'member_since', p.created_at,
    'last_seen_at', p.last_seen_at,
    'current_streak', coalesce(p.current_streak, 0),
    'longest_streak', coalesce(p.longest_streak, 0),
    'achievements', coalesce(p.unlocked_achievements, '[]'::jsonb),
    'workouts', (select count(*) from public.workout_history w where w.user_id = p.id),
    'total_reps', (select coalesce(sum(w.total_reps), 0) from public.workout_history w where w.user_id = p.id),
    'hold_seconds', (select coalesce(sum(w.hold_seconds), 0) from public.workout_history w where w.user_id = p.id),
    'calories', (select coalesce(sum(w.calories_burned), 0) from public.workout_history w where w.user_id = p.id),
    'training_days', (
      select coalesce(jsonb_agg(distinct (w.completed_at at time zone 'UTC')::date), '[]'::jsonb)
      from public.workout_history w
      where w.user_id = p.id and w.completed_at > now() - interval '35 days'
    ),
    'recent', (
      select coalesce(jsonb_agg(r order by r.completed_at desc), '[]'::jsonb)
      from (
        select w.completed_at, w.deck_id, w.total_reps, w.hold_seconds, w.duration_seconds
        from public.workout_history w
        where w.user_id = p.id
        order by w.completed_at desc
        limit 5
      ) r
    )
  ) into result
  from public.profiles p
  where p.id = p_user_id;

  return result;
end;
$$;

-- Internal helper: nobody may probe whether two other people are friends.
revoke all on function public.are_friends(uuid, uuid) from public, anon, authenticated;
revoke all on function public.get_friends_presence() from public, anon;
revoke all on function public.get_friend_profile(uuid) from public, anon;
grant execute on function public.get_friends_presence() to authenticated;
grant execute on function public.get_friend_profile(uuid) to authenticated;
