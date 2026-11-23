import encoded from 'lite:asset-data';
import {unzlibSync} from 'fflate';

export function image(name) {
  const entry = encoded[name];
  if (!entry) throw Error('发布包缺少图片：' + name);
  return 'data:' + entry.mime + ';base64,' + entry.data;
}

let sceneryReady;
function scenery() {
  if (!sceneryReady) sceneryReady = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = './scenery.js';
    script.onload = () => resolve(globalThis.__bubbleportLiteScenery);
    script.onerror = () => { sceneryReady = null; reject(Error('场景资源载入失败')); };
    document.head.append(script);
  });
  return sceneryReady;
}

export async function modelBytes(name) {
  const entry = encoded[name] || (name.startsWith('park/') ? (await scenery())[name] : null);
  if (!entry) throw Error('发布包缺少模型：' + name);
  const bytes = Uint8Array.from(atob(entry.data), c => c.charCodeAt(0));
  const decoded = entry.codec === 'zlib' ? unzlibSync(bytes) : bytes;
  return decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength);
}
