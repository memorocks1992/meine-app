create policy "BER forum posts are hidden from visitors"
on public.forum_posts as restrictive for select to anon, authenticated
using (club_slug is distinct from 'ber-security' or (select public.is_queue_admin()));

create policy "BER forum posts cannot be created"
on public.forum_posts as restrictive for insert to anon, authenticated
with check (club_slug is distinct from 'ber-security');

create policy "BER forum replies cannot be created"
on public.forum_comments as restrictive for insert to anon, authenticated
with check (
  exists (
    select 1 from public.forum_posts
    where id = forum_comments.post_id and club_slug is distinct from 'ber-security'
  )
);
