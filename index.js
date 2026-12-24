'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const rustBin = path.join(__dirname, 'portfolio-server');

if (process.platform === 'linux' && fs.existsSync(rustBin)) {
  try {
    fs.chmodSync(rustBin, 0o755);
  } catch {
    // Ignore chmod error if already executable
  }

  const child = spawn(rustBin, [], {
    cwd: __dirname,
    env: process.env,
    stdio: 'inherit'
  });

  const forward = (sig) => {
    if (!child.killed) child.kill(sig);
  };
  process.on('SIGINT', () => forward('SIGINT'));
  process.on('SIGTERM', () => forward('SIGTERM'));

  child.on('exit', (code) => {
    process.exit(code ?? 0);
  });
} else {
  require('./server.js');
}
