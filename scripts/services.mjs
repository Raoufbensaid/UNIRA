// PostgreSQL et Redis locaux, isolés dans .data/ (ports 5544 et 6380). Alternative : docker compose up -d.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join, resolve } from 'node:path';
process.loadEnvFile('.env');
const url = new URL(process.env.DATABASE_URL);
const redis = new URL(process.env.REDIS_URL);
const data = resolve('.data/pg');
const exe = process.platform === 'win32' ? '.exe' : '';
function pgBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const base = 'C:/Program Files/PostgreSQL';
  if (process.platform === 'win32' && existsSync(base)) {
    const v = readdirSync(base).map(Number).filter((n) => n >= 14).sort((a, b) => b - a)[0];
    if (v) return join(base, String(v), 'bin');
  }
  return '';
}
const bin = (n) => join(pgBin(), n + exe);
const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'], ...opts });
  if (r.error || r.status) throw new Error(`${cmd} a échoué ${r.error?.message ?? r.status}`);
};
const open = (port) => new Promise((ok) => { const s = connect(port, '127.0.0.1', () => { s.destroy(); ok(true); }); s.on('error', () => ok(false)); });
const waitFor = async (port) => { for (let i = 0; i < 60; i++) { if (await open(port)) return; await new Promise((r) => setTimeout(r, 250)); } throw new Error(`port ${port} injoignable`); };

if (process.argv[2] === 'stop') {
  spawnSync(bin('pg_ctl'), ['-D', data, 'stop', '-m', 'fast'], { stdio: 'ignore' });
  spawnSync('redis-cli', ['-p', redis.port, 'shutdown', 'nosave'], { stdio: 'ignore', shell: true });
  console.log('Services arrêtés.');
} else {
  mkdirSync('.data', { recursive: true });
  if (!existsSync(join(data, 'PG_VERSION'))) {
    writeFileSync('.data/pw', decodeURIComponent(url.password));
    run(bin('initdb'), ['-D', data, '-U', url.username, '--pwfile=.data/pw', '-A', 'scram-sha-256', '-E', 'UTF8', '--locale=C']);
    rmSync('.data/pw');
  }
  const mine = spawnSync(bin('pg_ctl'), ['-D', data, 'status'], { stdio: 'ignore' }).status === 0;
  if (!mine) {
    if (await open(+url.port)) throw new Error(`Le port ${url.port} est occupé par un autre serveur : changer DATABASE_URL dans .env.`);
    run(bin('pg_ctl'), ['-D', data, '-l', '.data/pg.log', '-o', `-p ${url.port} -c listen_addresses=127.0.0.1 -c shared_buffers=64MB`, '-W', 'start'], { stdio: 'ignore' });
    await waitFor(+url.port);
  }
  await new Promise((r) => setTimeout(r, 1500));
  for (const db of [url.pathname.slice(1), `${url.pathname.slice(1)}_test`])
    spawnSync(bin('createdb'), ['-h', '127.0.0.1', '-p', url.port, '-U', url.username, db], { stdio: 'ignore', env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) } });
  if (!(await open(+redis.port))) {
    const log = openSync('.data/redis.log', 'a');
    spawn('redis-server', ['--port', redis.port, '--bind', '127.0.0.1', '--save', '""', '--appendonly', 'no', '--maxmemory-policy', 'noeviction'], { detached: true, shell: true, windowsHide: true, stdio: ['ignore', log, log] }).unref();
    await waitFor(+redis.port);
  }
  console.log(`PostgreSQL :${url.port} et Redis :${redis.port} prêts.`);
}
