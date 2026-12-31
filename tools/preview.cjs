const {execFileSync, spawn} = require('node:child_process');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');

function preview() {
  const python = process.env.PYTHON || 'python';
  const dir = mkdtempSync(join(tmpdir(), 'midsa-preview-'));
  const cleanup = () => rmSync(dir, {recursive:true, force:true, maxRetries:5});
  const env = {...process.env, HOST:'127.0.0.1', PORT:'0', MIDSA_DATA_DIR:dir,
    DJANGO_SETTINGS_MODULE:'portal.settings', MIDSA_PRODUCTION:'', DATABASE_URL:'',
    VERCEL:'', VERCEL_ENV:'', MIDSA_ALLOWED_HOSTS:'127.0.0.1', MIDSA_HTTPS:'0',
    MIDSA_HELP_PROVIDER:'', MIDSA_SECRET_KEY:''};
  try {
    for (const command of ['migrate', 'seed_public']) {
      execFileSync(python, ['-B', 'manage.py', command], {env, stdio:['ignore','ignore','inherit']});
    }
    const server = spawn(python, ['-B', 'server.py'], {env});
    server.once('close', cleanup);
    return server;
  } catch (error) {
    cleanup();
    throw error;
  }
}
module.exports = preview;

if (require.main === module) {
  const server = preview();
  server.stdout.pipe(process.stdout);
  server.stderr.pipe(process.stderr);
  process.once('SIGINT', () => server.kill());
  server.on('exit', code => { process.exitCode = code ?? 0; });
}
