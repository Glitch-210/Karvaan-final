import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  BadgeBackStats,
  getMilestoneConfigByTier,
  MilestoneTier,
  sampleSpinRotation,
} from '../config/milestoneBadges';
import { createBadgeCardTextures } from '../utils/badgeCardTextures';

export interface BadgeCard3DCanvasProps {
  tier: MilestoneTier;
  userName: string;
  unlockedAt?: string;
  serial: string;
  stats: BadgeBackStats;
  onSpinTelemetry?: (sample: {
    rotYRad: number;
    angularVelocityRadSec: number;
    edgeGlintIntensity: number;
    inSlowMo: boolean;
    motionBlurPx: number;
  }) => void;
  onSpinComplete: () => void;
  onWebGLFallback: () => void;
}

function createRoundedCardShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = width / 2;
  const hh = height / 2;
  s.moveTo(-hw + radius, -hh);
  s.lineTo(hw - radius, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + radius);
  s.lineTo(hw, hh - radius);
  s.quadraticCurveTo(hw, hh, hw - radius, hh);
  s.lineTo(-hw + radius, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - radius);
  s.lineTo(-hw, -hh + radius);
  s.quadraticCurveTo(-hw, -hh, -hw + radius, -hh);
  return s;
}

/**
 * Three.js PBR beveled 3D card mesh rendered during Stage 3 of the unlock
 * ceremony so metallic specular reflections, studio RoomEnvironment maps,
 * orbiting tier particles, dolly zoom, and 360-degree spins respond physically.
 */
