'use strict';

// Compatibilidade com comando antigo; roda sequência versionada completa.
const path = require('node:path');
const envPath = path.join(__dirname, '..', '.env');
if (require('node:fs').existsSync(envPath)) process.loadEnvFile(envPath);

require('./run-migrations').createMigrationRunner().run().catch((error) => {
  console.error(`[FATAL] ${error.message}`);
  process.exitCode = 1;
});
