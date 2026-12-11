'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');
const { execFileSync, spawn, spawnSync } = require('child_process');

const BACKEND_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(BACKEND_DIR, '..');
const COMPOSE_FILE = path.join(ROOT_DIR, 'docker-compose.yml');

function parseDotEnv(filePath) {
  const vars = {};
  if (!fs.existsSync(filePath)) return vars;
  const raw = fs.readFileSync(filePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

function isLocalHost(host) {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function checkPort(host, port, timeoutMs = 600) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: host === 'localhost' ? '127.0.0.1' : host, port });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isDockerReady() {
  const res = spawnSync('docker', ['info'], { stdio: 'ignore' });
  return res.status === 0;
}

function findDockerDesktopExe() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'DockerDesktop', 'Docker Desktop.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Docker', 'Docker', 'Docker Desktop.exe'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

async function ensureDockerDaemon() {
  if (isDockerReady()) return true;

  if (process.platform === 'win32') {
    const exe = findDockerDesktopExe();
    if (exe) {
      console.log('[infra] Docker daemon is stopped — starting Docker Desktop...');
      const child = spawn(exe, [], { detached: true, stdio: 'ignore' });
      child.unref();

      const deadline = Date.now() + 60_000;
      while (Date.now() < deadline) {
        await sleep(2000);
        if (isDockerReady()) {
          return true;
        }
      }
    }
  }

  return isDockerReady();
}

async function main() {
  if (process.env.CI === 'true' || process.env.SKIP_LOCAL_INFRA_CHECK === 'true') {
    return;
  }

  const envVars = parseDotEnv(path.join(BACKEND_DIR, '.env'));
  const dbHost = process.env.DB_HOST || envVars.DB_HOST || 'localhost';
  const dbPort = parseInt(process.env.DB_PORT || envVars.DB_PORT || '5432', 10);
  const redisHost = process.env.REDIS_HOST || envVars.REDIS_HOST || 'localhost';
  const redisPort = parseInt(process.env.REDIS_PORT || envVars.REDIS_PORT || '6379', 10);

  const checkDb = isLocalHost(dbHost);
  const checkRedis = isLocalHost(redisHost);
  if (!checkDb && !checkRedis) return;

  const [dbUp, redisUp] = await Promise.all([
    checkDb ? checkPort(dbHost, dbPort) : Promise.resolve(true),
    checkRedis ? checkPort(redisHost, redisPort) : Promise.resolve(true),
  ]);

  if (dbUp && redisUp) return;

  if (!fs.existsSync(COMPOSE_FILE)) {
    console.error(`[infra] docker-compose.yml not found at ${COMPOSE_FILE}`);
    process.exit(1);
  }

  const dockerOk = await ensureDockerDaemon();
  if (!dockerOk) {
    console.error(
      '[infra] Local database/Redis port is unreachable and Docker daemon is not running.\n' +
        '        Start Docker Desktop, then retry your command.',
    );
    process.exit(1);
  }

  const services = [];
  if (checkDb && !dbUp) services.push('postgres');
  if (checkRedis && !redisUp) services.push('redis');

  console.log(`[infra] Starting Docker service(s): ${services.join(', ')}...`);
  execFileSync(
    'docker',
    ['compose', '-f', COMPOSE_FILE, 'up', '-d', ...services],
    { cwd: ROOT_DIR, stdio: 'inherit' },
  );

  const dbUser = process.env.DB_USERNAME || envVars.DB_USERNAME || 'postgres';
  const dbName = process.env.DB_NAME || envVars.DB_NAME || 'taskforge';

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const [okDb, okRedis] = await Promise.all([
      checkDb ? checkPort(dbHost, dbPort) : Promise.resolve(true),
      checkRedis ? checkPort(redisHost, redisPort) : Promise.resolve(true),
    ]);

    if (okDb && okRedis) {
      if (checkDb) {
        const ready = spawnSync(
          'docker',
          ['compose', '-f', COMPOSE_FILE, 'exec', '-T', 'postgres', 'pg_isready', '-U', dbUser, '-d', dbName],
          { cwd: ROOT_DIR, stdio: 'ignore' },
        );
        if (ready.status === 0) {
          console.log('[infra] Local Postgres and Redis are ready.');
          return;
        }
      } else {
        console.log('[infra] Local Redis is ready.');
        return;
      }
    }

    await sleep(1000);
  }

  console.error('[infra] Timed out waiting for Postgres/Redis to become ready.');
  process.exit(1);
}

main().catch((err) => {
  console.error(`[infra] Unexpected error: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
