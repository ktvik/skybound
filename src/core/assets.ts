import * as THREE from 'three';
import { bytes } from './bytes';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const models = new Map<string, Promise<THREE.Group>>();

/** Loads a GLB once and hands out clones that share geometry. */
export async function loadModel(url: string): Promise<THREE.Group> {
  let pending = models.get(url);
  if (!pending) {
    pending = bytes(url).then((b) => loader.parseAsync(b, '')).then((g) => g.scene as THREE.Group);
    models.set(url, pending);
  }
  return (await pending).clone(true);
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image failed to load'));
    img.src = url;
  });
}

/** Packs equally sized images into one texture array so a shader can index layers. */
export async function loadTextureArray(urls: string[], size: number, srgb: boolean, anisotropy: number): Promise<THREE.DataArrayTexture> {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const data = new Uint8Array(size * size * 4 * urls.length);
  const images = await Promise.all(urls.map(loadImage));
  images.forEach((img, i) => {
    ctx.drawImage(img, 0, 0, size, size);
    data.set(ctx.getImageData(0, 0, size, size).data, i * size * size * 4);
  });
  const tex = new THREE.DataArrayTexture(data, size, size, urls.length);
  tex.format = THREE.RGBAFormat;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export async function loadTexture(url: string, srgb = true): Promise<THREE.Texture> {
  const tex = new THREE.Texture(await loadImage(url));
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}
