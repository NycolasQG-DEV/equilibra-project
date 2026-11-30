-- ====================================================================
-- MIGRATION 003: Consultoria Multi-Empresa, GHE e Matriz PGR (NR-1)
-- ====================================================================

create table if not exists organizations (
  id text primary key,
  data jsonb not null,
  created_at timestamptz default timezone('utc'::text, now()) not null,
  updated_at timestamptz default timezone('utc'::text, now()) not null
);

create index if not exists idx_organizations_owner on organizations ((data->>'ownerAccountId'));
create index if not exists idx_organizations_cnpj on organizations ((data->>'cnpj'));

alter table organizations enable row level security;
