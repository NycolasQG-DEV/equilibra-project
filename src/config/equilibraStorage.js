const fs = require('node:fs');
const path = require('node:path');
const supabase = require('./supabaseClient');

const directory = process.env.EQUILIBRA_DATA_DIR || path.join(__dirname, '..', '..', 'data');
const files = Object.fromEntries(['accounts', 'organizations', 'members', 'groups', 'surveys', 'reports', 'invitations', 'responses', 'sessions', 'management', 'evidences'].map((name) => [name, path.join(directory, `${name}.json`)]));

let memoryCache = null;
let cloudSyncedCache = null;
let syncQueue = Promise.resolve();
let lastSyncTask = Promise.resolve();

/**
 * Carrega todos os dados do Supabase na inicialização do servidor.
 */
async function initSupabaseIfEnabled() {
  if (!supabase.isEnabled()) return false;
  try {
    console.log('[Storage] Carregando coleções do Supabase...');
    const data = await supabase.loadAll();
    if (data) {
      memoryCache = data;
      cloudSyncedCache = JSON.parse(JSON.stringify(data));
      syncQueue = Promise.resolve();
      lastSyncTask = Promise.resolve();
      console.log('✅ [Storage] Supabase conectado e sincronizado com sucesso!');
      return true;
    }
  } catch (err) {
    console.error('❌ [Storage] Falha ao conectar ao Supabase:', err.message);
  }
  return false;
}

function initializeStorage() {
  if (supabase.isEnabled()) return;
  fs.mkdirSync(directory, { recursive: true });
  for (const file of Object.values(files)) if (!fs.existsSync(file)) fs.writeFileSync(file, '[]\n', { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  const journal = path.join(directory, '.transaction.json');
  if (fs.existsSync(journal)) {
    const pending = JSON.parse(fs.readFileSync(journal, 'utf8'));
    for (const [name, value] of Object.entries(pending)) {
      if (!files[name]) throw new Error('Transação contém coleção desconhecida.');
      rawWrite(name, value);
    }
    fs.unlinkSync(journal);
  }
}

function read(name) {
  if (supabase.isEnabled()) {
    if (!memoryCache || !memoryCache[name]) {
      throw new Error(`[Storage] Coleção "${name}" indisponível: Supabase não inicializado.`);
    }
    return JSON.parse(JSON.stringify(memoryCache[name]));
  }
  initializeStorage();
  const raw = fs.readFileSync(files[name], 'utf8').replace(/^\uFEFF/, '');
  return JSON.parse(raw);
}

function backup() {
  try {
    const backupDirectory = path.join(directory, 'backups', new Date().toISOString().slice(0, 10));
    if (fs.existsSync(path.join(backupDirectory, '.complete'))) return backupDirectory;
    fs.mkdirSync(backupDirectory, { recursive: true, mode: 0o700 });
    for (const filename of [...Object.values(files), path.join(directory, '.identity-key')]) {
      if (fs.existsSync(filename)) fs.copyFileSync(filename, path.join(backupDirectory, path.basename(filename)));
    }
    fs.writeFileSync(path.join(backupDirectory, '.complete'), new Date().toISOString(), { mode: 0o600 });
    return backupDirectory;
  } catch (err) {
    console.error('[Storage] Aviso de backup ignorado:', err.message);
    return null;
  }
}

function rawWrite(name, value) {
  const temporary = `${files[name]}.${process.pid}.${Date.now()}-${Math.random().toString(36).slice(2, 7)}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
  try {
    fs.renameSync(temporary, files[name]);
  } catch (err) {
    if (err.code === 'EPERM' || err.code === 'EBUSY') {
      try {
        fs.copyFileSync(temporary, files[name]);
        fs.unlinkSync(temporary);
      } catch {
        fs.writeFileSync(files[name], `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 });
        try { fs.unlinkSync(temporary); } catch { }
      }
    } else {
      throw err;
    }
  }
}

function writeMany(changes) {
  for (const name of Object.keys(changes)) if (!files[name]) throw new Error('Coleção desconhecida.');

  // Modo PostgreSQL (Supabase): fila sequencial para evitar race conditions entre escritas
  if (supabase.isEnabled()) {
    if (!memoryCache || !cloudSyncedCache) {
      throw new Error('[Storage] Supabase ainda não foi inicializado; gravação cancelada.');
    }
    for (const [name, value] of Object.entries(changes)) {
      if (!Array.isArray(value)) throw new Error(`Coleção inválida: "${name}".`);
      memoryCache[name] = JSON.parse(JSON.stringify(value));
    }
    const nextSnapshot = JSON.parse(JSON.stringify(memoryCache));
    const task = syncQueue.then(async () => {
      await supabase.syncManyDiff(cloudSyncedCache, nextSnapshot);
      cloudSyncedCache = nextSnapshot;
    });
    task.catch(() => {});
    syncQueue = task.catch((err) => {
      console.error('[Supabase] Erro na persistência incremental:', err.message);
    });
    lastSyncTask = task;
    return task;
  }

  for (const [name, value] of Object.entries(changes)) {
    if (!Array.isArray(value)) throw new Error(`Coleção inválida: "${name}".`);
  }

  initializeStorage();
  backup();
  const journal = path.join(directory, '.transaction.json');
  const temporary = `${journal}.${process.pid}.${Date.now()}-${Math.random().toString(36).slice(2, 7)}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(changes), { encoding: 'utf8', mode: 0o600 });
  try {
    fs.renameSync(temporary, journal);
  } catch (err) {
    if (err.code === 'EPERM' || err.code === 'EBUSY') {
      try {
        fs.copyFileSync(temporary, journal);
        fs.unlinkSync(temporary);
      } catch {
        fs.writeFileSync(journal, JSON.stringify(changes), { encoding: 'utf8', mode: 0o600 });
        try { fs.unlinkSync(temporary); } catch { }
      }
    } else {
      throw err;
    }
  }

  for (const [name, value] of Object.entries(changes)) rawWrite(name, value);
  try {
    if (fs.existsSync(journal)) fs.unlinkSync(journal);
  } catch { }
}

function write(name, value) { writeMany({ [name]: value }); }

/**
 * Remove registros explicitamente do banco Supabase em segundo plano ou de forma direta.
 */
async function deleteDirectly(table, id) {
  if (supabase.isEnabled() && id) {
    await supabase.deleteById(table, id);
  }
}

async function deleteManyDirectly(table, ids) {
  if (supabase.isEnabled() && Array.isArray(ids) && ids.length > 0) {
    await supabase.deleteByIds(table, ids);
  }
}

function flush() {
  return lastSyncTask;
}

module.exports = {
  initializeStorage,
  initSupabaseIfEnabled,
  read,
  write,
  writeMany,
  flush,
  deleteDirectly,
  deleteManyDirectly,
  backup,
  directory,
  supabase
};
