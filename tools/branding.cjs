// Only the official logo is used from the branding package.
const path = require('node:path');
const sharp = require('sharp');
sharp(path.join(process.argv[2], 'MIDSA Logo.png'))
  .resize(480)
  .toFile('assets/logo.png')
  .catch(error => { console.error(error); process.exitCode = 1; });
