const fs = require('node:fs');
for (const family of ['manrope', 'montserrat']) {
  const dir = 'node_modules/@fontsource-variable/' + family;
  fs.copyFileSync(dir + '/files/' + family + '-latin-wght-normal.woff2', 'assets/' + family + '.woff2');
  fs.copyFileSync(dir + '/LICENSE', 'assets/' + family + '-LICENSE.txt');
}