export const BadgeCard3DCanvas: React.FC<BadgeCard3DCanvasProps> = ({
  tier,
  userName,
  unlockedAt,
  serial,
  stats,
  onSpinTelemetry,
  onSpinComplete,
  onWebGLFallback,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const onTelemetryRef = useRef(onSpinTelemetry);
  const onCompleteRef = useRef(onSpinComplete);
  const onFallbackRef = useRef(onWebGLFallback);

  onTelemetryRef.current = onSpinTelemetry;
  onCompleteRef.current = onSpinComplete;
  onFallbackRef.current = onWebGLFallback;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const cfg = getMilestoneConfigByTier(tier);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      onFallbackRef.current();
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const width = Math.max(280, host.clientWidth || 380);
    const height = Math.max(380, host.clientHeight || 520);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    host.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      onFallbackRef.current();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 30);
    const baseCameraZ = 5.4;
    camera.position.set(0, 0.08, baseCameraZ);

    // Baked RoomEnvironment studio reflections for beveled metal edges
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const hemi = new THREE.HemisphereLight(0xfff6e8, 0x221622, 0.85);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
    keyLight.position.set(3.2, 3.8, 5.2);
    scene.add(keyLight);
    const rimColor = tier === 3 ? 0xffd36b : tier === 2 ? 0x60a5fa : 0xf0c28a;
    const rimLight = new THREE.DirectionalLight(rimColor, 1.45);
    rimLight.position.set(-4.0, 1.2, -3.5);
    scene.add(rimLight);

    // Composite beveled 3D card slab
    const cardGroup = new THREE.Group();
    scene.add(cardGroup);

    const cardW = 1.9;
    const cardH = 2.7;
    const cardShape = createRoundedCardShape(cardW, cardH, 0.13);
    const bevelGeo = new THREE.ExtrudeGeometry(cardShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 3,
      curveSegments: 16,
    });
    bevelGeo.center();

    const metalColor = tier === 3 ? 0xf2c553 : tier === 2 ? 0xd9e4f0 : 0xc98b4b;
    const metalMat = new THREE.MeshStandardMaterial({
      color: metalColor,
      metalness: 0.92,
      roughness: tier === 2 ? 0.18 : 0.24,
    });
    const slabMesh = new THREE.Mesh(bevelGeo, metalMat);
    cardGroup.add(slabMesh);

    const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const cardTextures = createBadgeCardTextures({
      tier,
      userName,
      unlockedAt,
      serial,
      stats,
      maxAnisotropy: maxAniso,
    });

    const faceGeo = new THREE.PlaneGeometry(cardW - 0.015, cardH - 0.015);
    const frontMat = new THREE.MeshStandardMaterial({
      map: cardTextures.frontMap,
      roughness: tier === 2 ? 0.24 : 0.34,
      metalness: tier === 3 ? 0.42 : 0.22,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: cardTextures.backMap,
      roughness: 0.36,
      metalness: 0.2,
    });

    const frontMesh = new THREE.Mesh(faceGeo, frontMat);
    frontMesh.position.z = 0.048;
    const backMesh = new THREE.Mesh(faceGeo, backMat);
    backMesh.rotation.y = Math.PI;
    backMesh.position.z = -0.048;
    cardGroup.add(frontMesh, backMesh);

    // Orbiting tier particles (capped per tier)
    const particleCount = tier === 3 ? 72 : tier === 2 ? 44 : 26;
    const positions = new Float32Array(particleCount * 3);
    const radii = new Float32Array(particleCount);
    const angles = new Float32Array(particleCount);
    const yOffsets = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i += 1) {
      radii[i] = 1.45 + Math.random() * 0.95;
      angles[i] = Math.random() * Math.PI * 2;
      yOffsets[i] = (Math.random() - 0.5) * 3.1;
      positions[i * 3] = Math.cos(angles[i]) * radii[i];
      positions[i * 3 + 1] = yOffsets[i];
      positions[i * 3 + 2] = Math.sin(angles[i]) * radii[i] * 0.55;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: rimColor,
      size: tier === 3 ? 0.065 : 0.05,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const particlePoints = new THREE.Points(pGeo, pMat);
    scene.add(particlePoints);

    const startTime = performance.now();
    const spinDuration = cfg.timings.spinDurationMs;
    let rafId: number | null = null;
    let disposed = false;
    let completed = false;

    const tick = (now: number) => {
      if (disposed) return;
      const elapsed = now - startTime;
      const sample = sampleSpinRotation(tier, elapsed);

      cardGroup.rotation.y = sample.rotYRad;
      cardGroup.rotation.x = sample.rotXRad;

      // Subtle 3% dolly-in + handheld camera drift
      camera.position.z = baseCameraZ / sample.dollyFactor;
      camera.position.x = Math.sin(elapsed * 0.0022) * 0.04;
      camera.position.y = 0.08 + Math.cos(elapsed * 0.0018) * 0.03;
      camera.lookAt(0, 0, 0);

      // Orbit particles gently around the spinning card
      const posAttr = pGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < particleCount; i += 1) {
        const a = angles[i] + elapsed * 0.0018 * (tier === 3 ? 1.35 : 1);
        posAttr.setXYZ(
          i,
          Math.cos(a) * radii[i],
          yOffsets[i] + Math.sin(a * 1.4) * 0.14,
          Math.sin(a) * radii[i] * 0.55
        );
      }
      posAttr.needsUpdate = true;

      // Dynamic key light tracking rotation angle so metallic specular glints sweep naturally
      keyLight.position.x = Math.sin(sample.rotYRad * 0.5) * 4.5 + 1.8;

      onTelemetryRef.current?.({
        rotYRad: sample.rotYRad,
        angularVelocityRadSec: sample.angularVelocityRadSec,
        edgeGlintIntensity: sample.edgeGlintIntensity,
        inSlowMo: sample.inSlowMo,
        motionBlurPx: sample.motionBlurPx,
      });

      renderer.render(scene, camera);

      if (elapsed >= spinDuration) {
        if (!completed) {
          completed = true;
          onCompleteRef.current();
        }
        return;
      }
      rafId = window.requestAnimationFrame(tick);
    };

    renderer.render(scene, camera);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      cardTextures.dispose();
      bevelGeo.dispose();
      faceGeo.dispose();
      metalMat.dispose();
      frontMat.dispose();
      backMat.dispose();
      pGeo.dispose();
      pMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [tier, userName, unlockedAt, serial, stats]);

  return (
    <div
      ref={hostRef}
      data-testid="badge-unlock-3d-canvas"
      className="w-[300px] h-[420px] sm:w-[340px] sm:h-[470px] relative"
      aria-hidden="true"
    />
  );
};

export default BadgeCard3DCanvas;
