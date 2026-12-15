-- Flowlane: creates every table the app needs, in an empty Supabase project.
-- Run it once in the SQL Editor. It either completes fully or changes nothing.
-- The app reads and writes the tables through load_workspace() and save_workspace().
begin;

create table public.workspaces (
  user_id         uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  revision        integer not null default 1,
  active_board_id text,
  theme           text not null default 'light' check (theme in ('light', 'dark')),
  me              text not null default 'u1',
  updated_at      timestamptz not null default now()
);
comment on table public.workspaces is 'One row per user: settings, and the revision used to detect changes from another device.';

create table public.boards (
  user_id  uuid not null default auth.uid() references public.workspaces (user_id) on delete cascade,
  id       text not null,
  name     text not null,
  position integer not null,
  primary key (user_id, id)
);

create table public.board_columns (
  user_id   uuid not null default auth.uid(),
  board_id  text not null,
  id        text not null,
  title     text not null,
  collapsed boolean not null default false,
  position  integer not null,
  primary key (user_id, board_id, id),
  foreign key (user_id, board_id) references public.boards (user_id, id) on delete cascade
);

create table public.tasks (
  user_id     uuid not null default auth.uid(),
  board_id    text not null,
  id          text not null,
  column_id   text,
  title       text not null,
  description text not null default '',
  priority    text not null default 'medium' check (priority in ('urgent', 'high', 'medium', 'low')),
  assignee    text,
  due         date,
  labels      text[] not null default '{}',
  archived    boolean not null default false,
  position    integer not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, board_id, id),
  foreign key (user_id, board_id) references public.boards (user_id, id) on delete cascade,
  foreign key (user_id, board_id, column_id) references public.board_columns (user_id, board_id, id) on delete set null (column_id)
);
create index tasks_column_idx on public.tasks (user_id, board_id, column_id);

create table public.checklist_items (
  user_id  uuid not null default auth.uid(),
  board_id text not null,
  task_id  text not null,
  position integer not null,
  id       text not null,
  text     text not null,
  done     boolean not null default false,
  primary key (user_id, board_id, task_id, position),
  foreign key (user_id, board_id, task_id) references public.tasks (user_id, board_id, id) on delete cascade
);

create table public.comments (
  user_id    uuid not null default auth.uid(),
  board_id   text not null,
  task_id    text not null,
  position   integer not null,
  id         text not null,
  author     text,
  text       text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, board_id, task_id, position),
  foreign key (user_id, board_id, task_id) references public.tasks (user_id, board_id, id) on delete cascade
);

create table public.attachments (
  user_id  uuid not null default auth.uid(),
  board_id text not null,
  task_id  text not null,
  position integer not null,
  id       text not null,
  name     text not null,
  size     bigint not null default 0,
  primary key (user_id, board_id, task_id, position),
  foreign key (user_id, board_id, task_id) references public.tasks (user_id, board_id, id) on delete cascade
);
comment on table public.attachments is 'File names and sizes only. The files themselves are not stored.';

create table public.activity (
  user_id    uuid not null default auth.uid(),
  board_id   text not null,
  position   integer not null,
  id         text not null,
  who        text,
  text       text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, board_id, position),
  foreign key (user_id, board_id) references public.boards (user_id, id) on delete cascade
);

