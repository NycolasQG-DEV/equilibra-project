'use strict';

/** Diagnóstico somente leitura. Não imprime chaves nem conteúdo das tabelas. */
const path = require('node:path');
const fs = require('node:fs');
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) process.loadEnvFile(envPath);

const { createClient } = require('@supabase/supabase-js');
const url = String(process.env.SUPABASE_URL || '').trim();
const key = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!url || !key) {
  console.error('[FALHA] Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const tables = require('../src/config/supabaseClient').TABLES;

async function checkTable(table) {
  let count = 0;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from(table).select('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    if (!Array.isArray(data)) throw new Error('Resposta inválida.');
    count += data.length;
    if (data.length < 1000) return count;
  }
}

async function checkDuplicateKeys(table, columns, keyFor) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client.from(table).select(columns).range(from, from + 999);
    if (error) throw new Error(error.message);
    if (!Array.isArray(data)) throw new Error('Resposta inválida.');
    rows.push(...data);
    if (data.length < 1000) return countDuplicates(rows, keyFor);
  }
}

function countDuplicates(rows, keyFor) {
  const counts = new Map();
  for (const row of rows) {
    const key = keyFor(row);
    if (key) counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.values()].filter((count) => count > 1).length;
}

async function main() {
  let failures = 0;
  const collections = {};
  console.log('Diagnóstico somente leitura do Supabase');
  for (const table of tables) {
    try {
      collections[table] = await checkTable(table);
      console.log(`[OK] ${table}: ${collections[table]} registros acessíveis`);
    } catch (error) {
      failures += 1;
      console.error(`[FALHA] ${table}: ${error.message}`);
    }
  }
  const duplicateChecks = [
    ['e-mails de contas por empresa', 'accounts', 'id,email:data->>email,organizationId:data->>organizationId', (row) => row.email && `${row.organizationId || row.id}\0${String(row.email).trim().toLowerCase()}`],
    ['nomes de grupos por empresa', 'groups', 'id,accountId:data->>accountId,name:data->>name', (row) => row.accountId && row.name && `${row.accountId}\0${String(row.name).trim().toLocaleLowerCase('pt-BR')}`],
    ['CNPJs por conta', 'organizations', 'id,ownerAccountId:data->>ownerAccountId,cnpj:data->>cnpj', (row) => row.ownerAccountId && row.cnpj && `${row.ownerAccountId}\0${String(row.cnpj).replace(/[^a-z0-9]/gi, '').toUpperCase()}`],
    ['e-mails de colaboradores por empresa', 'members', 'id,accountId:data->>accountId,email:data->>email', (row) => row.accountId && row.email && `${row.accountId}\0${String(row.email).trim().toLowerCase()}`],
  ];
  if (duplicateChecks.every(([, table]) => Object.hasOwn(collections, table))) {
    for (const [label, table, columns, keyFor] of duplicateChecks) {
      const duplicateCount = await checkDuplicateKeys(table, columns, keyFor);
      if (duplicateCount) {
        failures += 1;
        console.error(`[FALHA] ${duplicateCount} conflito(s): ${label}. Migração de unicidade aguarda análise manual.`);
      } else {
        console.log(`[OK] Sem duplicidades: ${label}.`);
      }
    }
  }
  if (failures) process.exitCode = 1;
  else console.log(`[OK] Todas as ${tables.length} tabelas responderam.`);
}

const timeout = setTimeout(() => {
  console.error('[FALHA] Diagnóstico excedeu 30 segundos.');
  process.exit(2);
}, 30000);
main().catch((error) => { console.error(`[FATAL] ${error.message}`); process.exitCode = 1; }).finally(() => clearTimeout(timeout));
