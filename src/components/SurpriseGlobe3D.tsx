import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Destination } from '../types/karvaan';
import { DESTINATION_COORDS } from '../utils/passportUtils';
import { badgeSoundEngine } from '../utils/badgeAudioHaptics';
import { evaluateDetentTick } from '../utils/globeAudioHelpers';
import { createTerracottaGlobeTextures } from '../utils/surpriseGlobeTextures';
import {
  computeDestinationTargetRotation,
  degToRad,
  easeInOutCubic,
  easeOutQuint,
  latLngToCartesian,
  shortestAngleDelta,
} from '../utils/surpriseGlobeUtils';

export interface SpinRequest {
  seq: number;
  destinationId: string;
}

interface SurpriseGlobe3DProps {
  destinations: Destination[];
  spinRequest: SpinRequest | null;
  selectedDestinationId: string | null;
  soundEnabled?: boolean;
  onSpinComplete: (destinationId: string) => void;
  onFlickSpin: () => void;
  onSelectPin: (destinationId: string) => void;
  onWebGLFallback: () => void;
}

interface PinVisual {
  id: string;
  group: THREE.Group;
  headMat: THREE.MeshStandardMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.MeshBasicMaterial;
  hitMesh: THREE.Mesh;
  baseEmissive: number;
}

const DEFAULT_CAMERA_Z = 5.45;
const FOCUSED_CAMERA_Z = 4.65;
const CAMERA_Y = 0.56;
const CAMERA_PITCH_OFFSET = Math.atan2(CAMERA_Y, FOCUSED_CAMERA_Z);
const SPIN_DURATION_MS = 2000;
const GLOBE_RADIUS = 1.0;

function detectSoftwareWebGL(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (!ext) return false;
    const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    return /swiftshader|llvmpipe|software|mesa offscreen|subzero/i.test(
      rendererStr
    );
  } catch {
    return false;
  }
}