-- Each user can only reach their own rows; visitors who aren't signed in reach nothing.
do $$
declare t text;
begin
  foreach t in array array['workspaces','boards','board_columns','tasks','checklist_items','comments','attachments','activity'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "Users manage their own rows" on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
  end loop;
end $$;

-- Saves the whole app state in one transaction. Returns the new revision,
-- or null if p_revision is out of date (0 means "nothing saved yet").
create function public.save_workspace(p_data jsonb, p_revision integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_rev  integer;
begin
  if v_user is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if jsonb_typeof(p_data->'boards') is distinct from 'array' then raise exception 'Invalid workspace data' using errcode = '22023'; end if;
  if octet_length(p_data::text) > 5000000 then raise exception 'Workspace is too large' using errcode = '54000'; end if;

  if p_revision = 0 then
    insert into public.workspaces (user_id) values (v_user) on conflict (user_id) do nothing returning revision into v_rev;
  else
    update public.workspaces set revision = revision + 1 where user_id = v_user and revision = p_revision returning revision into v_rev;
  end if;
  if v_rev is null then return null; end if;

  update public.workspaces
     set active_board_id = p_data->>'activeBoardId', theme = coalesce(p_data->>'theme', 'light'),
         me = coalesce(p_data->>'me', 'u1'), updated_at = now()
   where user_id = v_user;

  delete from public.boards where user_id = v_user; -- cascades to everything below

  insert into public.boards (user_id, id, name, position)
  select v_user, b.v->>'id', b.v->>'name', b.n
    from jsonb_array_elements(p_data->'boards') with ordinality b(v, n);

  insert into public.board_columns (user_id, board_id, id, title, collapsed, position)
  select v_user, b->>'id', c.v->>'id', c.v->>'title', coalesce((c.v->>'collapsed')::boolean, false), c.n
    from jsonb_array_elements(p_data->'boards') b, jsonb_array_elements(b->'columns') with ordinality c(v, n);

  insert into public.tasks (user_id, board_id, id, column_id, title, description, priority, assignee, due, labels, archived, position, created_at, updated_at)
  select v_user, b->>'id', t.v->>'id',
         (select c->>'id' from jsonb_array_elements(b->'columns') c where c->>'id' = t.v->>'colId' limit 1),
         t.v->>'title', coalesce(t.v->>'desc', ''), t.v->>'priority', t.v->>'assignee',
         case when t.v->>'due' ~ '^\d{4}-\d{2}-\d{2}$' then (t.v->>'due')::date end,
         array(select jsonb_array_elements_text(t.v->'labels')),
         coalesce((t.v->>'archived')::boolean, false), t.n,
         to_timestamp((t.v->>'createdAt')::numeric / 1000), to_timestamp((t.v->>'updatedAt')::numeric / 1000)
    from jsonb_array_elements(p_data->'boards') b, jsonb_array_elements(b->'tasks') with ordinality t(v, n);

  insert into public.checklist_items (user_id, board_id, task_id, position, id, text, done)
  select v_user, b->>'id', t->>'id', k.n, k.v->>'id', coalesce(k.v->>'text', ''), coalesce((k.v->>'done')::boolean, false)
    from jsonb_array_elements(p_data->'boards') b, jsonb_array_elements(b->'tasks') t, jsonb_array_elements(t->'checklist') with ordinality k(v, n);

  insert into public.comments (user_id, board_id, task_id, position, id, author, text, created_at)
  select v_user, b->>'id', t->>'id', m.n, m.v->>'id', m.v->>'author', coalesce(m.v->>'text', ''), to_timestamp((m.v->>'at')::numeric / 1000)
    from jsonb_array_elements(p_data->'boards') b, jsonb_array_elements(b->'tasks') t, jsonb_array_elements(t->'comments') with ordinality m(v, n);

  insert into public.attachments (user_id, board_id, task_id, position, id, name, size)
  select v_user, b->>'id', t->>'id', a.n, a.v->>'id', coalesce(a.v->>'name', ''), coalesce((a.v->>'size')::bigint, 0)
    from jsonb_array_elements(p_data->'boards') b, jsonb_array_elements(b->'tasks') t, jsonb_array_elements(t->'attachments') with ordinality a(v, n);

  insert into public.activity (user_id, board_id, position, id, who, text, created_at)
  select v_user, b->>'id', a.n, a.v->>'id', a.v->>'who', coalesce(a.v->>'text', ''), to_timestamp((a.v->>'at')::numeric / 1000)
    from jsonb_array_elements(p_data->'boards') b, jsonb_array_elements(b->'activity') with ordinality a(v, n);

  return v_rev;
end $$;

-- Returns { data, revision } in the shape the app uses, or null if nothing is saved yet.
create function public.load_workspace()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('revision', w.revision, 'data', jsonb_build_object(
    'activeBoardId', w.active_board_id, 'theme', w.theme, 'me', w.me,
    'boards', coalesce((select jsonb_agg(jsonb_build_object(
      'id', b.id, 'name', b.name,
      'columns', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'collapsed', c.collapsed) order by c.position)
        from public.board_columns c where c.user_id = b.user_id and c.board_id = b.id), '[]'),
      'activity', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'who', a.who, 'text', a.text,
          'at', round(extract(epoch from a.created_at) * 1000)::bigint) order by a.position)
        from public.activity a where a.user_id = b.user_id and a.board_id = b.id), '[]'),
      'tasks', coalesce((select jsonb_agg(jsonb_build_object(
          'id', t.id, 'colId', t.column_id, 'title', t.title, 'desc', t.description, 'priority', t.priority,
          'assignee', t.assignee, 'due', coalesce(to_char(t.due, 'YYYY-MM-DD'), ''), 'labels', to_jsonb(t.labels), 'archived', t.archived,
          'createdAt', round(extract(epoch from t.created_at) * 1000)::bigint,
          'updatedAt', round(extract(epoch from t.updated_at) * 1000)::bigint,
          'checklist', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'text', k.text, 'done', k.done) order by k.position)
            from public.checklist_items k where k.user_id = t.user_id and k.board_id = t.board_id and k.task_id = t.id), '[]'),
          'comments', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'author', m.author, 'text', m.text,
              'at', round(extract(epoch from m.created_at) * 1000)::bigint) order by m.position)
            from public.comments m where m.user_id = t.user_id and m.board_id = t.board_id and m.task_id = t.id), '[]'),
          'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size) order by f.position)
            from public.attachments f where f.user_id = t.user_id and f.board_id = t.board_id and f.task_id = t.id), '[]')
        ) order by t.position) from public.tasks t where t.user_id = b.user_id and t.board_id = b.id), '[]')
    ) order by b.position) from public.boards b where b.user_id = w.user_id), '[]')))
  from public.workspaces w where w.user_id = (select auth.uid());
$$;

revoke execute on function public.save_workspace(jsonb, integer), public.load_workspace() from public, anon;
grant  execute on function public.save_workspace(jsonb, integer), public.load_workspace() to authenticated;

commit;

select table_name as created_tables from information_schema.tables where table_schema = 'public' order by 1;
