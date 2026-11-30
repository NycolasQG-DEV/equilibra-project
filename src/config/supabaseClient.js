/**
 * Supabase Storage Adapter para o Equilibra
 * Conexão direta com PostgreSQL em nuvem via @supabase/supabase-js.
 *
 * Variáveis de ambiente:
 *   SUPABASE_URL              - URL do projeto (https://xxxx.supabase.co)
 *   SUPABASE_SERVICE_ROLE_KEY - Chave de serviço (para acesso backend seguro)
 *   SUPABASE_SERVICE_ROLE_KEY - Chave privada usada apenas no servidor
 */

const { createClient } = require('@supabase/supabase-js');

const TABLES = ['accounts', 'organizations', 'members', 'groups', 'surveys', 'reports', 'invitations', 'responses', 'sessions', 'management', 'evidences'];

let client = null;
let syncStats = { pending: 0, lastError: null, lastSyncedAt: null };

function isEnabled() {
  if (process.env.NODE_ENV === 'test' || process.env.SUPABASE_DISABLE_SYNC === 'true' || process.env.EQUILIBRA_DATA_DIR) return false;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(url && key);
}

function getClient() {
  if (!isEnabled()) return null;
  if (!client) {
    const url = process.env.SUPABASE_URL.trim();
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
    client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false }
    });
  }
  return client;
}

/**
 * Carrega todas as coleções do Supabase para memória inicial.
 * @returns {Promise<Record<string, Array>>}
 */
async function loadTable(sb, table, pageSize) {
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await sb
      .from(table)
      .select('id, data')
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`[Supabase] Falha ao ler tabela "${table}": ${error.message}`);
    if (!Array.isArray(data)) throw new Error(`[Supabase] Resposta inválida ao ler tabela "${table}".`);
    rows.push(...data.map((row) => ({ ...row.data, id: row.id || row.data?.id })));
    if (data.length < pageSize) return rows;
  }
}

