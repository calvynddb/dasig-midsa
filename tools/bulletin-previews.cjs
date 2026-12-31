const path = require('node:path');
const fs = require('node:fs');
const sharp = require('sharp');
const assets = path.join(__dirname, '..', 'assets');
const reports = JSON.parse(fs.readFileSync(path.join(__dirname, '../portal/bulletin.json'), 'utf8').replace(/^\uFEFF/, ''));

async function generate() {
  if (reports.length !== 4 || reports.some(({slug}) => !/^[a-z0-9-]+$/.test(slug))) {
    throw Error('Review catalog before generating previews');
  }
  for (const {slug} of reports) {
    const original = sharp(path.join(assets, slug + '.webp'));
    for (const width of [480, 768, 1200]) {
      const name = slug + '-' + width + '.webp';
      const info = await original.clone().resize({width, withoutEnlargement:true})
        .webp({quality:82, effort:4}).toFile(path.join(assets, name));
      console.log(name, info.width, info.height, info.size);
    }
  }
}
generate().catch(error => { console.error(error); process.exitCode = 1; });
