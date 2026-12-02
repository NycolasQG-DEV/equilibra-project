const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const testFiles = fs.readdirSync(path.join(__dirname, '..', 'tests'))
  .filter((file) => file.endsWith('.test.js'))
  .map((file) => path.join('tests', file));

const result = spawnSync(
  process.execPath,
  ['--import', 'tsx', '--test', ...testFiles],
  {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'test' },
    stdio: 'inherit',
  }
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
