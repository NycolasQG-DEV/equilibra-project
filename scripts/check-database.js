'use strict';

const fs = require('node:fs');
const path = require('node:path');
const supabase = require('../src/config/supabaseClient');

const directory = path.join(__dirname, '..', 'migrations');
const migrationFiles = fs.readdirSync(directory).filter((name) => name.endsWith('.sql')).sort();
const requiredTables = [...supabase.TABLES].sort();
const schema = migrationFiles.map((name) => fs.readFileSync(path.join(directory, name), 'utf8')).join('\n');
const missing = requiredTables.filter((table) => !new RegExp(`create\\s+table\\s+if\\s+not\\s+exists\\s+${table}\\b`, 'i').test(schema));
const invalidPolicy = migrationFiles.find((name) => /create\s+policy\s+if\s+not\s+exists/i.test(fs.readFileSync(path.join(directory, name), 'utf8')));
const numbered = migrationFiles.map((name) => Number(name.split('_', 1)[0]));
const sequenceValid = numbered.every((version, index) => version === index + 1);
const errors = [];

if (missing.length) errors.push(`Coleções sem tabela inicial: ${missing.join(', ')}`);
if (invalidPolicy) errors.push(`${invalidPolicy} usa sintaxe inválida para CREATE POLICY.`);
if (!sequenceValid) errors.push('Versões de migração precisam ser únicas e sequenciais, começando em 001.');
if (migrationFiles.some((name) => !/^\d{3,}_[a-z0-9_-]+\.sql$/i.test(name))) errors.push('Nome de migração inválido.');
if (supabase.isEnabled()) errors.push('Verificação local recusou executar com sincronização Supabase ativa.');

if (errors.length) {
  for (const error of errors) console.error(`[FALHA] ${error}`);
  process.exitCode = 1;
} else {
  console.log(`[OK] ${migrationFiles.length} migrações; ${requiredTables.length} coleções mapeadas; nenhuma conexão remota aberta.`);
}
