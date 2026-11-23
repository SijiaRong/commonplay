import {GLTFLoader as OriginalLoader} from 'lite:original-gltf-loader';
import {TextureLoader} from 'three';
import {modelBytes} from './assets.js';

// Parse only bundled bytes. Use <img>/blob textures, avoiding fetch/Worker/WASM.
export class GLTFLoader extends OriginalLoader {
  constructor(manager) {
    super(manager);
    this.register(parser => {
      parser.textureLoader = new TextureLoader(parser.options.manager);
      return {name: 'BUBBLEPORT_LOCAL_IMAGES'};
    });
  }
  async loadAsync(name) {
    return this.parseAsync(await modelBytes(name), '');
  }
}

export async function loadProgressModel(loader, name, part) {
  const model = await loader.loadAsync(name);
  globalThis.gameLoading?.set(part, 1);
  return model;
}

export function upgradeModelTextures() {}
