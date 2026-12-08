import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export function isCompactViewport() {
  return typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(pointer: coarse), (max-width: 760px)').matches);
}

export function getCappedDpr() {
  if (typeof window === 'undefined') return 1;
  const raw = window.devicePixelRatio || 1;
  return Math.min(Math.max(1, raw), isCompactViewport() ? 1.25 : 1.5);
}

export function createGltfLoader() {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}
