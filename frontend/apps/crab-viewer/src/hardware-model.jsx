import { useEffect, useRef, useState } from 'react';
import { Box3, Color, HemisphereLight, DirectionalLight, Scene, PerspectiveCamera, Vector3, WebGLRenderer, SRGBColorSpace } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createGltfLoader, getCappedDpr } from './three-helpers';
import hardwareUrl from './assets/models/hardware.glb?url';

export function HardwareModel({ model }) {
  const mount = useRef(null);
  const [status, setStatus] = useState('正在加载 3D 模型…');

  useEffect(() => {
    const host = mount.current;
    let renderer;
    try {
      renderer = new WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      setStatus('当前浏览器无法启动 3D 渲染。');
      return;
    }
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setPixelRatio(getCappedDpr());
    const scene = new Scene();
    scene.add(new HemisphereLight('#fff6e9', '#998e82', 2.65));
    const key = new DirectionalLight('#fff8ed', 2.35);
    key.position.set(1.2, 2.5, 2);
    scene.add(key);
    const fill = new DirectionalLight('#edf5ff', .8);
    fill.position.set(-1, -1, 1);
    scene.add(fill);
    const camera = new PerspectiveCamera(36, 1, .001, 10);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    renderer.setClearColor(new Color('#f5f0e8'), 1);
    host.append(renderer.domElement);
    renderer.domElement.setAttribute('aria-label', '可旋转硬件模型');
    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height) return;
      renderer.setPixelRatio(getCappedDpr());
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      renderer.render(scene, camera);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    controls.addEventListener('change', () => renderer.render(scene, camera));
    let disposed = false;
    let asset;
    function free(root) {
      const geometries = new Set();
      const materials = new Set();
      root.traverse(({ isMesh, geometry, material }) => {
        if (!isMesh) return;
        geometries.add(geometry);
        for (const item of Array.isArray(material) ? material : [material]) materials.add(item);
      });
      geometries.forEach((item) => item.dispose());
      materials.forEach((item) => item.dispose());
    }
    createGltfLoader().loadAsync(hardwareUrl).then(({ scene: kit }) => {
      if (disposed) { free(kit); return; }
      asset = kit;
      const item = kit.children.find((entry) => entry.userData.hardware_id === model);
      if (!item) throw new Error('缺少所选硬件的网格');
      for (const child of kit.children) child.visible = child === item;
      scene.add(kit);
      const bounds = new Box3().setFromObject(item);
      const center = bounds.getCenter(new Vector3());
      const span = bounds.getSize(new Vector3()).length();
      controls.target.copy(center);
      controls.minDistance = span * .55;
      controls.maxDistance = span * 6;
      camera.position.copy(new Vector3(.65, 1.40, 1.15).normalize().multiplyScalar(span * 1.65)).add(center);
      controls.update();
      resize();
      setStatus('');
    }).catch(() => { if (!disposed) setStatus('硬件模型加载失败。'); });

    return () => {
      disposed = true;
      observer.disconnect();
      controls.dispose();
      if (asset) free(asset);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [model]);

  return <div className="hardware-model" ref={mount}>{status && <p role="status">{status}</p>}</div>;
}
