const fs = require('node:fs');
const path = require('node:path');

const rootDir = path.join(__dirname, '..');
const envPath = path.join(rootDir, '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envPath);
  } catch {
    // Ignore optional .env load failures when running in isolated environments
  }
}

const storage = require('../src/config/equilibraStorage');

const COLLECTIONS = [
  'accounts',
  'organizations',
  'members',
  'groups',
  'surveys',
  'invitations',
  'responses',
  'reports',
  'management',
  'evidences',
];

function createBackup(outputBaseDir = path.join(rootDir, 'backups')) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const targetDir = path.join(outputBaseDir, `backup-${stamp}`);
  fs.mkdirSync(targetDir, { recursive: true });

  const manifest = {
    createdAt: new Date().toISOString(),
    collections: {},
  };

  for (const name of COLLECTIONS) {
    const rows = storage.read(name);
    fs.writeFileSync(path.join(targetDir, `${name}.json`), JSON.stringify(rows, null, 2), 'utf8');
    manifest.collections[name] = rows.length;
  }

  fs.writeFileSync(path.join(targetDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  return { targetDir, manifest };
}

if (require.main === module) {
  const { targetDir, manifest } = createBackup(process.argv[2] || path.join(rootDir, 'backups'));
  console.log(`Backup concluído em ${targetDir}`);
  console.log(JSON.stringify(manifest.collections));
}

module.exports = { createBackup, COLLECTIONS };