export const SurpriseGlobe3D: React.FC<SurpriseGlobe3DProps> = ({
  destinations,
  spinRequest,
  selectedDestinationId,
  soundEnabled = true,
  onSpinComplete,
  onFlickSpin,
  onSelectPin,
  onWebGLFallback,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);

  // Store callbacks & latest props in refs so WebGL scene mounts strictly once.
  const destinationsRef = useRef<Destination[]>(destinations);
  const selectedIdRef = useRef<string | null>(selectedDestinationId);
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  const onSpinCompleteRef = useRef(onSpinComplete);
  const onFlickSpinRef = useRef(onFlickSpin);
  const onSelectPinRef = useRef(onSelectPin);
  const onFallbackRef = useRef(onWebGLFallback);

  const pendingSpinRef = useRef<SpinRequest | null>(null);
  const handledSpinSeqRef = useRef<number>(-1);

  destinationsRef.current = destinations;
  selectedIdRef.current = selectedDestinationId;
  soundEnabledRef.current = soundEnabled;
  onSpinCompleteRef.current = onSpinComplete;
  onFlickSpinRef.current = onFlickSpin;
  onSelectPinRef.current = onSelectPin;
  onFallbackRef.current = onWebGLFallback;

  useEffect(() => {
    if (spinRequest && spinRequest.seq !== handledSpinSeqRef.current) {
      pendingSpinRef.current = spinRequest;
    }
  }, [spinRequest]);

  useEffect(() => {
    const mount = mountRef.current;
    const host = hostRef.current;
    if (!mount || !host) return;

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

    const gl = renderer.getContext();
    const isSoftwareGl = detectSoftwareWebGL(gl);
    const maxDpr = isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio || 1, 1.5);

    renderer.setPixelRatio(maxDpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('aria-label', 'Interactive 3D Karvaan destination globe');
    mount.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      onFallbackRef.current();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();

    const width = Math.max(240, mount.clientWidth || 320);
    const height = Math.max(240, mount.clientHeight || 300);
    renderer.setSize(width, height, false);

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0, CAMERA_Y, DEFAULT_CAMERA_Z);
    camera.lookAt(0, 0, 0);

    // Procedural RoomEnvironment for crisp metallic orbital ring reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Warm key + cool sky hemisphere lighting contrast
    const hemiLight = new THREE.HemisphereLight(0xd9e8f8, 0x5c341f, 0.55);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.75);
    keyLight.position.set(4.5, 4.2, 5.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xffb580, 0.65);
    rimLight.position.set(-4.2, 1.4, -3.5);
    scene.add(rimLight);

    // --- Composite Multi-Part Globe Sculpture ---
    const globeAssembly = new THREE.Group();
    globeAssembly.rotation.order = 'XYZ';
    scene.add(globeAssembly);

    // Initial view faces India squarely
    const initialRot = computeDestinationTargetRotation(21.5, 78.5, CAMERA_PITCH_OFFSET);
    globeAssembly.rotation.y = initialRot.yaw;
    globeAssembly.rotation.x = initialRot.pitch;

    // 1. Matte terracotta dotted-land sphere
    const maxAnisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    const textures = createTerracottaGlobeTextures(maxAnisotropy);
    const sphereGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 48, 36);
    const sphereMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.colorMap,
      bumpMap: textures.bumpMap,
      bumpScale: 0.014,
      roughnessMap: textures.roughnessMap,
      roughness: 1.0, // roughnessMap drives matte clay (0.88) vs satin dots (0.68)
      metalness: 0.04,
    });
    const globeMesh = new THREE.Mesh(sphereGeo, sphereMat);
    globeAssembly.add(globeMesh);

    // 2. Warm Fresnel rim glow shell
    const rimGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.065, 40, 28);
    const rimMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color('#ffbe88') },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mvPosition.xyz;
          vNormalView = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormalView;
        varying vec3 vViewPos;
        void main() {
          vec3 viewDir = normalize(vViewPos);
          float rim = 1.0 - max(0.0, dot(normalize(vNormalView), viewDir));
          float alpha = pow(rim, 3.2) * 0.18;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const rimMesh = new THREE.Mesh(rimGeo, rimMat);
    globeAssembly.add(rimMesh);

    // 3. Brushed brass polar axis finials
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xd9a45f,
      metalness: 0.88,
      roughness: 0.24,
    });
    const copperMat = new THREE.MeshStandardMaterial({
      color: 0xc2773e,
      metalness: 0.85,
      roughness: 0.29,
    });
    const finialCollarGeo = new THREE.CylinderGeometry(0.055, 0.088, 0.042, 20);
    const finialCapGeo = new THREE.SphereGeometry(0.032, 16, 12);

    const northCollar = new THREE.Mesh(finialCollarGeo, brassMat);
    northCollar.position.set(0, GLOBE_RADIUS + 0.008, 0);
    const northCap = new THREE.Mesh(finialCapGeo, brassMat);
    northCap.position.set(0, GLOBE_RADIUS + 0.034, 0);

    const southCollar = new THREE.Mesh(finialCollarGeo, brassMat);
    southCollar.rotation.x = Math.PI;
    southCollar.position.set(0, -(GLOBE_RADIUS + 0.008), 0);
    const southCap = new THREE.Mesh(finialCapGeo, brassMat);
    southCap.position.set(0, -(GLOBE_RADIUS + 0.034), 0);

    globeAssembly.add(northCollar, northCap, southCollar, southCap);

    // 4. Sculptural brushed brass & copper orbital rings
    const orbitalRig = new THREE.Group();
    scene.add(orbitalRig);

    const primaryRingGroup = new THREE.Group();
    primaryRingGroup.rotation.set(degToRad(68), degToRad(-16), degToRad(14));
    const primaryRingGeo = new THREE.TorusGeometry(1.32, 0.015, 14, 96);
    const primaryRing = new THREE.Mesh(primaryRingGeo, brassMat);
    primaryRingGroup.add(primaryRing);

    // Orbiting brass node bead on primary ring
    const nodeGeo = new THREE.SphereGeometry(0.038, 16, 12);
    const brightBrassNodeMat = new THREE.MeshStandardMaterial({
      color: 0xffe0aa,
      metalness: 0.85,
      roughness: 0.18,
      emissive: 0xff8a2a,
      emissiveIntensity: 0.45,
    });
    const nodeBead1 = new THREE.Mesh(nodeGeo, brightBrassNodeMat);
    nodeBead1.position.set(1.32, 0, 0);
    primaryRingGroup.add(nodeBead1);

    const secondaryRingGroup = new THREE.Group();
    secondaryRingGroup.rotation.set(degToRad(108), degToRad(26), degToRad(-18));
    const secondaryRingGeo = new THREE.TorusGeometry(1.49, 0.009, 12, 96);
    const secondaryRing = new THREE.Mesh(secondaryRingGeo, copperMat);
    secondaryRingGroup.add(secondaryRing);

    const nodeGeo2 = new THREE.SphereGeometry(0.026, 12, 10);
    const nodeBead2 = new THREE.Mesh(nodeGeo2, brightBrassNodeMat);
    nodeBead2.position.set(-1.49, 0, 0);
    secondaryRingGroup.add(nodeBead2);

    orbitalRig.add(primaryRingGroup, secondaryRingGroup);

    // 5. Destination Beacon Pins (strictly from existing Karvaan destinations)
    const pinStemGeo = new THREE.CylinderGeometry(0.007, 0.013, 0.072, 10);
    const pinHeadGeo = new THREE.SphereGeometry(0.028, 12, 10);
    const pinHaloGeo = new THREE.RingGeometry(0.034, 0.056, 24);
    const pinHitGeo = new THREE.SphereGeometry(0.095, 8, 8);
    const pinHitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });

    const pins: PinVisual[] = [];
    const pinHitMeshes: THREE.Mesh[] = [];
    const upAxis = new THREE.Vector3(0, 1, 0);
    const zAxis = new THREE.Vector3(0, 0, 1);
    const normalVec = new THREE.Vector3();

    destinationsRef.current.forEach((dest) => {
      const coord = DESTINATION_COORDS[dest.id];
      if (!coord) return;

      const pos = latLngToCartesian(coord.lat, coord.lng, GLOBE_RADIUS);
      normalVec.set(pos.x, pos.y, pos.z).normalize();

      const pinGroup = new THREE.Group();
      pinGroup.position.set(pos.x, pos.y, pos.z);
      pinGroup.quaternion.setFromUnitVectors(upAxis, normalVec);

      const stem = new THREE.Mesh(pinStemGeo, brassMat);
      stem.position.set(0, 0.032, 0);
      pinGroup.add(stem);

      const headMat = new THREE.MeshStandardMaterial({
        color: 0xffe4bc,
        emissive: 0xff7a1a,
        emissiveIntensity: 1.15,
        roughness: 0.25,
        metalness: 0.15,
      });
      const head = new THREE.Mesh(pinHeadGeo, headMat);
      head.position.set(0, 0.076, 0);
      pinGroup.add(head);

      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xff943d,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const haloMesh = new THREE.Mesh(pinHaloGeo, haloMat);
      haloMesh.position.set(0, 0.012, 0);
      haloMesh.quaternion.setFromUnitVectors(zAxis, upAxis);
      pinGroup.add(haloMesh);

      const hitMesh = new THREE.Mesh(pinHitGeo, pinHitMat);
      hitMesh.position.set(0, 0.055, 0);
      hitMesh.userData.destinationId = dest.id;
      pinGroup.add(hitMesh);

      globeAssembly.add(pinGroup);
      pinHitMeshes.push(hitMesh);
      pins.push({
        id: dest.id,
        group: pinGroup,
        headMat,
        haloMesh,
        haloMat,
        hitMesh,
        baseEmissive: 1.15,
      });
    });

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // --- Pre-allocated animation & interaction state (no GC churn) ---
    let isVisible = true;
    let isDisposed = false;
    let rafId: number | null = null;
    let softwareTimerId: number | null = null;
    let lastTime = performance.now();
    let elapsed = 0;

    // Velocity & drag state
    let isDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    let dragDistance = 0;
    let velYaw = 0;
    let velPitch = 0;
    let lastDragMoveMs = 0;

    // Spin transition state
    let isSpinning = false;
    let spinStartMs = 0;
    let spinStartYaw = initialRot.yaw;
    let spinStartPitch = initialRot.pitch;
    let spinTargetYaw = initialRot.yaw;
    let spinTargetPitch = initialRot.pitch;
    let spinDestId: string | null = null;
    let focusAmount = 0; // 0 = idle zoom, 1 = zoomed toward selected pin
    let targetFocusAmount = 0;
    let pulseStartMs = 0;

    // Detent tick audio tracking
    let tickAnchorYaw = initialRot.yaw;
    let lastTickMs = 0;

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const maybeEmitDetentTick = (
      currentYaw: number,
      nowMs: number,
      angularSpeedRadPerSec: number
    ) => {
      const res = evaluateDetentTick(
        currentYaw,
        tickAnchorYaw,
        lastTickMs,
        nowMs,
        angularSpeedRadPerSec
      );
      tickAnchorYaw = res.nextAnchorAngle;
      lastTickMs = res.nextLastTickMs;
      if (res.shouldTick && soundEnabledRef.current) {
        badgeSoundEngine.playGlobeTick(res.velocityRatio, true);
      }
    };

    const startSpinToDestination = (destId: string, seq: number) => {
      const coord = DESTINATION_COORDS[destId];
      if (!coord) return;
      handledSpinSeqRef.current = seq;
      pendingSpinRef.current = null;

      const target = computeDestinationTargetRotation(
        coord.lat,
        coord.lng,
        CAMERA_PITCH_OFFSET
      );
      spinStartYaw = globeAssembly.rotation.y;
      spinStartPitch = globeAssembly.rotation.x;
      tickAnchorYaw = spinStartYaw;

      const deltaYaw = shortestAngleDelta(spinStartYaw, target.yaw);
      const extraTurns = Math.PI * 4; // 2 smooth full turns
      spinTargetYaw = spinStartYaw + deltaYaw + extraTurns;
      spinTargetPitch = Math.max(-0.95, Math.min(0.95, target.pitch));

      spinDestId = destId;
      isSpinning = true;
      spinStartMs = performance.now();
      targetFocusAmount = 0;
      velYaw = 0;
      velPitch = 0;
      host.setAttribute('data-globe-state', 'spinning');
      if (soundEnabledRef.current) {
        badgeSoundEngine.playGlobeTick(0.65, true);
      }
    };

    // Pointer interaction handlers
    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      dragDistance = 0;
      lastDragMoveMs = performance.now();
      velYaw = 0;
      velPitch = 0;
      if (isSpinning) {
        isSpinning = false;
        host.setAttribute('data-globe-state', 'idle');
      }
      targetFocusAmount = 0;
      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const now = performance.now();
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      const dtSec = Math.max(0.008, (now - lastDragMoveMs) / 1000);

      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      lastDragMoveMs = now;
      dragDistance += Math.hypot(dx, dy);

      const sens = 0.0075;
      globeAssembly.rotation.y += dx * sens;
      globeAssembly.rotation.x = Math.max(
        -0.95,
        Math.min(0.95, globeAssembly.rotation.x + dy * sens)
      );

      velYaw = (dx * sens) / dtSec;
      velPitch = (dy * sens) / dtSec;
      maybeEmitDetentTick(
        globeAssembly.rotation.y,
        now,
        Math.hypot(velYaw, velPitch)
      );
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }

      // Tap directly on a glowing destination beacon
      if (dragDistance < 6) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(pinHitMeshes, false);
        if (hits.length > 0) {
          const id = String(hits[0].object.userData.destinationId || '');
          if (id) {
            onSelectPinRef.current(id);
            return;
          }
        }
        return;
      }

      // Firm flick launches a random eased spin landing
      const releaseSpeed = Math.hypot(velYaw, velPitch);
      if (releaseSpeed > 2.8 && dragDistance > 28) {
        onFlickSpinRef.current();
      }
    };

    const onPointerCancel = () => {
      isDragging = false;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerCancel);

    // Resize observer keeps aspect ratio razor sharp
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(200, Math.floor(entry.contentRect.width));
        const h = Math.max(200, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObserver.observe(mount);

    // Pause render loop completely when scrolled off-screen
    const intersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const nextVisible = Boolean(entry?.isIntersecting);
        if (nextVisible === isVisible) return;
        isVisible = nextVisible;
        if (isVisible && !isDisposed) {
          lastTime = performance.now();
          scheduleNext();
        }
      },
      { threshold: 0.05 }
    );
    intersectionObserver.observe(host);

    const tick = (now: number) => {
      if (isDisposed || !isVisible) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;

      // Consume queued spin request from React
      if (pendingSpinRef.current) {
        startSpinToDestination(
          pendingSpinRef.current.destinationId,
          pendingSpinRef.current.seq
        );
      }

      if (isSpinning) {
        const prevYaw = globeAssembly.rotation.y;
        const progress = Math.min(1, (now - spinStartMs) / SPIN_DURATION_MS);
        const eased = easeInOutCubic(progress);
        globeAssembly.rotation.y =
          spinStartYaw + (spinTargetYaw - spinStartYaw) * eased;
        globeAssembly.rotation.x =
          spinStartPitch + (spinTargetPitch - spinStartPitch) * eased;

        const instSpeed = Math.abs(globeAssembly.rotation.y - prevYaw) / dt;
        maybeEmitDetentTick(globeAssembly.rotation.y, now, instSpeed);

        // Slight playful pull-back mid-spin, then zoom gently toward target pin
        if (progress > 0.65) {
          targetFocusAmount = easeOutQuint((progress - 0.65) / 0.35);
        }

        if (progress >= 1) {
          isSpinning = false;
          targetFocusAmount = 1;
          pulseStartMs = now;
          host.setAttribute('data-globe-state', 'focused');
          if (spinDestId) {
            host.setAttribute('data-selected-destination', spinDestId);
            if (typeof navigator !== 'undefined' && navigator.vibrate) {
              try {
                navigator.vibrate(18);
              } catch {
                // Ignore vibration failures
              }
            }
            onSpinCompleteRef.current(spinDestId);
          }
        }
      } else if (!isDragging) {
        const speed = Math.hypot(velYaw, velPitch);
        if (speed > 0.015) {
          globeAssembly.rotation.y += velYaw * dt;
          globeAssembly.rotation.x = Math.max(
            -0.95,
            Math.min(0.95, globeAssembly.rotation.x + velPitch * dt)
          );
          if (speed > 0.65) {
            maybeEmitDetentTick(globeAssembly.rotation.y, now, speed);
          }
          const damping = Math.exp(-3.4 * dt);
          velYaw *= damping;
          velPitch *= damping;
        } else if (!selectedIdRef.current) {
          // Idle slow auto-rotation when no pin is actively focused
          globeAssembly.rotation.y += dt * 0.16;
          tickAnchorYaw = globeAssembly.rotation.y;
        } else {
          // Ultra-gentle breathing sway when focused on a revealed destination
          globeAssembly.rotation.y += Math.sin(elapsed * 0.8) * dt * 0.014;
          tickAnchorYaw = globeAssembly.rotation.y;
        }
      }

      // Smooth camera zoom toward focused pin
      const camEase = 1 - Math.exp(-4.5 * dt);
      focusAmount += (targetFocusAmount - focusAmount) * camEase;
      camera.position.z =
        DEFAULT_CAMERA_Z + (FOCUSED_CAMERA_Z - DEFAULT_CAMERA_Z) * focusAmount;
      camera.lookAt(0, 0, 0);

      // Gentle independent orbital ring drift
      primaryRingGroup.rotation.z = degToRad(14) + elapsed * 0.14;
      secondaryRingGroup.rotation.z = degToRad(-18) - elapsed * 0.1;

      // Update beacon glow & pulse halo animations
      const activeId = selectedIdRef.current;
      const arrivalBurst =
        pulseStartMs > 0 ? Math.max(0, 1 - (now - pulseStartMs) / 1400) : 0;

      for (let i = 0; i < pins.length; i += 1) {
        const pin = pins[i];
        const isActive = activeId !== null && pin.id === activeId;
        const phase = (elapsed * (isActive ? 1.85 : 0.75) + i * 0.27) % 1;
        const ringScale = isActive
          ? 0.9 + phase * (1.85 + arrivalBurst * 0.8)
          : 0.75 + phase * 0.75;
        pin.haloMesh.scale.set(ringScale, ringScale, 1);
        pin.haloMat.opacity = (isActive ? 0.9 : 0.42) * (1 - phase);
        pin.headMat.emissiveIntensity = isActive
          ? 2.25 + arrivalBurst * 1.1 + Math.sin(elapsed * 5) * 0.3
          : pin.baseEmissive;
        pin.group.scale.setScalar(isActive ? 1.24 + arrivalBurst * 0.18 : 1.0);
      }

      renderer.render(scene, camera);
      scheduleNext();
    };

    const scheduleNext = () => {
      if (isDisposed || !isVisible) return;
      if (isSoftwareGl) {
        softwareTimerId = window.setTimeout(() => {
          rafId = window.requestAnimationFrame(tick);
        }, 48);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    // Draw initial frame immediately and begin loop
    host.setAttribute('data-globe-state', 'idle');
    renderer.render(scene, camera);
    scheduleNext();

    return () => {
      isDisposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (softwareTimerId !== null) window.clearTimeout(softwareTimerId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerCancel);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);

      textures.dispose();
      sphereGeo.dispose();
      sphereMat.dispose();
      rimGeo.dispose();
      rimMat.dispose();
      finialCollarGeo.dispose();
      finialCapGeo.dispose();
      brassMat.dispose();
      copperMat.dispose();
      primaryRingGeo.dispose();
      secondaryRingGeo.dispose();
      nodeGeo.dispose();
      nodeGeo2.dispose();
      brightBrassNodeMat.dispose();
      pinStemGeo.dispose();
      pinHeadGeo.dispose();
      pinHaloGeo.dispose();
      pinHitGeo.dispose();
      pinHitMat.dispose();
      pins.forEach((p) => {
        p.headMat.dispose();
        p.haloMat.dispose();
      });
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={hostRef}
      data-testid="surprise-globe-canvas"
      data-globe-state="idle"
      data-selected-destination={selectedDestinationId || ''}
      className="relative w-full h-full cursor-grab active:cursor-grabbing select-none"
    >
      <div ref={mountRef} className="w-full h-full" />
    </div>
  );
};

export default SurpriseGlobe3D;
