const fs = require('fs');

function loadEnvFile(filePath) {
  const out = {};
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      out[m[1]] = val;
    }
  } catch {}
  return out;
}

const prodEnv = loadEnvFile('/var/www/mig33/.env.production');

module.exports = {
  apps: [{
    name: 'mig33',
    script: 'server.js',
    cwd: '/var/www/mig33',
    node_args: '--max-old-space-size=640',
    kill_timeout: 6000,
    listen_timeout: 8000,
    env: {
      NODE_ENV: 'production',
      PORT: '3210',
      DB_FILE: '/var/www/mig33/mig33.db',
      ...prodEnv,
    },
    max_memory_restart: '750M',
  }]
};
