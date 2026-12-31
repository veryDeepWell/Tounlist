begin;
lock table public.todos in access exclusive mode;
do $$
begin
  if exists (select 1 from public.todos where id <> 1 or title <> 'Tónlist connection check') then
    raise exception 'Unexpected data in todos';
  end if;
end $$;
drop table public.todos;
commit;
