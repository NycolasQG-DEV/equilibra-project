const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const MIGRATIONS_DIR = path.join(ROOT, 'migrations');
const HISTORY_TABLE = 'equilibra_schema_migrations';

function loadProjectEnv() {
  const envPath = path.join(ROOT, '.env');
  if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envPath);
  }
}

function readMigrationFiles(directory = MIGRATIONS_DIR) {
  const files = fs.readdirSync(directory)
    .filter((file) => file.endsWith('.sql'))
    .sort((left, right) => left.localeCompare(right, 'en'));
  const versions = new Set();
  for (const file of files) {
    if (!/^\d{3,}_[a-z0-9_-]+\.sql$/i.test(file)) {
      throw new Error(`Nome de migração inválido: ${file}`);
    }
    const version = file.split('_', 1)[0];
    if (versions.has(version)) throw new Error(`Versão de migração duplicada: ${version}`);
    versions.add(version);
  }
  return files;
}

function getProjectConfig(env = process.env) {
  const url = String(env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const accessToken = String(env.SUPABASE_ACCESS_TOKEN || '').trim();
  const serviceRoleKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !accessToken || !serviceRoleKey) {
    throw new Error('Defina SUPABASE_URL, SUPABASE_ACCESS_TOKEN e SUPABASE_SERVICE_ROLE_KEY.');
  }

  let parsedUrl;
  try { parsedUrl = new URL(url); } catch { throw new Error('SUPABASE_URL inválida.'); }
  if (parsedUrl.protocol !== 'https:') throw new Error('SUPABASE_URL deve usar HTTPS.');
  const inferredRef = parsedUrl.hostname.endsWith('.supabase.co')
    ? parsedUrl.hostname.split('.')[0]
    : '';
  const projectRef = String(env.SUPABASE_PROJECT_REF || inferredRef).trim();
  if (!/^[a-z0-9]{10,30}$/i.test(projectRef)) {
    throw new Error('Defina SUPABASE_PROJECT_REF com o identificador do projeto.');
  }
  if (inferredRef && inferredRef !== projectRef) {
    throw new Error('SUPABASE_PROJECT_REF não corresponde ao SUPABASE_URL.');
  }
  return { url, projectRef, accessToken, serviceRoleKey };
}

function createMigrationRunner({ env = process.env, fetcher = fetch, migrationsDir = MIGRATIONS_DIR, log = console } = {}) {
  const config = getProjectConfig(env);
  const files = readMigrationFiles(migrationsDir);
  const managementUrl = `https://api.supabase.com/v1/projects/${config.projectRef}/database/query`;

  async function runSql(query, label) {
    const response = await fetcher(managementUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ query }),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 600);
      throw new Error(`${label} falhou (HTTP ${response.status}): ${detail}`);
    }
  }

  async function readHistory() {
    const endpoint = new URL(`/rest/v1/${HISTORY_TABLE}`, config.url);
    endpoint.searchParams.set('select', 'filename,sha256');
    const response = await fetcher(endpoint, {
      headers: {
        apikey: config.serviceRoleKey,
        Authorization: `Bearer ${config.serviceRoleKey}`,
        Accept: 'application/json',
      },
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 600);
      throw new Error(`Não foi possível ler histórico de migrações (HTTP ${response.status}): ${detail}`);
    }
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('Resposta inválida do histórico de migrações.');
    return new Map(rows.map((row) => [row.filename, row.sha256]));
  }

  async function ensureHistoryTable() {
    await runSql(`
      create table if not exists public.${HISTORY_TABLE} (
        filename text primary key,
        sha256 text not null,
        applied_at timestamptz not null default now()
      );
      alter table public.${HISTORY_TABLE} enable row level security;
      revoke all on table public.${HISTORY_TABLE} from anon, authenticated;
      grant all on table public.${HISTORY_TABLE} to service_role;
      notify pgrst, 'reload schema';
    `, 'Preparação do histórico de migrações');
  }

  async function run() {
    log.info(`[INFO] Projeto Supabase: ${config.projectRef}`);
    log.info(`[INFO] Migrações locais: ${files.length}`);
    await ensureHistoryTable();

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const sha256 = crypto.createHash('sha256').update(sql).digest('hex');
      const history = await readHistory();
      if (history.has(file)) {
        if (history.get(file) !== sha256) {
          throw new Error(`${file} já foi aplicada e seu conteúdo mudou. Crie uma nova migração.`);
        }
        log.info(`[OK] ${file} já aplicada.`);
        continue;
      }

      const escapedName = file.replace(/'/g, "''");
      const query = `
        begin;
        select pg_advisory_xact_lock(hashtext('equilibra_schema_migrations'));
        ${sql}
        insert into public.${HISTORY_TABLE} (filename, sha256)
        values ('${escapedName}', '${sha256}');
        commit;
      `;
      await runSql(query, file);
      log.info(`[OK] ${file} aplicada.`);
    }
    log.info('[OK] Banco atualizado.');
  }

  return { run };
}

if (require.main === module) {
  loadProjectEnv();
  try {
    createMigrationRunner().run().catch((error) => {
      console.error(`[FATAL] ${error.message}`);
      process.exitCode = 1;
    });
  } catch (error) {
    console.error(`[FATAL] ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { createMigrationRunner, getProjectConfig, readMigrationFiles };
