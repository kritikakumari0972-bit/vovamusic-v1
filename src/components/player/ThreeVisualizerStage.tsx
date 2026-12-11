import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { audioEqualizerEngine } from '../../services/player/audioEqualizerEngine';
import { ArtworkNeonPalette } from '../../utils/artworkPalette';
import { VisualizerConfig } from '../../services/player/visualizerConfig';

interface ThreeVisualizerStageProps {
  isPlaying: boolean;
  palette: ArtworkNeonPalette;
  config: VisualizerConfig;
  className?: string;
}

export const ThreeVisualizerStage: React.FC<ThreeVisualizerStageProps> = ({
  isPlaying,
  palette,
  config,
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglUnsupported, setWebglUnsupported] = useState(false);

  const isPlayingRef = useRef(isPlaying);
  const paletteRef = useRef(palette);
  const configRef = useRef(config);
  isPlayingRef.current = isPlaying;
  paletteRef.current = palette;
  configRef.current = config;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      const testCanvas = document.createElement('canvas');
      const gl =
        testCanvas.getContext('webgl2') ||
        testCanvas.getContext('webgl') ||
        testCanvas.getContext('experimental-webgl');
      if (!gl) {
        setWebglUnsupported(true);
        return;
      }
      const debugInfo = (gl as WebGLRenderingContext).getExtension('WEBGL_debug_renderer_info');
      const rendererStr = debugInfo
        ? String((gl as WebGLRenderingContext).getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
        : '';
      const isSoftwareGl = /swiftshader|llvmpipe|softpipe/i.test(rendererStr);

      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: !isSoftwareGl && configRef.current.performanceMode === 'high',
        powerPreference: configRef.current.performanceMode === 'battery_saver' ? 'low-power' : 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1.0 : 1.75));
      renderer.setSize(container.clientWidth || 360, container.clientHeight || 240);
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
    } catch {
      setWebglUnsupported(true);
      return;
    }

    const scene = new THREE.Scene();
    const width = Math.max(240, container.clientWidth || 360);
    const height = Math.max(180, container.clientHeight || 240);
    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 100);
    camera.position.set(0, 1.8, 7.2);
    camera.lookAt(0, 0, 0);

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.55);
    const keyLight = new THREE.PointLight(paletteRef.current.primary, 2.2, 24);
    keyLight.position.set(3.5, 4.5, 4);
    const rimLight = new THREE.PointLight(paletteRef.current.tertiary, 1.8, 22);
    rimLight.position.set(-4, -2, 3);
    scene.add(ambientLight, keyLight, rimLight);

    const ringGroup = new THREE.Group();
    scene.add(ringGroup);

    const pillarCount = 36;
    const pillars: THREE.Mesh[] = [];
    const pillarGeo = new THREE.BoxGeometry(0.16, 1, 0.16);
    for (let i = 0; i < pillarCount; i++) {
      const angle = (i / pillarCount) * Math.PI * 2;
      const mat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? paletteRef.current.primary : paletteRef.current.secondary,
        emissive: i % 3 === 0 ? paletteRef.current.tertiary : paletteRef.current.primary,
        emissiveIntensity: 0.45,
        roughness: 0.28,
        metalness: 0.65,
      });
      const mesh = new THREE.Mesh(pillarGeo, mat);
      const radius = 2.45;
      mesh.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
      mesh.rotation.y = -angle;
      ringGroup.add(mesh);
      pillars.push(mesh);
    }

    const coreGeo = new THREE.IcosahedronGeometry(0.95, 1);
    const coreMat = new THREE.MeshStandardMaterial({
      color: paletteRef.current.secondary,
      emissive: paletteRef.current.primary,
      emissiveIntensity: 0.5,
      wireframe: true,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    scene.add(coreMesh);

    const spectrumBuf = new Float32Array(pillarCount);
    const motionQuery =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    let reducedMotion = Boolean(motionQuery?.matches);
    let rafId = 0;
    let waitTimer: ReturnType<typeof setTimeout> | null = null;
    let lastRenderTs = 0;
    let phase = 0;
    let disposed = false;

    const renderFrame = (ts: number) => {
      if (disposed || !renderer) return;

      const cfg = configRef.current;
      if (cfg.pauseWhenInactive && typeof document !== 'undefined' && document.hidden) {
        return;
      }

      const dt = lastRenderTs ? Math.min(0.05, (ts - lastRenderTs) / 1000) : 0.016;
      lastRenderTs = ts;

      const snap = audioEqualizerEngine.sampleSpectrum(
        spectrumBuf,
        pillarCount,
        isPlayingRef.current,
        false,
        [cfg.freqMinHz, cfg.freqMaxHz]
      );

      const pal = paletteRef.current;
      const p1 = cfg.colorSource === 'custom' ? cfg.customPrimaryColor : cfg.colorSource === 'theme' ? '#22d3ee' : pal.primary;
      const p2 = cfg.colorSource === 'custom' ? cfg.customSecondaryColor : cfg.colorSource === 'theme' ? '#a855f7' : pal.secondary;

      keyLight.color.set(p1);
      rimLight.color.set(p2);
      coreMat.color.set(p2);
      coreMat.emissive.set(p1);

      const sens = cfg.sensitivity;
      if (snap.hasLiveSignal && isPlayingRef.current && !reducedMotion) {
        phase += dt * 0.65 * cfg.speed;
        const coreScale = 0.85 + Math.min(1.1, snap.bass * sens * 0.85);
        coreMesh.scale.setScalar(coreScale);
        coreMesh.rotation.y += dt * 0.9 * cfg.speed;
        coreMesh.rotation.x += dt * 0.4 * cfg.speed;
        ringGroup.rotation.y = phase * 0.5;
      } else {
        coreMesh.scale.setScalar(0.85);
      }

      for (let i = 0; i < pillarCount; i++) {
        const amp = snap.hasLiveSignal ? Math.min(2.6, (spectrumBuf[i] || 0) * sens * 2.4) : 0.08;
        const mesh = pillars[i];
        mesh.scale.y = Math.max(0.14, 0.2 + amp);
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.color.set(i % 2 === 0 ? p1 : p2);
        mat.emissive.set(p1);
        mat.emissiveIntensity = snap.hasLiveSignal ? 0.35 + amp * 0.35 : 0.12;
      }

      renderer.render(scene, camera);

      if (isPlayingRef.current && !reducedMotion) {
        if (snap.hasLiveSignal) {
          const fpsCap = cfg.performanceMode === 'battery_saver' ? 24 : cfg.performanceMode === 'balanced' ? 36 : 48;
          if (waitTimer) clearTimeout(waitTimer);
          waitTimer = setTimeout(() => {
            if (!disposed) rafId = window.requestAnimationFrame(renderFrame);
          }, Math.round(1000 / fpsCap));
        } else {
          if (waitTimer) clearTimeout(waitTimer);
          waitTimer = setTimeout(() => {
            if (!disposed) rafId = window.requestAnimationFrame(renderFrame);
          }, 260);
        }
      }
    };

    const handleResize = () => {
      if (!renderer || !container) return;
      const w = Math.max(200, container.clientWidth);
      const h = Math.max(140, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderFrame(performance.now());
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      reducedMotion = e.matches;
      renderFrame(performance.now());
    };
    motionQuery?.addEventListener?.('change', handleMotionChange);

    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(handleResize) : null;
    if (resizeObserver) resizeObserver.observe(container);

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (waitTimer) clearTimeout(waitTimer);
      motionQuery?.removeEventListener?.('change', handleMotionChange);
      resizeObserver?.disconnect();
      pillarGeo.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      pillars.forEach((m) => (m.material as THREE.Material).dispose());
      if (renderer) {
        renderer.dispose();
        renderer.domElement.remove();
      }
    };
  }, [isPlaying]);

  if (webglUnsupported) {
    return (
      <div className={`flex items-center justify-center rounded-2xl border border-white/10 bg-black/40 p-4 text-center text-xs text-slate-300 ${className}`}>
        3D WebGL is unavailable on this browser driver. Switch visualizer mode to Spectrum or Tunnel for GPU-free canvas rendering.
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="three-visualizer-stage"
      className={`w-full h-full min-h-[160px] ${className}`}
    />
  );
};
