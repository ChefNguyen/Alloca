#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const IS_WIN = process.platform === 'win32';

const args = new Set(process.argv.slice(2));
if (args.has('--help') || args.has('-h')) {
  console.log(`Usage: node scripts/dev.mjs [options]

Starts Alloca backend (Spring Boot) and frontend (Vite) from the repository root.

Options:
  --backend-only    Start only the backend service
  --frontend-only   Start only the frontend service
  --no-install      Skip automatic npm install when frontend/node_modules is missing
  --dry-run         Validate environment and print commands without starting services
  -h, --help        Show this help message`);
  process.exit(0);
}

const runBackend = !args.has('--frontend-only');
const runFrontend = !args.has('--backend-only');
const skipInstall = args.has('--no-install');
const dryRun = args.has('--dry-run');

if (!runBackend && !runFrontend) {
  console.error('Cannot pass both --backend-only and --frontend-only.');
  process.exit(1);
}

const useColor = process.stdout.isTTY;
const paint = (code, text) => (useColor ? `\x1b[${code}m${text}\x1b[0m` : text);
const TAG_BACKEND = paint('33', '[backend ]');
const TAG_FRONTEND = paint('36', '[frontend]');
const TAG_SYSTEM = paint('32', '[alloca  ]');

function logSystem(message) {
  console.log(`${TAG_SYSTEM} ${message}`);
}

function pipePrefixed(stream, tag, writer) {
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      writer.write(`${tag} ${line}\n`);
    }
  });
  stream.on('end', () => {
    if (buffer.length > 0) {
      writer.write(`${tag} ${buffer}\n`);
    }
  });
}

function ensurePrerequisites() {
  if (runBackend) {
    const envPath = path.join(BACKEND_DIR, '.env');
    const altEnvPath = path.join(BACKEND_DIR, 'env');
    if (!fs.existsSync(envPath) && !fs.existsSync(altEnvPath)) {
      logSystem(
        'Warning: backend/.env not found. Copy backend/.env.example to backend/.env and configure DB_URL/JWT_SECRET if needed.'
      );
    }
  }

  if (runFrontend) {
    const nodeModulesPath = path.join(FRONTEND_DIR, 'node_modules');
    if (!fs.existsSync(nodeModulesPath)) {
      if (skipInstall || dryRun) {
        logSystem('Warning: frontend/node_modules not found (run `npm --prefix frontend install`).');
      } else {
        logSystem('Installing frontend dependencies (`npm --prefix frontend install`)...');
        const res = spawnSync(
          IS_WIN ? 'cmd.exe' : 'npm',
          IS_WIN ? ['/d', '/c', 'npm.cmd', '--prefix', 'frontend', 'install'] : ['--prefix', 'frontend', 'install'],
          {
            cwd: ROOT_DIR,
            stdio: 'inherit',
          }
        );
        if (res.status !== 0) {
          console.error('Frontend dependency installation failed.');
          process.exit(res.status ?? 1);
        }
      }
    }
  }
}

function buildCommands() {
  const specs = [];
  if (runBackend) {
    const wrapper = IS_WIN
      ? path.join(BACKEND_DIR, 'mvnw.cmd')
      : path.join(BACKEND_DIR, 'mvnw');
    specs.push({
      name: 'backend',
      tag: TAG_BACKEND,
      command: wrapper,
      args: ['-f', 'backend/pom.xml', 'spring-boot:run'],
    });
  }
  if (runFrontend) {
    specs.push({
      name: 'frontend',
      tag: TAG_FRONTEND,
      command: IS_WIN ? 'npm.cmd' : 'npm',
      args: ['--prefix', 'frontend', 'run', 'dev'],
    });
  }
  return specs;
}

ensurePrerequisites();
const specs = buildCommands();

if (dryRun) {
  for (const spec of specs) {
    logSystem(`Would start ${spec.name}: ${spec.command} ${spec.args.join(' ')}`);
  }
  process.exit(0);
}

const children = new Map();
let shuttingDown = false;
let exitCode = 0;

function killProcessTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null || !child.pid) {
    return;
  }
  if (IS_WIN) {
    spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' });
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore already-exited child
      }
    }
  }
}

function shutdown(reason, code = 0) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  exitCode = code;
  logSystem(`Stopping services (${reason})...`);
  for (const child of children.values()) {
    killProcessTree(child);
  }
  setTimeout(() => process.exit(exitCode), 500).unref();
}

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));

for (const spec of specs) {
  logSystem(`Starting ${spec.name}: ${spec.command} ${spec.args.join(' ')}`);
  const spawnCmd = IS_WIN ? 'cmd.exe' : spec.command;
  const spawnArgs = IS_WIN ? ['/d', '/c', spec.command, ...spec.args] : spec.args;
  const child = spawn(spawnCmd, spawnArgs, {
    cwd: ROOT_DIR,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: !IS_WIN,
  });

  children.set(spec.name, child);
  pipePrefixed(child.stdout, spec.tag, process.stdout);
  pipePrefixed(child.stderr, spec.tag, process.stderr);

  child.on('error', (err) => {
    console.error(`${spec.tag} Failed to start: ${err.message}`);
    shutdown(`${spec.name} error`, 1);
  });

  child.on('exit', (code, signal) => {
    children.delete(spec.name);
    if (!shuttingDown) {
      const reason = signal ? `${spec.name} killed by ${signal}` : `${spec.name} exited with code ${code}`;
      shutdown(reason, code ?? 1);
    } else if (children.size === 0) {
      process.exit(exitCode);
    }
  });
}

if (runFrontend && runBackend) {
  logSystem('Frontend: http://localhost:5173 | Backend API: http://localhost:8080 (Ctrl+C to stop both)');
}
