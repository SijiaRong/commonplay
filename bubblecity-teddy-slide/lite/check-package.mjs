import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {parse} from 'acorn';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {getBounds} from '@gltf-transform/functions';
import {build} from 'esbuild';
import {HERE, BASE, SOURCE_COMMIT, LIMIT, source, sourcePlugin} from './build.mjs';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const out = path.join(HERE, 'out');
const report = JSON.parse(await fs.readFile(path.join(HERE,'artifacts/build-report.json')));
assert.equal(report.sourceCommit, SOURCE_COMMIT);
assert(report.totalBytes < LIMIT && report.zipBytes < LIMIT);
assert.equal(report.embeddedModels, 15);
for (const [file, expected] of Object.entries(report.liteInputs)) assert.equal(sha(await fs.readFile(path.join(HERE,file))),expected,'stale build: '+file);
for (const f of report.files) {
  const bytes = await fs.readFile(path.join(out, f.name));
  assert.equal(bytes.length, f.bytes);
  assert.equal(sha(bytes), f.sha256, f.name);
}
const html = await fs.readFile(path.join(out,'index.html'),'utf8');
assert(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'all scripts must be packaged external files');
assert(!/\son\w+\s*=/i.test(html), 'no inline event handlers');
assert(html.includes("connect-src 'none'") && html.includes("worker-src 'none'"));
assert.equal(report.files.filter(f => f.name.endsWith('.html')).length, 1);
assert(report.files.every(f => /\.(?:html|js|css|json|png|jpg|webp)$/.test(f.name)));
assert.equal(sha(await fs.readFile(path.join(out,'loading-scene.webp'))), sha(source('loading-scene.webp')));

// Inspect the actual published JS, not the builder's in-memory resource list.
const jsFiles = report.files.filter(f=>f.name.endsWith('.js'));
const stack = [];
for (const file of jsFiles) stack.push(parse(await fs.readFile(path.join(out,file.name),'utf8'),{ecmaVersion:2020,sourceType:'script'}));
const expectedAssets = new Set(report.assets.map(a=>a.name));
const properties=[];
while (stack.length) {
  const n = stack.pop();
  if (n.type === 'ObjectExpression') for(const property of n.properties) {
    if (expectedAssets.has(property.key?.name || property.key?.value) && property.value?.type==='ObjectExpression' &&
        property.value.properties.some(p=>(p.key?.name||p.key?.value)==='data')) properties.push(property);
  }
  for (const value of Object.values(n)) {
    if (Array.isArray(value)) {
      for (const v of value) if (v?.type) stack.push(v);
    } else if (value?.type) stack.push(value);
  }
}
assert.equal(properties.length,35,'all startup and scenery assets must be in the published scripts');
const entries = Object.fromEntries(properties.map(p => [p.key.name || p.key.value,
  Object.fromEntries(p.value.properties.map(v => [v.key.name || v.key.value, v.value.value]))]));
assert.equal(Object.keys(entries).length, 35);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
let checkedModels = 0;
for (const asset of report.assets) {
  const entry = entries[asset.name]; assert(entry, asset.name);
  let data = Buffer.from(entry.data,'base64');
  if (entry.codec === 'zlib') data = inflateSync(data);
  assert.equal(sha(data), asset.sha256, asset.name);
  if (entry.mime !== 'model/gltf-binary') continue;
  const original = await io.readBinary(source(asset.source)), compressed = await io.readBinary(data);
  const clips = doc => doc.getRoot().listAnimations().map(a => a.getName());
  assert.deepEqual(clips(compressed), clips(original));
  const counts = doc => doc.getRoot().listMeshes().flatMap(m => m.listPrimitives().map(p => [p.getAttribute('POSITION').getCount(),p.getIndices()?.getCount() || 0]));
  assert.deepEqual(counts(compressed), counts(original), 'no mesh decimation: ' + asset.name);
  const a = getBounds(original.getRoot().listScenes()[0]), b = getBounds(compressed.getRoot().listScenes()[0]);
  const scale = Math.max(...a.max.map((x,i)=>x-a.min[i]),1);
  for (const k of ['min','max']) for (let i=0;i<3;i++) assert(Math.abs(a[k][i]-b[k][i]) < scale/4000, 'bounds changed: ' + asset.name);
  assert(!compressed.getRoot().listExtensionsRequired().some(e => /draco|meshopt|basis/i.test(e.extensionName)));
  checkedModels++;
}
assert.equal(checkedModels, 15);

