-- The security hardening (20261102120000) lets the app update only a few
-- profile columns, so online status, streak and achievements are reported
-- through this function instead of widening those grants. It only touches the
-- caller's own row. Values are self-reported: show them to friends, never use
-- them to unlock anything.
create or replace function public.report_my_progress(
  p_current_streak integer default null,
  p_longest_streak integer default null,
  p_achievements text[] default null
)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if cardinality(p_achievements) > 200
     or exists (select 1 from unnest(p_achievements) a where a is null or a !~ '^[a-z0-9_]{1,40}$') then
    raise exception 'Invalid achievements';
  end if;

  update public.profiles p set
    last_seen_at = now(),
    -- coalesce first: least/greatest ignore nulls, so a plain ping would change these.
    current_streak = least(greatest(coalesce(p_current_streak, p.current_streak), 0), 5000),
    longest_streak = greatest(p.longest_streak, least(coalesce(p_longest_streak, 0), 5000)),
    -- Merge: a new phone starts with an empty list and must not erase yours.
    unlocked_achievements = case when p_achievements is null then p.unlocked_achievements else (
      select coalesce(jsonb_agg(x order by x), '[]'::jsonb) from (
        select jsonb_array_elements_text(p.unlocked_achievements) as x
        union
        select unnest(p_achievements)
      ) merged
    ) end
  where p.id = auth.uid();
end;
$$;

revoke all on function public.report_my_progress(integer, integer, text[]) from public, anon;
grant execute on function public.report_my_progress(integer, integer, text[]) to authenticated;
