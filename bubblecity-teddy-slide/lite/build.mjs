import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {build, transform as minify} from 'esbuild';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS, EXTTextureWebP} from '@gltf-transform/extensions';
import {dedup, prune, quantize, resample} from '@gltf-transform/functions';
import sharp from 'sharp';
import {transform} from './transforms.mjs';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '../..');
export const BASE = path.join(ROOT, 'bubblecity-teddy-slide/dist');
export const SOURCE_COMMIT = 'cbebc9fa9e7507947bc0bdccc9c6dd2d84d27874';
export const LIMIT = 10_000_000;
const BROWSER_TARGET = ['es2020', 'chrome80', 'safari15', 'ios15'];
const OUT = path.join(HERE, 'out'), CACHE = path.join(HERE, '.cache'), ARTIFACTS = path.join(HERE, 'artifacts');
const sha = data => createHash('sha256').update(data).digest('hex');
const pinned = new Map(), inputs = new Map();
const tree = new Map(execFileSync('git', ['ls-tree', '-rz', '--full-tree', SOURCE_COMMIT], {cwd: ROOT, maxBuffer: 32e6})
  .toString().split('\0').filter(Boolean).map(row => {
    const [meta, name] = row.split('\t'), [mode, , object] = meta.split(' ');
    return [name, {mode, object}];
  }));

// Read the exact deployed revision, including any Git symlinks, not unrelated
// worktree changes or another game prototype in this large repository.
export function source(relative) {
  const name = 'bubblecity-teddy-slide/dist/' + relative;
  if (pinned.has(name)) return pinned.get(name);
  const entry = tree.get(name);
  assert(entry, 'Missing deployed source: ' + name);
  let data = execFileSync('git', ['cat-file', 'blob', entry.object], {cwd: ROOT, maxBuffer: 100e6});
  if (entry.mode === '120000') {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(name), data.toString().trim()));
    const ref = tree.get(target);
    assert(ref && ref.mode !== '120000', 'Unsupported source link: ' + name);
    data = execFileSync('git', ['cat-file', 'blob', ref.object], {cwd: ROOT, maxBuffer: 100e6});
  }
  inputs.set(relative, sha(data));
  pinned.set(name, data);
  return data;
}