await build({stdin:{contents:`export {SoloSession} from '${path.join(BASE,'solo/backend.js')}';export {BASE_STATS} from '${path.join(BASE,'solo/shared/cards.js')}';`,resolveDir:HERE},plugins:[sourcePlugin()],bundle:true,format:'esm',platform:'node',outfile:path.join(HERE,'.cache/session-test.mjs'),logLevel:'warning'});
await build({stdin:{contents:`export {buildShow} from '${path.join(BASE,'solo/shared/course.js')}';`,resolveDir:HERE},plugins:[sourcePlugin({},false)],bundle:true,format:'esm',platform:'node',outfile:path.join(HERE,'.cache/deployed-course.mjs'),logLevel:'warning'});
const {SoloSession,BASE_STATS} = await import('./.cache/session-test.mjs');
const {buildShow} = await import('./.cache/deployed-course.mjs');
const golden = buildShow(20261108), session = new SoloSession(20261108);
assert.equal(session.show.players.length, 1);
assert.equal(session.snapshot().phase, 'ready');
assert.deepEqual(session.show.stages.map(s=>[...s.path.x,...s.path.y,...s.path.z]),golden.map(s=>[...s.path.x,...s.path.y,...s.path.z]));
session.start();
for (let i=0;i<360;i++) session.step();
assert.equal(session.snapshot().phase, 'race');
const player = session.show.players[0];
assert.equal(player.st.topSpeed, BASE_STATS.topSpeed);
assert.deepEqual(player.hand, []);
const before = session.snapshot();
session.controls(0,1,0);for(let i=0;i<60;i++) session.step();
assert(Math.hypot(session.snapshot().x-before.x,session.snapshot().z-before.z)>2);
session.controls(0,0,1);session.step();
const firstJump = session.snapshot();assert(firstJump.vy>5);
session.controls(0,0,0);for(let i=0;i<8;i++)session.step();
const air = session.snapshot();session.controls(0,0,1|2|4);session.step();
assert(session.snapshot().vy<=air.vy, 'no double jump or skill boost');
assert.equal(session.snapshot().ability, '');
for (let i=0;i<5;i++) {
  if (i) session.show.startDraft(i);
  for (let tick=0;tick<360;tick++) session.step();
  const state=session.snapshot();assert.equal(state.stage,i);assert.equal(state.awarded,null);assert.equal(state.ability,'');
  assert.deepEqual(player.hand,[]);assert.equal(player.st.active,null);assert.equal(player.st.doubleJump,0);
}

execFileSync('python3',['-c',`import os,sys,zipfile,hashlib
with zipfile.ZipFile(sys.argv[2]) as z:
 names=z.namelist()
 assert len(names)==len(os.listdir(sys.argv[1]))
 for n in names:
  assert '/' not in n and '..' not in n
  assert z.read(n)==open(os.path.join(sys.argv[1],n),'rb').read()
`,out,path.join(HERE,'artifacts/bubbleport-lite.zip')]);
console.log(JSON.stringify({result:'PASS',totalBytes:report.totalBytes,zipBytes:report.zipBytes,checkedModels,es2020Syntax:true,
  meshTopologyPreserved:true,deployedAnimationsPreserved:true,fiveOriginalCourses:true,
  singlePlayer:true,noPerksInFiveStages:true,noDoubleJump:true,zipMatchesPublishedFiles:true},null,2));
