import {unzlibSync} from 'fflate';

export function image(name) {
  const entry = globalThis.__bubbleportLiteAssets?.[name];
  if (!entry) throw Error('发布包缺少图片：' + name);
  return 'data:' + entry.mime + ';base64,' + entry.data;
}

let sceneryReady;
function scenery() {
  if (!sceneryReady) sceneryReady = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = __LITE_SCENERY_URL__;
    script.onload = () => resolve(globalThis.__bubbleportLiteScenery);
    script.onerror = () => { sceneryReady = null; reject(Error('场景资源载入失败')); };
    document.head.append(script);
  });
  return sceneryReady;
}

export async function modelBytes(name) {
  const entry = globalThis.__bubbleportLiteAssets?.[name] || (name.startsWith('park/') ? (await scenery())[name] : null);
  if (!entry) throw Error('发布包缺少模型：' + name);
  const binary = atob(entry.data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const decoded = entry.codec === 'zlib' ? unzlibSync(bytes) : bytes;
  return decoded.byteOffset === 0 && decoded.byteLength === decoded.buffer.byteLength ? decoded.buffer :
    decoded.buffer.slice(decoded.byteOffset, decoded.byteOffset + decoded.byteLength);
}
