const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const python = process.env.PYTHON || 'python';
for (const file of [...fs.readdirSync('.').filter(n => n.endsWith('.js')),
                    ...fs.readdirSync('tools').filter(n => n.endsWith('.cjs')).map(n => 'tools/'+n)]) {
  execFileSync(process.execPath, ['--check', file], {stdio:'inherit'});
}
execFileSync(python, ['-B', 'manage.py', 'check'], {stdio:'inherit'});
execFileSync(python, ['-B', 'manage.py', 'test', 'portal', 'resources', 'support'], {stdio:'inherit'});