export function sourcePlugin(encoded = {}, applyTransforms = true) {
  return {
    name: 'deployed-bubbleport-lite',
    setup(b) {
      b.onResolve({filter: /^lite:/}, args => {
        const mapping = {assets: 'src/assets.js', 'model-loader': 'src/model-loader.js'};
        const key = args.path.slice(5);
        if (key === 'asset-data') return {path: key, namespace: 'packed'};
        if (key === 'original-gltf-loader') return {path: path.join(BASE, 'vendor/GLTFLoader.js'), namespace: 'original'};
        assert(mapping[key], key);
        return {path: path.join(HERE, mapping[key])};
      });
      b.onLoad({filter: /.*/, namespace: 'packed'}, () => ({contents: 'export default ' + JSON.stringify(encoded), loader: 'js'}));
      b.onLoad({filter: /.*/, namespace: 'original'}, args => ({contents: source('vendor/GLTFLoader.js').toString(), loader: 'js', resolveDir: path.dirname(args.path)}));
      b.onResolve({filter: /^(three(?:\/addons\/.*)?|.*[?].*|.*(?:GLTFLoader|transport|settings|progressive-assets|slide-handling)\.js)$/}, args => {
        let p = args.path.split('?')[0];
        if (p === 'three') return {path: path.join(BASE, 'slide/film/three.module.js')};
        if (p.startsWith('three/addons/')) return {path: path.join(BASE, 'slide/film/addons', p.slice(13))};
        const absolute = path.resolve(args.resolveDir, p);
        const redirects = {
          'vendor/GLTFLoader.js': 'src/model-loader.js',
          'solo/transport.js': 'src/local-authority.js',
          'solo/slide-handling.js': 'src/slide-handling.js',
          'slide/settings.js': 'src/settings.js',
          'slide/progressive-assets.js': 'src/model-loader.js'
        };
        const key = path.relative(BASE, absolute);
        return {path: applyTransforms && redirects[key] ? path.join(HERE, redirects[key]) : absolute};
      });
      b.onLoad({filter: /\.(?:js|mjs)$/}, args => {
        const relative = path.relative(BASE, args.path);
        if (relative.startsWith('..')) return;
        const text = source(relative).toString();
        return {contents: applyTransforms ? transform(relative, text) : text, loader: 'js', resolveDir: path.dirname(args.path)};
      });
    }
  };
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const assetReport = [], assets = {};
const compression = {version: 2, positions: 14, normals: 10, uv: 12, weights: 8, teddyTexture: 2048, otherTexture: 512, webp: 90, modelCodec: 'zlib-js'};
function vertices(doc) {
  return doc.getRoot().listMeshes().reduce((n, mesh) => n + mesh.listPrimitives().reduce((v, p) => v + p.getAttribute('POSITION').getCount(), 0), 0);
}
async function packModel(key, relative, teddy = false) {
  const original = source(relative), cache = path.join(CACHE, sha(Buffer.concat([original, Buffer.from(JSON.stringify(compression))])) + '.glb');
  let result;
  try { result = await fs.readFile(cache); }
  catch {
    const doc = await io.readBinary(original);
    const count = vertices(doc), clips = doc.getRoot().listAnimations().map(a => a.getName());
    // The deployed plush shader reads rest-space POSITION. Preserve those
    // coordinates instead of rebasing them through position quantization.
    if (teddy) for (const m of doc.getRoot().listMaterials()) {
      m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null);
    }
    await doc.transform(dedup(), resample({tolerance: 0.00001}), prune());
    for (const texture of doc.getRoot().listTextures()) {
      const image = texture.getImage();
      if (!image) continue;
      const max = teddy ? compression.teddyTexture : compression.otherTexture;
      texture.setImage(await sharp(image).resize(max, max, {fit: 'inside', withoutEnlargement: true}).webp({quality: compression.webp, effort: 6}).toBuffer());
      texture.setMimeType('image/webp');
    }
    doc.createExtension(EXTTextureWebP).setRequired(true);
    await doc.transform(quantize({
      pattern: teddy ? /^(NORMAL|TANGENT|TEXCOORD_\d|WEIGHTS_\d|COLOR_\d)$/ : /.*/,
      quantizePosition: compression.positions, quantizeNormal: compression.normals,
      quantizeTexcoord: compression.uv, quantizeWeight: compression.weights
    }));
    assert.equal(vertices(doc), count, 'Mesh topology must be preserved: ' + key);
    assert.deepEqual(doc.getRoot().listAnimations().map(a => a.getName()), clips, 'All deployed clips must remain');
    result = Buffer.from(await io.writeBinary(doc));
    await fs.writeFile(cache, result);
  }
  const compressed = deflateSync(result, {level: 9});
  assets[key] = {mime: 'model/gltf-binary', codec: 'zlib', data: compressed.toString('base64')};
  assetReport.push({name: key, source: relative, originalBytes: original.length, modelBytes: result.length, packedBytes: compressed.length, sha256: sha(result)});
  console.log('model', key, original.length, '->', result.length, '->', compressed.length);
}
async function packImage(key, relative, size, lossless = false) {
  const input = source(relative);
  const output = await sharp(input).resize(size, size, {fit: 'inside', withoutEnlargement: true})
    .webp({quality: lossless ? 100 : 90, lossless, effort: 6}).toBuffer();
  assets[key] = {mime: 'image/webp', data: output.toString('base64')};
  assetReport.push({name: key, source: relative, originalBytes: input.length, packedBytes: output.length, sha256: sha(output)});
}

