const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');

function collectFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, exts, out);
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

const jsFiles = [
  ...fs.readdirSync('.').filter((n) => n.endsWith('.js') || n.endsWith('.mjs')),
  ...collectFiles('api', ['.js', '.mjs']),
  ...collectFiles('src', ['.js', '.mjs']),
  ...collectFiles('public', ['.js', '.mjs']),
  ...collectFiles('tools', ['.cjs']),
];

for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

const ejsFiles = collectFiles('views', ['.ejs']);
for (const file of ejsFiles) {
  const source = fs.readFileSync(file, 'utf-8');
  ejs.compile(source, { filename: path.resolve(file) });
}

console.log(`Build checks passed (${jsFiles.length} scripts, ${ejsFiles.length} EJS templates).`);
