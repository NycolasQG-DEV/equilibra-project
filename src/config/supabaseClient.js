/**
 * Supabase Storage Adapter para o Equilibra
 * Conexão direta com PostgreSQL em nuvem via @supabase/supabase-js.
 *
 * Variáveis de ambiente:
 *   SUPABASE_URL              - URL do projeto (https://xxxx.supabase.co)
 *   SUPABASE_SERVICE_ROLE_KEY - Chave de serviço (para acesso backend seguro)
 *   SUPABASE_KEY              - Chave de fallback (caso service role não seja informada)
 */

const { createClient } = require('@supabase/supabase-js');

const TABLES = ['accounts', 'organizations', 'members', 'groups', 'surveys', 'reports', 'invitations', 'responses', 'sessions', 'management', 'evidences'];

let client = null;
let syncStats = { pending: 0, lastError: null, lastSyncedAt: null };

function isEnabled() {
  if (process.env.NODE_ENV === 'test' || process.env.SUPABASE_DISABLE_SYNC === 'true') {
    return false;
  }
  if (process.env.EQUILIBRA_DATA_DIR && (process.env.EQUILIBRA_DATA_DIR.includes('equilibra-') || process.env.EQUILIBRA_DATA_DIR.includes('tmp'))) {
    return false;
  }
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY;
  return Boolean(url && key);
}

function getClient() {
  if (!isEnabled()) return null;
  if (!client) {
    const url = process.env.SUPABASE_URL.trim();
    const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY).trim();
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
async function loadAll() {
  const sb = getClient();
  if (!sb) return null;

  // Busca todas as tabelas em PARALELO para reduzir tempo de inicialização.
  // Timeout global de 20s — suficiente mesmo com latência alta no cold start.
  const TIMEOUT_MS = 20000;

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error(`Timeout ao conectar ao Supabase (${TIMEOUT_MS / 1000}s)`)), TIMEOUT_MS)
  );

  const fetchPromise = (async () => {
    const entries = await Promise.all(
      TABLES.map(async (table) => {
        try {
          const { data, error } = await sb.from(table).select('id, data');
          if (error) {
            // PGRST205 = tabela inexistente no schema cache — aviso, não erro fatal
            const level = error.code === 'PGRST205' ? 'warn' : 'warn';
            console[level](`[Supabase] Aviso ao ler tabela "${table}": ${error.message}`);
            return [table, []];
          }
          const rows = (data || []).map((row) => ({
            ...row.data,
            id: row.id || row.data?.id
          }));
          console.log(`[Supabase] "${table}" carregada — ${rows.length} registro(s).`);
          return [table, rows];
        } catch (err) {
          console.error(`[Supabase] Erro ao carregar "${table}":`, err.message);
          return [table, []];
        }
      })
    );
    return Object.fromEntries(entries);
  })();

  return Promise.race([fetchPromise, timeoutPromise]);
}

/**
 * Sincroniza uma coleção inteira com o Supabase.
 * Realiza upsert dos itens vigentes E deleta do banco qualquer item que tenha sido removido.
 * @param {string} table
 * @param {Array} items
 */
async function syncCollection(table, items) {
  const sb = getClient();
  if (!sb || !TABLES.includes(table)) return;

  if (!Array.isArray(items) || items.length === 0) {
    // Se a coleção foi esvaziada, remove todos os registros da tabela no Supabase
    try {
      const { error } = await sb.from(table).delete().neq('id', '___non_existent___');
      if (error) {
        console.error(`[Supabase] Erro ao limpar tabela "${table}":`, error.message);
      }
    } catch (err) {
      console.error(`[Supabase] Falha ao limpar tabela "${table}":`, err.message);
    }
    return;
  }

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
    if (error) {
      console.error(`[Supabase] Erro ao persistir lote em "${table}":`, error.message);
    }
  }

  // 2. Reconciliação de deleção: busca todos os IDs existentes no banco e remove os órfãos
  try {
    let allDbIds = [];
    let from = 0;
    const pageSize = 1000;
    while (true) {
      const { data: idBatch, error: idErr } = await sb
        .from(table)
        .select('id')
        .range(from, from + pageSize - 1);
      if (idErr || !idBatch || idBatch.length === 0) break;
      allDbIds.push(...idBatch.map((r) => r.id));
      if (idBatch.length < pageSize) break;
      from += pageSize;
    }

    const idsToDelete = allDbIds.filter((id) => !targetIds.has(id));
    if (idsToDelete.length > 0) {
      console.log(`[Supabase] Removendo ${idsToDelete.length} registro(s) excluído(s) da tabela "${table}"...`);
      await deleteByIds(table, idsToDelete);
    }
  } catch (err) {
    console.error(`[Supabase] Falha na reconciliação de deleções em "${table}":`, err.message);
  }
}

/**
 * Deleta um registro específico pelo seu ID no Supabase.
 * @param {string} table
 * @param {string} id
 */