export async function buildLite() {
  await fs.mkdir(CACHE, {recursive: true});
  await fs.mkdir(ARTIFACTS, {recursive: true});
  await fs.mkdir(OUT, {recursive: true});
  for (const entry of await fs.readdir(OUT)) await fs.rm(path.join(OUT, entry), {recursive: true});
  await packModel('teddy', 'teddy-bear-animated.glb', true);
  await packModel('runway', 'solo/models/quilted-runway.glb');
  const props = [...tree.keys()].filter(k => /^bubblecity-teddy-slide\/dist\/solo\/models\/park\/[^/]+\.glb$/.test(k));
  for (const prop of props) {
    const relative = prop.slice('bubblecity-teddy-slide/dist/'.length);
    await packModel('park/' + path.basename(prop, '.glb'), relative);
  }
  for (const face of ['px','nx','py','ny','pz','nz']) await packImage('room/' + face, 'slide/room/' + face + '.jpg', 768);
  for (const material of ['coral-enamel','ash-trim','ivory-enamel','mint-resin']) {
    for (const [layer, extension] of [['basecolor','jpg'],['normal','png'],['roughness','png']]) {
      await packImage('surface/' + material + '/' + layer, 'slide/surfaces/' + material + '/' + layer + '.' + extension, 512, layer !== 'basecolor');
    }
  }
  await packImage('surface/saturn-emblem', 'slide/surfaces/coral-enamel/saturn-emblem.png', 512, true);
  await packImage('surface/metal-brush', 'slide/surfaces/metal-brush-microstructure.png', 256, true);
  const immediate = Object.fromEntries(Object.entries(assets).filter(([key]) => !key.startsWith('park/')));
  const scenery = Object.fromEntries(Object.entries(assets).filter(([key]) => key.startsWith('park/')));
  const sceneryCode = (await minify('globalThis.__bubbleportLiteScenery='+JSON.stringify(scenery)+';', {minify:true,target:BROWSER_TARGET})).code;
  await fs.writeFile(path.join(OUT,'scenery.js'), sceneryCode);
  const dataFiles = [];
  for (const [name,label,test] of [
    ['models.js','角色资源',key=>key==='teddy'||key==='runway'],
    ['room.js','环境资源',key=>key.startsWith('room/')],
    ['surfaces.js','材质资源',key=>key.startsWith('surface/')]
  ]) {
    const entries = Object.fromEntries(Object.entries(immediate).filter(([key])=>test(key)));
    const code = (await minify('Object.assign(globalThis.__bubbleportLiteAssets||(globalThis.__bubbleportLiteAssets={}),'+JSON.stringify(entries)+');', {minify:true,target:BROWSER_TARGET})).code;
    await fs.writeFile(path.join(OUT,name),code);
    dataFiles.push({url:'./'+name+'?v='+sha(code).slice(0,12),bytes:Buffer.byteLength(code),label});
  }
  const result = await build({entryPoints: [path.join(HERE,'src/main.js')], bundle: true, minify: true,
    treeShaking: true, format: 'iife', target: BROWSER_TARGET, legalComments: 'inline',
    define:{__LITE_SCENERY_URL__:JSON.stringify('./scenery.js?v='+sha(sceneryCode).slice(0,12))},
    plugins: [sourcePlugin()], write: false, metafile: true, logLevel: 'warning'});
  await fs.writeFile(path.join(OUT, 'app.js'), result.outputFiles[0].contents);
  await fs.writeFile(path.join(CACHE, 'metafile.json'), JSON.stringify(result.metafile));
  const css = ['slide/slide.css','game-glass.css','solo/solo.css','slide/settings.css','slide/mobile-controls.css','loading.css']
    .map(name => source(name).toString()).join('\n') + '\n.character-summary{display:flex;align-items:center;gap:10px;padding:7px 12px;border-radius:28px;width:fit-content}.character-summary img{border-radius:50%}.character-summary span{display:grid;font-size:11px}.character-summary strong{font-size:15px}#appearance:not([open]){display:none}#loading-detail{display:block;max-width:520px;font-size:14px;line-height:1.6;margin-top:8px}#game-loading [data-reload]{margin-top:14px;padding:9px 18px;border:1px solid #9bdec5;border-radius:12px;background:#d5faeb;color:#153e31;font:600 16px/1.4 system-ui;cursor:pointer}';
  const localCss = await fs.readFile(path.join(HERE, 'src/local.css'), 'utf8');
  await fs.writeFile(path.join(OUT, 'style.css'), (await minify(css + '\n' + localCss, {loader: 'css', minify: true})).code);
  const loader = (await minify(await fs.readFile(path.join(HERE,'src/bootstrap.js'),'utf8'),{
    minify:true,target:BROWSER_TARGET,
    define:{__LITE_APP_URL__:JSON.stringify('./app.js?v='+sha(result.outputFiles[0].contents).slice(0,12)),__LITE_DATA_FILES__:JSON.stringify(dataFiles)}
  })).code;
  await fs.writeFile(path.join(OUT,'loading.js'),loader);
  const html = (await fs.readFile(path.join(HERE,'src/index.html'),'utf8')).replace('__LOADER_VERSION__',sha(loader).slice(0,12));
  await fs.writeFile(path.join(OUT,'index.html'),html);
  for (const [to, from] of [['logo.png','bubble-city-logo-small.png'],['icon.png','bubble-city-icon.png'],['teddy.jpg','characters/teddy.jpg'],['loading-scene.webp','loading-scene.webp']]) {
    await fs.writeFile(path.join(OUT, to), source(from));
  }
  const provenance = {sourceURL: 'https://actionl.ink/bubbleport/', sourceCommit: SOURCE_COMMIT,
    stageNames: ['玩具门廊','蜡笔峡谷','枕头山口','地毯回旋','玩具箱决赛'],
    variant: 'single-player-lite', controls: ['steer','accelerate','reverse','jump'], multiplayer: false, localSplitScreen: {maxPlayers: 4, input: 'gamepad'}, materialEditor: false, perks: false,
    compression, browserTarget:BROWSER_TARGET, startupChunks:dataFiles.map(f=>f.url.split('?')[0]),
    deferredScenery: true, embeddedModels: assetReport.filter(a => a.name === 'teddy' || a.name === 'runway' || a.name.startsWith('park/')).length};
  const liteInputs = {};
  for (const file of ['build.mjs','transforms.mjs','package.json','package-lock.json',...(await fs.readdir(path.join(HERE,'src'))).sort().map(n=>'src/'+n)]) {
    liteInputs[file] = sha(await fs.readFile(path.join(HERE,file)));
  }
  provenance.buildFingerprint = sha(JSON.stringify(liteInputs));
  await fs.writeFile(path.join(OUT, 'provenance.json'), JSON.stringify(provenance, null, 2) + '\n');
  const mit = 'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.';
  const notice = {ThreeJS: 'Three.js r186, MIT License, Copyright 2010-2026 Three.js Authors. '+mit,
    fflate: await fs.readFile(path.join(HERE,'node_modules/fflate/LICENSE'),'utf8'),
    course: 'Course geometry baked from the locally analyzed Lost Marbles StageBuilder and CourseView by Meticulai.',
    SGSR: source('slide/film/spatial-upscaler.js').toString().split("import * as THREE")[0]};
  await fs.writeFile(path.join(OUT, 'licenses.json'), JSON.stringify(notice, null, 2) + '\n');
  const files = [];
  for (const name of (await fs.readdir(OUT)).sort()) {
    const bytes = await fs.readFile(path.join(OUT,name));
    files.push({name, bytes: bytes.length, sha256: sha(bytes)});
  }
  const totalBytes = files.reduce((n, f) => n + f.bytes, 0);
  assert(totalBytes < LIMIT, 'Uncompressed package exceeds 10 MB: ' + totalBytes);
  const archive = path.join(ARTIFACTS, 'bubbleport-lite.zip');
  execFileSync('python3', ['-c', `import os,sys,zipfile
with zipfile.ZipFile(sys.argv[2],'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for n in sorted(os.listdir(sys.argv[1])):
  p=os.path.join(sys.argv[1],n)
  i=zipfile.ZipInfo(n,(2026,11,23,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;i.external_attr=0o100644<<16
  z.writestr(i,open(p,'rb').read(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
`, OUT, archive]);
  const zip = await fs.readFile(archive);
  assert(zip.length < LIMIT, 'ZIP exceeds 10 MB: ' + zip.length);
  const report = {...provenance, totalBytes, zipBytes: zip.length, zipSHA256: sha(zip), files,
    assets: assetReport, liteInputs, pinnedInputs: Object.fromEntries([...inputs].sort())};
  await fs.writeFile(path.join(ARTIFACTS,'build-report.json'), JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({result: 'PASS', totalBytes, zipBytes: zip.length, files: files.length, embeddedModels: provenance.embeddedModels},null,2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await buildLite();