async function loadAll(sb = getClient(), { pageSize = 1000, timeoutMs = 20000 } = {}) {
  if (!sb) return null;
  if (!Number.isInteger(pageSize) || pageSize < 1) throw new Error('O tamanho da página do Supabase deve ser positivo.');
  let timeout;
  try {
    return await Promise.race([
      Promise.all(TABLES.map(async (table) => {
        const rows = await loadTable(sb, table, pageSize);
        console.log(`[Supabase] "${table}" carregada — ${rows.length} registro(s).`);
        return [table, rows];
      })).then(Object.fromEntries),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error(`Timeout ao conectar ao Supabase (${timeoutMs / 1000}s)`)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Sincroniza uma coleção inteira com o Supabase.
 * Realiza upsert dos itens vigentes E deleta do banco qualquer item que tenha sido removido.
 * @param {string} table
 * @param {Array} items
 */
async function syncCollection(table, items, sb = getClient()) {
  if (!TABLES.includes(table)) throw new Error(`Tabela Supabase desconhecida: "${table}".`);
  if (!Array.isArray(items)) throw new Error(`Coleção inválida para sincronizar: "${table}".`);
  if (!sb) return;

  // Prepara registros para upsert
  const rows = items.map((item, index) => {
    // Garante identificador único consistente
    const rowId = String(item.id || item.tokenHash || `${table}-${index}`);
    return {
      id: rowId,
      data: item,
      updated_at: new Date().toISOString()
    };
  });

  const targetIds = new Set(rows.map((r) => r.id));

  // 1. Executa upsert em lotes de 100 para evitar limites de payload
  const BATCH_SIZE = 100;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const { error } = await sb.from(table).upsert(batch, { onConflict: 'id' });
    if (error) throw new Error(`Upsert "${table}": ${error.message}`);
  }

  // 2. Reconciliação de deleção: busca todos os IDs existentes no banco e remove os órfãos
  const allDbIds = [];
  for (let from = 0; ; from += 1000) {
    const { data: idBatch, error } = await sb
      .from(table)
      .select('id')
      .range(from, from + 999);
    if (error) throw new Error(`Falha ao listar IDs de "${table}": ${error.message}`);
    if (!Array.isArray(idBatch)) throw new Error(`Resposta inválida ao listar IDs de "${table}".`);
    allDbIds.push(...idBatch.map((row) => row.id));
    if (idBatch.length < 1000) break;
  }

  const idsToDelete = allDbIds.filter((id) => !targetIds.has(id));
  if (idsToDelete.length > 0) await deleteByIds(table, idsToDelete, sb);
}

/**
 * Deleta um registro específico pelo seu ID no Supabase.
 * @param {string} table
 * @param {string} id
 */
async function deleteById(table, id, sb = getClient()) {
  if (!TABLES.includes(table)) throw new Error(`Tabela Supabase desconhecida: "${table}".`);
  if (!sb || !id) return;
  const { error } = await sb.from(table).delete().eq('id', String(id));
  if (error) throw new Error(`Falha ao deletar "${id}" de "${table}": ${error.message}`);
}

/**
 * Deleta uma lista de registros pelos seus IDs no Supabase em lotes seguros.
 * @param {string} table
 * @param {string[]} ids
 */
async function deleteByIds(table, ids, sb = getClient()) {
  if (!TABLES.includes(table)) throw new Error(`Tabela Supabase desconhecida: "${table}".`);
  if (!sb || !Array.isArray(ids) || ids.length === 0) return;
  const uniqueIds = [...new Set(ids.map(String))];
  const BATCH_SIZE = 100;
  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    const batch = uniqueIds.slice(i, i + BATCH_SIZE);
    const { error } = await sb.from(table).delete().in('id', batch);
    if (error) throw new Error(`Falha ao deletar lote de "${table}": ${error.message}`);
  }
}

/**
 * Deleta registros filtrados por uma coluna/campo JSONB.
 * @param {string} table
 * @param {string} fieldPath Ex: 'data->>surveyId' ou 'data->>accountId'
 * @param {string} value
 */
async function deleteByJsonField(table, fieldPath, value, sb = getClient()) {
  if (!TABLES.includes(table)) throw new Error(`Tabela Supabase desconhecida: "${table}".`);
  if (!sb || !fieldPath || !value) return;
  const { error } = await sb.from(table).delete().filter(fieldPath, 'eq', String(value));
  if (error) throw new Error(`Falha ao deletar em "${table}": ${error.message}`);
}

/**
 * Sincroniza apenas o diff (inseridos, alterados e removidos) entre o estado anterior e o novo.
 */
async function syncDiff(table, previousItems = [], nextItems = [], sb = getClient()) {
  if (!TABLES.includes(table)) throw new Error(`Tabela Supabase desconhecida: "${table}".`);
  if (!sb) return;

  const rowKey = (item, idx) => String(item.id || item.tokenHash || `${table}-${idx}`);
  const prevMap = new Map();
  (previousItems || []).forEach((item, idx) => {
    prevMap.set(rowKey(item, idx), JSON.stringify(item));
  });

  const nextMap = new Map();
  const toUpsert = [];
  const now = new Date().toISOString();

  (nextItems || []).forEach((item, idx) => {
    const id = rowKey(item, idx);
    const serialized = JSON.stringify(item);
    nextMap.set(id, serialized);
    if (prevMap.get(id) !== serialized) {
      toUpsert.push({ id, data: item, updated_at: now });
    }
  });

  const toDelete = [];
  for (const id of prevMap.keys()) {
    if (!nextMap.has(id)) toDelete.push(id);
  }

  const BATCH_SIZE = 100;
  for (let i = 0; i < toUpsert.length; i += BATCH_SIZE) {
    const batch = toUpsert.slice(i, i + BATCH_SIZE);
    const { error } = await sb.from(table).upsert(batch, { onConflict: 'id' });
    if (error) throw new Error(`Upsert "${table}": ${error.message}`);
  }

  if (toDelete.length > 0) {
    await deleteByIds(table, toDelete, sb);
  }
}

async function syncManyDiff(prevCache = {}, changes = {}, sb = getClient()) {
  if (!sb) return;
  for (const table of Object.keys(changes)) {
    if (!TABLES.includes(table)) throw new Error(`Tabela Supabase desconhecida: "${table}".`);
  }
  syncStats.pending += 1;
  const maxAttempts = 3;
  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await Promise.all(
          Object.entries(changes).map(([table, items]) =>
            syncDiff(table, prevCache[table] || [], items, sb)
          )
        );
        syncStats.lastError = null;
        syncStats.lastSyncedAt = new Date().toISOString();
        return;
      } catch (err) {
        syncStats.lastError = err.message;
        if (attempt === maxAttempts) {
          console.error('[Supabase] Falha definitiva ao sincronizar diff:', err.message);
          throw err;
        } else {
          await new Promise((r) => setTimeout(r, attempt * 500));
        }
      }
    }
  } finally {
    syncStats.pending = Math.max(0, syncStats.pending - 1);
  }
}

function getSyncStats() {
  return { ...syncStats };
}

/**
 * Sincroniza múltiplas coleções com o Supabase.
 * @param {Record<string, Array>} changes
 */
async function syncMany(changes) {
  const sb = getClient();
  if (!sb) return;

  const promises = Object.entries(changes).map(([table, items]) => syncCollection(table, items));
  await Promise.all(promises);
}

module.exports = {
  isEnabled,
  getClient,
  loadAll,
  syncCollection,
  syncDiff,
  syncManyDiff,
  syncMany,
  getSyncStats,
  deleteById,
  deleteByIds,
  deleteByJsonField,
  TABLES
};

