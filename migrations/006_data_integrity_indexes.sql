-- Rejeita conflitos existentes sem remover ou escolher registros automaticamente.
do $$
begin
  if exists (
    select coalesce(nullif(data->>'organizationId', ''), data->>'id'), lower(btrim(data->>'email'))
    from accounts
    where nullif(btrim(data->>'email'), '') is not null
    group by coalesce(nullif(data->>'organizationId', ''), data->>'id'), lower(btrim(data->>'email'))
    having count(*) > 1
  ) then
    raise exception 'Migração 006 interrompida: existem contas com e-mail duplicado.';
  end if;

  if exists (
    select data->>'accountId', lower(btrim(data->>'name'))
    from groups
    where nullif(btrim(data->>'accountId'), '') is not null
      and nullif(btrim(data->>'name'), '') is not null
    group by data->>'accountId', lower(btrim(data->>'name'))
    having count(*) > 1
  ) then
    raise exception 'Migração 006 interrompida: existem grupos com nomes duplicados na mesma empresa.';
  end if;

  if exists (
    select data->>'ownerAccountId', upper(regexp_replace(data->>'cnpj', '[^A-Za-z0-9]', '', 'g'))
    from organizations
    where nullif(btrim(data->>'cnpj'), '') is not null
    group by data->>'ownerAccountId', upper(regexp_replace(data->>'cnpj', '[^A-Za-z0-9]', '', 'g'))
    having count(*) > 1
  ) then
    raise exception 'Migração 006 interrompida: existem empresas com CNPJ duplicado na mesma conta.';
  end if;

  if exists (
    select data->>'accountId', lower(btrim(data->>'email'))
    from members
    where nullif(btrim(data->>'accountId'), '') is not null
      and nullif(btrim(data->>'email'), '') is not null
    group by data->>'accountId', lower(btrim(data->>'email'))
    having count(*) > 1
  ) then
    raise exception 'Migração 006 interrompida: existem colaboradores com e-mail duplicado na mesma empresa.';
  end if;
end;
$$;

create unique index if not exists ux_accounts_email_normalized
  on accounts ((coalesce(nullif(data->>'organizationId', ''), data->>'id')), (lower(btrim(data->>'email'))))
  where nullif(btrim(data->>'email'), '') is not null;

create unique index if not exists ux_groups_account_name
  on groups ((data->>'accountId'), (lower(btrim(data->>'name'))))
  where nullif(btrim(data->>'accountId'), '') is not null
    and nullif(btrim(data->>'name'), '') is not null;

create unique index if not exists ux_organizations_owner_cnpj
  on organizations ((data->>'ownerAccountId'), (upper(regexp_replace(data->>'cnpj', '[^A-Za-z0-9]', '', 'g'))))
  where nullif(btrim(data->>'cnpj'), '') is not null;

create unique index if not exists ux_members_account_email
  on members ((data->>'accountId'), (lower(btrim(data->>'email'))))
  where nullif(btrim(data->>'accountId'), '') is not null
    and nullif(btrim(data->>'email'), '') is not null;
