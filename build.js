import {build} from 'esbuild';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const root = new URL('./', import.meta.url);
const read = file => readFile(new URL(file, root), 'utf8');
const result = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['app.js'],
  bundle: true,
  write: false,
  target: ['es2020'],
  format: 'iife',
  charset: 'utf8'
});
const js = result.outputFiles[0].text;
const licenses = [await read('LICENSE'), await read('node_modules/labpaste-tsv/LICENSE')];
const css = await read('style.css');
const html = (await read('page.html'))
  .replace('<!-- licenses -->', () => '<!--\n' + licenses.join('\n') + '-->')
  .replace('<!-- style -->', () => '<style>\n' + css + '</style>')
  .replace('<!-- app -->', () => '<script>\n' + js + '</script>');
if (/<script\s+src=|<link\s+rel="stylesheet"|<!-- (app|style|licenses) -->/i.test(html)) {
  throw new Error('The portable file still depends on other files.');
}
await mkdir(new URL('dist/', root), {recursive:true});
for (const name of ['index.html', 'Trialspread.html']) {
  await writeFile(new URL('dist/' + name, root), html);
}
console.log('Built dist/Trialspread.html (' + Buffer.byteLength(html) + ' bytes)');
