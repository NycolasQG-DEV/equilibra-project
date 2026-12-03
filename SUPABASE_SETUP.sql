-- Equilibra — configuração completa do banco Supabase
-- Cole o arquivo inteiro no SQL Editor do projeto Supabase e execute uma vez.
-- Seguro para reexecução: cria tabelas/índices ausentes e reaplica RLS/permissões.
-- O backend acessa estas tabelas com SUPABASE_SERVICE_ROLE_KEY.
-- Nunca coloque a service_role key no navegador, em VITE_* ou em repositório.

begin;

-- Mantém a API ativa, sem permitir que clientes criem objetos no schema.
grant usage on schema public to service_role;
revoke create on schema public from public, anon, authenticated;

-- Coleções usadas por src/config/supabaseClient.js.
-- Cada registro da aplicação fica em `data` (JSONB), com `id` como chave estável.
create table if not exists public.accounts (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint accounts_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.organizations (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organizations_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.members (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint members_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.groups (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint groups_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.surveys (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint surveys_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.reports (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reports_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.invitations (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invitations_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.responses (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint responses_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.sessions (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sessions_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.management (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint management_data_is_object check (jsonb_typeof(data) = 'object')
);

create table if not exists public.evidences (
  id text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint evidences_data_is_object check (jsonb_typeof(data) = 'object')
);

-- Índices usados nas consultas por conta, ciclo, estado e tokens.
create index if not exists idx_accounts_email on public.accounts ((data->>'email'));
create index if not exists idx_members_account on public.members ((data->>'accountId'));
create index if not exists idx_members_email on public.members ((lower(data->>'email')));
create index if not exists idx_groups_account on public.groups ((data->>'accountId'));
create index if not exists idx_surveys_account on public.surveys ((data->>'accountId'));
create index if not exists idx_surveys_status on public.surveys ((data->>'status'));
create index if not exists idx_invitations_survey on public.invitations ((data->>'surveyId'));
create index if not exists idx_invitations_token on public.invitations ((data->>'tokenHash'));
create index if not exists idx_responses_account on public.responses ((data->>'accountId'));
create index if not exists idx_responses_survey on public.responses ((data->>'surveyId'));
create index if not exists idx_reports_account on public.reports ((data->>'accountId'));
create index if not exists idx_reports_survey on public.reports ((data->>'surveyId'));
create index if not exists idx_sessions_token on public.sessions ((data->>'tokenHash'));
create index if not exists idx_evidences_account on public.evidences ((data->>'accountId'));
create index if not exists idx_evidences_survey on public.evidences ((data->>'surveyId'));

-- Unicidade de dados de negócio. Se houver duplicidades antigas, não apaga dados:
-- apenas informa e deixa a instalação terminar; corrija os registros e reexecute.
do $setup$
begin
  if not exists (
    select 1 from public.accounts
    where nullif(btrim(data->>'email'), '') is not null
    group by coalesce(nullif(data->>'organizationId', ''), data->>'id'), lower(btrim(data->>'email'))
    having count(*) > 1
  ) then
    create unique index if not exists ux_accounts_email_normalized
      on public.accounts ((coalesce(nullif(data->>'organizationId', ''), data->>'id')), (lower(btrim(data->>'email'))))
      where nullif(btrim(data->>'email'), '') is not null;
  else
    raise notice 'Equilibra: contas com e-mail duplicado; índice de unicidade de contas não foi criado.';
  end if;

  if not exists (
    select 1 from public.groups
    where nullif(btrim(data->>'accountId'), '') is not null
      and nullif(btrim(data->>'name'), '') is not null
    group by data->>'accountId', lower(btrim(data->>'name'))
    having count(*) > 1
  ) then
    create unique index if not exists ux_groups_account_name
      on public.groups ((data->>'accountId'), (lower(btrim(data->>'name'))))
      where nullif(btrim(data->>'accountId'), '') is not null
        and nullif(btrim(data->>'name'), '') is not null;
  else
    raise notice 'Equilibra: grupos com nomes duplicados; índice de unicidade de grupos não foi criado.';
  end if;

  if not exists (
    select 1 from public.organizations
    where nullif(btrim(data->>'cnpj'), '') is not null
    group by data->>'ownerAccountId', upper(regexp_replace(data->>'cnpj', '[^A-Za-z0-9]', '', 'g'))
    having count(*) > 1
  ) then
    create unique index if not exists ux_organizations_owner_cnpj
      on public.organizations ((data->>'ownerAccountId'), (upper(regexp_replace(data->>'cnpj', '[^A-Za-z0-9]', '', 'g'))))
      where nullif(btrim(data->>'cnpj'), '') is not null;
  else
    raise notice 'Equilibra: CNPJs duplicados na mesma conta; índice de unicidade de organizações não foi criado.';
  end if;

  if not exists (
    select 1 from public.members
    where nullif(btrim(data->>'accountId'), '') is not null
      and nullif(btrim(data->>'email'), '') is not null
    group by data->>'accountId', lower(btrim(data->>'email'))
    having count(*) > 1
  ) then
    create unique index if not exists ux_members_account_email
      on public.members ((data->>'accountId'), (lower(btrim(data->>'email'))))
      where nullif(btrim(data->>'accountId'), '') is not null
        and nullif(btrim(data->>'email'), '') is not null;
  else
    raise notice 'Equilibra: colaboradores com e-mail duplicado; índice de unicidade de colaboradores não foi criado.';
  end if;
end;
$setup$;

-- A API web do Equilibra não acessa o banco diretamente. Ela usa somente o servidor.
-- RLS bloqueia anon/authenticated; service_role fica restrito às variáveis do backend.
alter table public.accounts enable row level security;
alter table public.organizations enable row level security;
alter table public.members enable row level security;
alter table public.groups enable row level security;
alter table public.surveys enable row level security;
alter table public.reports enable row level security;
alter table public.invitations enable row level security;
alter table public.responses enable row level security;
alter table public.sessions enable row level security;
alter table public.management enable row level security;
alter table public.evidences enable row level security;

alter table public.accounts force row level security;
alter table public.organizations force row level security;
alter table public.members force row level security;
alter table public.groups force row level security;
alter table public.surveys force row level security;
alter table public.reports force row level security;
alter table public.invitations force row level security;
alter table public.responses force row level security;
alter table public.sessions force row level security;
alter table public.management force row level security;
alter table public.evidences force row level security;

-- Reaplicar políticas torna o script seguro para reexecução.
do $policies$
declare
  table_name text;
begin
  foreach table_name in array array[
    'accounts', 'organizations', 'members', 'groups', 'surveys', 'reports',
    'invitations', 'responses', 'sessions', 'management', 'evidences'
  ] loop
    execute format('drop policy if exists equilibra_backend_only on public.%I', table_name);
    execute format(
      'create policy equilibra_backend_only on public.%I for all to service_role using (true) with check (true)',
      table_name
    );
  end loop;
end;
$policies$;

revoke all on table
  public.accounts, public.organizations, public.members, public.groups,
  public.surveys, public.reports, public.invitations, public.responses,
  public.sessions, public.management, public.evidences
from public, anon, authenticated;

grant select, insert, update, delete on table
  public.accounts, public.organizations, public.members, public.groups,
  public.surveys, public.reports, public.invitations, public.responses,
  public.sessions, public.management, public.evidences
to service_role;

commit;
