const { createHash } = require('node:crypto');
const { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } = require('node:fs');
const { join, basename } = require('node:path');
const { buffer } = require('node:stream/consumers');
const yauzl = require('yauzl');

const official = 'https://developer.huawei.com/images/download/general/HarmonyOS-Sans.zip';
const root = join(__dirname, '..');
const dir = join(root, 'src/renderer/assets/fonts');
const expected = {
  'HarmonyOS_Sans_Regular.ttf': '4f00c7e80329238d0b6fc58e5c829c4086432ba9fa1a8c5ca3da9a0442ce0452',
  'HarmonyOS_Sans_Medium.ttf': 'f6b009d07d8d894d55eadeb7080b4916c3a2c83ff3ee60bbe851e6698d73bafd',
  'HarmonyOS_Sans_Bold.ttf': '7f973862c42353c9cc372dc2ae891d12c9ea5fe2a01b449adaf1eade9b469b47',
  'HarmonyOS_Sans_SC_Medium.ttf': '6ed1553edccddc48eb27ff25d134a4a715cf54211238d4840b3038576cba1944',
  'HarmonyOS_Sans_SC_Bold.ttf': '43a424b85e47fb53a17b3b32026a71801f86f8e022ca6798d186b47d39fa5f01',
  'LICENSE.txt': 'b2ffec0e6269ee41c3b5fc0345ab37600b46d66ebea6c9c58ff37f517bdfa164',
};
const digest = data => createHash('sha256').update(data).digest('hex');
function extract(bytes) {
  return new Promise((resolve, reject) =>
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err);
      zip
        .on('error', reject)
        .on('end', resolve)
        .on('entry', entry => {
          const name = basename(entry.fileName);
          if (!/^HarmonyOS Sans\/HarmonyOS_Sans(_SC)?\//.test(entry.fileName) || !Object.hasOwn(expected, name))
            return zip.readEntry();
          if (entry.uncompressedSize > 10 * 1024 * 1024) return reject(new Error('Unexpected font size'));
          zip.openReadStream(entry, (error, stream) => {
            if (error) return reject(error);
            buffer(stream)
              .then(data => {
                if (digest(data) !== expected[name]) throw new Error('Unexpected font checksum: ' + name);
                writeFileSync(join(dir, name), data);
                zip.readEntry();
              })
              .catch(reject);
          });
        });
      zip.readEntry();
    })
  );
}

async function prepare() {
  mkdirSync(dir, { recursive: true });
  const valid = () =>
    Object.entries(expected).every(
      ([name, hash]) => existsSync(join(dir, name)) && digest(readFileSync(join(dir, name))) === hash
    );
  if (!valid()) {
    const archive = process.env.SLEEPCLAW_FONT_ARCHIVE || join(root, 'output/HarmonyOS-Sans.zip');
    if (existsSync(archive)) await extract(readFileSync(archive));
    else {
      const response = await fetch(official, { signal: AbortSignal.timeout(180000) });
      if (!response.ok) throw new Error('Font download failed: ' + response.status);
      await extract(Buffer.from(await response.arrayBuffer()));
    }
    if (!valid())
      throw new Error('Missing HarmonyOS Sans files. Set SLEEPCLAW_FONT_ARCHIVE to the original Huawei ZIP.');
  }
  mkdirSync(join(root, 'runtime-bundle'), { recursive: true });
  copyFileSync(join(dir, 'LICENSE.txt'), join(root, 'runtime-bundle/HarmonyOS-Sans-LICENSE.txt'));
}
module.exports = { prepare, expected };
if (require.main === module)
  prepare().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
