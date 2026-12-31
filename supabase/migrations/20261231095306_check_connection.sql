create table public.todos (
  id integer primary key,
  title text not null
);
alter table public.todos enable row level security;
revoke all on table public.todos from public, anon, authenticated;
grant select on table public.todos to anon, authenticated;
create policy read_connection_test on public.todos
  for select to anon, authenticated using (id = 1);
insert into public.todos (id, title) values (1, 'Tónlist connection check');