async function deleteById(table, id) {
  const sb = getClient();
  if (!sb || !TABLES.includes(table) || !id) return;
  try {
    const { error } = await sb.from(table).delete().eq('id', String(id));
    if (error) {
      console.error(`[Supabase] Erro ao deletar "${id}" de "${table}":`, error.message);
    }
  } catch (err) {
    console.error(`[Supabase] Falha ao deletar "${id}" de "${table}":`, err.message);
  }
}

/**
 * Deleta uma lista de registros pelos seus IDs no Supabase em lotes seguros.
 * @param {string} table
 * @param {string[]} ids
 */
async function deleteByIds(table, ids) {
  const sb = getClient();
  if (!sb || !TABLES.includes(table) || !Array.isArray(ids) || ids.length === 0) return;
  const uniqueIds = [...new Set(ids.map(String))];
  const BATCH_SIZE = 100;
  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    const batch = uniqueIds.slice(i, i + BATCH_SIZE);
    try {
      const { error } = await sb.from(table).delete().in('id', batch);
      if (error) {
        console.error(`[Supabase] Erro ao deletar lote de IDs em "${table}":`, error.message);
      }
    } catch (err) {
      console.error(`[Supabase] Falha ao deletar lote de IDs em "${table}":`, err.message);
    }
  }
}

/**
 * Deleta registros filtrados por uma coluna/campo JSONB.
 * @param {string} table
 * @param {string} fieldPath Ex: 'data->>surveyId' ou 'data->>accountId'
 * @param {string} value
 */
async function deleteByJsonField(table, fieldPath, value) {
  const sb = getClient();
  if (!sb || !TABLES.includes(table) || !fieldPath || !value) return;
  try {
    const { error } = await sb.from(table).delete().filter(fieldPath, 'eq', String(value));
    if (error) {
      console.error(`[Supabase] Erro ao deletar onde ${fieldPath} = ${value} em "${table}":`, error.message);
    }
  } catch (err) {
    console.error(`[Supabase] Falha ao deletar onde ${fieldPath} = ${value} em "${table}":`, err.message);
  }
}

/**
 * Remove registros órfãos que possam ter sobrado de operações anteriores no Supabase.
 */
async function purgeOrphans() {
  const sb = getClient();
  if (!sb) return;
  try {
    const data = await loadAll();
    if (!data) return;
    const accountIds = new Set((data.accounts || []).map((a) => a.id));
    const surveyIds = new Set((data.surveys || []).map((s) => s.id));

    const orphanedSurveys = (data.surveys || []).filter((s) => s.accountId && !accountIds.has(s.accountId)).map((s) => s.id);
    const orphanedInvites = (data.invitations || []).filter((i) => i.surveyId && !surveyIds.has(i.surveyId)).map((i) => i.id);
    const orphanedResponses = (data.responses || []).filter((r) => r.surveyId && !surveyIds.has(r.surveyId)).map((r) => r.id);
    const orphanedReports = (data.reports || []).filter((r) => r.surveyId && !surveyIds.has(r.surveyId)).map((r) => r.id);

    if (orphanedSurveys.length > 0) await deleteByIds('surveys', orphanedSurveys);
    if (orphanedInvites.length > 0) await deleteByIds('invitations', orphanedInvites);
    if (orphanedResponses.length > 0) await deleteByIds('responses', orphanedResponses);
    if (orphanedReports.length > 0) await deleteByIds('reports', orphanedReports);

    if (orphanedSurveys.length || orphanedInvites.length || orphanedResponses.length || orphanedReports.length) {
      console.log(`[Supabase] Limpeza de órfãos concluída: ${orphanedSurveys.length} pesquisas, ${orphanedInvites.length} convites, ${orphanedResponses.length} respostas, ${orphanedReports.length} relatórios.`);
    }
  } catch (err) {
    console.error('[Supabase] Erro ao limpar órfãos:', err.message);
  }
}

/**
 * Sincroniza apenas o diff (inseridos, alterados e removidos) entre o estado anterior e o novo.
 */
async function syncDiff(table, previousItems = [], nextItems = []) {
  const sb = getClient();
  if (!sb || !TABLES.includes(table)) return;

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
    await deleteByIds(table, toDelete);
  }
}

async function syncManyDiff(prevCache = {}, changes = {}) {
  const sb = getClient();
  if (!sb) return;
  syncStats.pending += 1;
  const maxAttempts = 3;
  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        await Promise.all(
          Object.entries(changes).map(([table, items]) =>
            syncDiff(table, prevCache[table] || [], items)
          )
        );
        syncStats.lastError = null;
        syncStats.lastSyncedAt = new Date().toISOString();
        return;
      } catch (err) {
        syncStats.lastError = err.message;
        if (attempt === maxAttempts) {
          console.error('[Supabase] Falha definitiva ao sincronizar diff:', err.message);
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
  await Promise.allSettled(promises);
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
  purgeOrphans,
  TABLES
};

