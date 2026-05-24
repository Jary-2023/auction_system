const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const backendDir = path.join(root, 'backend');
const frontendDir = path.join(root, 'frontend');

function exists(p) {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

function runChecked(cmd, args, cwd, title) {
  const result = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: false
  });

  if (result.status !== 0) {
    console.error(`\\n[${title}] failed with exit code ${result.status}.`);
    process.exit(result.status || 1);
  }
}

function startProcess(command, args, cwd, name) {
  const child = spawn(command, args, {
    cwd,
    stdio: 'inherit',
    shell: false,
    windowsHide: false
  });

  child.on('exit', (code) => {
    console.log(`\\n[${name}] exited with code ${code}`);
  });

  child.on('error', (err) => {
    console.error(`\\n[${name}] failed to start:`, err.message);
  });

  return child;
}

function openBrowser(url) {
  spawn('cmd.exe', ['/c', 'start', '', url], {
    detached: true,
    stdio: 'ignore'
  }).unref();
}

function ensureDeps() {
  if (!exists(path.join(backendDir, 'node_modules'))) {
    console.log('Installing backend dependencies...');
    runChecked('cmd.exe', ['/c', 'npm', 'install'], backendDir, 'backend npm install');
  }

  if (!exists(path.join(frontendDir, 'node_modules'))) {
    console.log('Installing frontend dependencies...');
    runChecked('cmd.exe', ['/c', 'npm', 'install'], frontendDir, 'frontend npm install');
  }
}

function main() {
  if (!exists(backendDir) || !exists(frontendDir)) {
    console.error('Cannot find backend/frontend folders next to this launcher.');
    process.exit(1);
  }

  ensureDeps();

  console.log('Starting backend...');
  const backend = startProcess('cmd.exe', ['/c', 'npm', 'start'], backendDir, 'backend');

  setTimeout(() => {
    console.log('Starting frontend...');
    startProcess('cmd.exe', ['/c', 'npm', 'start'], frontendDir, 'frontend');
  }, 3000);

  setTimeout(() => {
    openBrowser('http://localhost:3000');
  }, 8000);

  const shutdown = () => {
    try {
      backend.kill();
    } catch {}
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
