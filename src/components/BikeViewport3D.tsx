import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BIG_NINE_80_PARTS,
  BikeSystemId,
  CameraFocus,
  PartId,
} from '../data/bigNine80Data';
import { buildBigNine80 } from '../three/buildBigNine80';
import {
  createProceduralTextures,
  FRAME_COLORWAYS,
  FrameColorwayConfig,
  FrameColorwayId,
} from '../three/proceduralTextures';
import { computeExplodeOffset } from '../utils/bikeLogic';

export interface CameraCommand {
  id: number;
  focus: CameraFocus;
}

export interface QuizVisualState {
  active: boolean;
  feedbackPartId: PartId | null;
  feedbackCorrect: boolean | null;
  revealTargetId: PartId | null;
}

interface BikeViewport3DProps {
  explodeAmount: number;
  activeSystem: BikeSystemId;
  selectedPartId: PartId | null;
  highlightedPartIds: PartId[];
  showLeaderLines: boolean;
  xrayMode: boolean;
  isSpinning: boolean;
  showPartLabels: boolean;
  colorwayId: FrameColorwayId;
  cameraCommand: CameraCommand | null;
  quizState: QuizVisualState;
  onSelectPart: (partId: PartId | null) => void;
  onFreehubTick?: () => void;
}

const PART_SYSTEM_MAP = new Map<PartId, Exclude<BikeSystemId, 'all'>>(
  BIG_NINE_80_PARTS.map((p) => [p.id, p.system])
);

const SHORT_PART_LABELS: Record<PartId, string> = {
  frame: 'TFS III 车架',
  bottom_bracket: 'BSA 中轴',
  fork: 'Judy 前叉',
  headset: '锥管碗组',
  handlebar: '把横/把立',
  saddle_post: '座包/座管',
  front_wheel: '29" 前轮',
  rear_wheel: '29" 后轮',
  front_brake: '前碟刹',
  rear_brake: '后碟刹',
  crankset: 'Deore 牙盘',
  cassette: '10-51T 飞轮',
  rear_derailleur: 'M6100 后拨',
  chain: '12速链条',
};

const _targetVec = new THREE.Vector3();
const _projVec = new THREE.Vector3();
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();
const _emissiveNone = new THREE.Color(0x000000);
const _emissiveSelect = new THREE.Color(0x059669);
const _emissiveWrong = new THREE.Color(0xd97706);

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export const BikeViewport3D: React.FC<BikeViewport3DProps> = ({
  explodeAmount,
  activeSystem,
  selectedPartId,
  highlightedPartIds,
  showLeaderLines,
  xrayMode,
  isSpinning,
  showPartLabels,
  colorwayId,
  cameraCommand,
  quizState,
  onSelectPart,
  onFreehubTick,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const labelElsRef = useRef<Record<string, HTMLButtonElement | null>>({});
  const [webglError, setWebglError] = useState(false);

  // Store reactive props in refs so WebGLRenderer mounts strictly once
  const stateRef = useRef({
    explodeAmount,
    activeSystem,
    selectedPartId,
    highlightedPartIds,
    showLeaderLines,
    xrayMode,
    isSpinning,
    showPartLabels,
    colorwayId,
    quizState,
    onSelectPart,
    onFreehubTick,
  });

  stateRef.current = {
    explodeAmount,
    activeSystem,
    selectedPartId,
    highlightedPartIds,
    showLeaderLines,
    xrayMode,
    isSpinning,
    showPartLabels,
    colorwayId,
    quizState,
    onSelectPart,
    onFreehubTick,
  };

  const requestRenderRef = useRef<(() => void) | null>(null);
  const setCameraGoalRef = useRef<((focus: CameraFocus) => void) | null>(null);
  const applyColorwayRef = useRef<((cfg: FrameColorwayConfig) => void) | null>(null);

  useEffect(() => {
    requestRenderRef.current?.();
  }, [
    explodeAmount,
    activeSystem,
    selectedPartId,
    highlightedPartIds,
    showLeaderLines,
    xrayMode,
    isSpinning,
    showPartLabels,
    quizState,
  ]);

  useEffect(() => {
    const cfg = FRAME_COLORWAYS.find((c) => c.id === colorwayId) ?? FRAME_COLORWAYS[0];
    applyColorwayRef.current?.(cfg);
    requestRenderRef.current?.();
  }, [colorwayId]);

  useEffect(() => {
    if (cameraCommand) {
      setCameraGoalRef.current?.(cameraCommand.focus);
    }
  }, [cameraCommand]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Scene & Studio Environment
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xe8edf3);
    scene.fog = new THREE.Fog(0xe8edf3, 5.2, 13.5);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmremGenerator.dispose();

    // Helper to compute aspect-aware camera distance so full 29er fits cleanly on narrow Android portrait screens
    const computeFramedPose = (
      focus: CameraFocus,
      w: number,
      h: number,
      explodeVal: number,
      outPos: THREE.Vector3,
      outTarget: THREE.Vector3
    ) => {
      const aspect = Math.max(w / Math.max(h, 1), 0.35);
      const liftY = explodeVal * 0.36;
      const aspectScale = aspect < 1.0 ? Math.min(2.35, 1.08 / aspect) : 1.0;
      const explodeScale = 1.0 + explodeVal * 0.22;
      const distMul = aspectScale * explodeScale;

      const ox = (focus.position[0] - focus.target[0]) * distMul;
      const oy = (focus.position[1] - focus.target[1]) * distMul;
      const oz = (focus.position[2] - focus.target[2]) * distMul;

      const portraitShiftY = aspect < 0.85 ? -0.08 : 0;
      outTarget.set(focus.target[0], focus.target[1] + liftY + portraitShiftY, focus.target[2]);
      outPos.set(
        outTarget.x + ox,
        Math.max(0.22, outTarget.y + oy),
        outTarget.z + oz
      );
    };

    const defaultFocus: CameraFocus = {
      position: [0.15, 0.92, 2.35],
      target: [0.0, 0.56, 0.0],
    };

    const camera = new THREE.PerspectiveCamera(height > width ? 42 : 36, width / height, 0.08, 40);
    const controls = new OrbitControls(camera, renderer.domElement);
    computeFramedPose(defaultFocus, width, height, 0, camera.position, controls.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 0.62;
    controls.maxDistance = 7.5;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.update();

    // Balanced 3-Point Warm/Cool Workshop Studio Lighting
    const hemiLight = new THREE.HemisphereLight(0xeef6ff, 0xcbd5e1, 0.88);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.55);
    keyLight.position.set(2.4, 3.8, 2.8);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -1.5;
    keyLight.shadow.camera.right = 1.5;
    keyLight.shadow.camera.top = 1.5;
    keyLight.shadow.camera.bottom = -1.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xdbeafe, 0.95);
    rimLight.position.set(-2.6, 2.2, -2.6);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xf1f5f9, 0.5);
    fillLight.position.set(-1.8, 1.1, 2.8);
    scene.add(fillLight);

    // Procedural Textures + User Reference PNG Decals & 3D Merida Big.Nine 80
    const initialColorway =
      FRAME_COLORWAYS.find((c) => c.id === stateRef.current.colorwayId) ?? FRAME_COLORWAYS[0];
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const textures = createProceduralTextures(maxAniso, () => {
      requestRenderRef.current?.();
    });
    const bike = buildBigNine80(textures, initialColorway);
    scene.add(bike.root);
    applyColorwayRef.current = (cfg: FrameColorwayConfig) => {
      bike.applyColorway(cfg);
    };

    // Workshop Studio Floor & Contact Shadows beneath both tires (aligned to centered M-size wheelbase +/-0.545m)
    const floorGeo = new THREE.PlaneGeometry(18, 18);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.floorGridMap,
      roughness: 0.88,
      metalness: 0.05,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = 0;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const shadowGeo = new THREE.PlaneGeometry(0.64, 0.24);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      depthWrite: false,
      opacity: 0.52,
    });
    const frontShadow = new THREE.Mesh(shadowGeo, shadowMat);
    frontShadow.rotation.x = -Math.PI / 2;
    frontShadow.position.set(0.545, 0.008, 0);
    const rearShadow = new THREE.Mesh(shadowGeo, shadowMat);
    rearShadow.rotation.x = -Math.PI / 2;
    rearShadow.position.set(-0.545, 0.008, 0);
    scene.add(frontShadow, rearShadow);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Camera transition goal state
    let hasCameraGoal = false;
    let lastFocusUsed: CameraFocus = defaultFocus;
    let lastAspectPortrait = height > width;
    let pendingResize: { w: number; h: number } | null = null;
    let spinPhase = 0;

    setCameraGoalRef.current = (focus: CameraFocus) => {
      lastFocusUsed = focus;
      const curW = Math.max(container.clientWidth, 200);
      const curH = Math.max(container.clientHeight, 200);
      computeFramedPose(
        focus,
        curW,
        curH,
        stateRef.current.explodeAmount,
        _camGoalPos,
        _camGoalTarget
      );
      hasCameraGoal = true;
      requestRender();
    };

    // Cancel scripted camera move immediately when user starts dragging
    const onControlStart = () => {
      hasCameraGoal = false;
    };
    const onControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', onControlChange);

    // Coalesced On-Demand Renderer with Software WebGL Fence Pacing
    let frameId = 0;
    let disposed = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function updateProjectedLabels() {
      if (!stateRef.current.showPartLabels) return;
      const cur = mountRef.current;
      if (!cur) return;
      const w = cur.clientWidth;
      const h = cur.clientHeight;
      if (w < 10 || h < 10) return;

      const visiblePins: Array<{ el: HTMLButtonElement; x: number; y: number }> = [];

      for (const part of BIG_NINE_80_PARTS) {
        const el = labelElsRef.current[part.id];
        if (!el) continue;
        bike.getPartWorldAnchor(part.id, _projVec);
        _projVec.project(camera);
        if (_projVec.z > 1 || _projVec.z < -1) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        const px = (_projVec.x * 0.5 + 0.5) * w;
        const py = (-_projVec.y * 0.5 + 0.5) * h;
        const inBounds = px >= 36 && px <= w - 36 && py >= 74 && py <= h - 140;
        if (!inBounds) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        visiblePins.push({ el, x: px, y: py });
      }

      // Lightweight 2-pass vertical separation so adjacent pins (e.g. BB vs Crank, Cassette vs Rear Brake) never collide
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < visiblePins.length; i++) {
          for (let j = i + 1; j < visiblePins.length; j++) {
            const a = visiblePins[i];
            const b = visiblePins[j];
            const dx = Math.abs(a.x - b.x);
            const dy = b.y - a.y;
            if (dx < 82 && Math.abs(dy) < 26) {
              const push = (26 - Math.abs(dy)) * 0.55;
              if (dy >= 0) {
                a.y -= push;
                b.y += push;
              } else {
                a.y += push;
                b.y -= push;
              }
            }
          }
        }
      }

      for (const pin of visiblePins) {
        const clampedY = Math.max(74, Math.min(h - 140, pin.y));
        pin.el.style.transform = `translate3d(${pin.x.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        pin.el.style.opacity = '1';
        pin.el.style.pointerEvents = 'auto';
      }
    }

    function updateSceneState(dt: number): boolean {
      const {
        explodeAmount: targetExplode,
        activeSystem: sys,
        selectedPartId: selId,
        highlightedPartIds: hiIds,
        showLeaderLines: showLines,
        xrayMode: isXray,
        isSpinning: spinning,
        quizState: quiz,
      } = stateRef.current;

      const dampLambda = isSoftwareGl ? 18 : 9;
      let stillAnimating = false;

      // Live drivetrain & wheelset rotation test mode
      if (spinning) {
        const prevPawl = Math.floor(spinPhase / 0.55);
        spinPhase += isSoftwareGl ? 0.24 : dt * 2.4;
        const nextPawl = Math.floor(spinPhase / 0.55);
        if (nextPawl !== prevPawl) {
          stateRef.current.onFreehubTick?.();
        }
        bike.setSpinPhase(spinPhase);
        stillAnimating = true;
      }

      // Lift entire bike smoothly like a workshop repair stand when exploding so lower parts never clip the floor
      const targetLiftY = targetExplode * 0.36;
      if (Math.abs(bike.root.position.y - targetLiftY) > 0.0005) {
        if (isSoftwareGl) {
          bike.root.position.y = targetLiftY;
        } else {
          bike.root.position.y = THREE.MathUtils.damp(
            bike.root.position.y,
            targetLiftY,
            dampLambda,
            dt
          );
          if (Math.abs(bike.root.position.y - targetLiftY) > 0.001) {
            stillAnimating = true;
          } else {
            bike.root.position.y = targetLiftY;
          }
        }
      }

      const hasHighlightSet = hiIds.length > 0;
      const hiSet = hasHighlightSet ? new Set(hiIds) : null;
      let frameShouldDim = false;

      // Update each part's exploded offset + visual emphasis/dimming
      for (const handle of bike.parts.values()) {
        const partSys = PART_SYSTEM_MAP.get(handle.id);
        const inSystem = sys === 'all' || partSys === sys;
        const isSelected = selId === handle.id;
        const isStepFocused = hiSet ? hiSet.has(handle.id) : false;
        const isQuizReveal = quiz.active && quiz.revealTargetId === handle.id;
        const isQuizFeedback = quiz.active && quiz.feedbackPartId === handle.id;

        const [tx, ty, tz] = computeExplodeOffset(
          [handle.explodeVector.x, handle.explodeVector.y, handle.explodeVector.z],
          targetExplode,
          isSelected || isStepFocused
        );
        _targetVec.set(tx, ty, tz);

        const prevDist = handle.group.position.distanceToSquared(_targetVec);
        if (prevDist > 0.00001) {
          if (isSoftwareGl) {
            handle.group.position.copy(_targetVec);
          } else {
            handle.group.position.x = THREE.MathUtils.damp(handle.group.position.x, tx, dampLambda, dt);
            handle.group.position.y = THREE.MathUtils.damp(handle.group.position.y, ty, dampLambda, dt);
            handle.group.position.z = THREE.MathUtils.damp(handle.group.position.z, tz, dampLambda, dt);
            if (handle.group.position.distanceToSquared(_targetVec) > 0.00002) {
              stillAnimating = true;
            } else {
              handle.group.position.copy(_targetVec);
            }
          }
        }

        const shouldDim =
          !quiz.active &&
          ((sys !== 'all' && !inSystem && !isSelected) ||
            (hasHighlightSet && !isStepFocused && !isSelected));

        if (handle.id === 'frame') {
          frameShouldDim = shouldDim;
        }

        const targetOpacity = shouldDim ? 0.16 : 1.0;

        for (let i = 0; i < handle.materials.length; i++) {
          const mat = handle.materials[i];
          const isDecalMat = mat.alphaTest > 0;
          if (isDecalMat) {
            // Preserve PNG decal alpha blending; only scale opacity
            mat.transparent = true;
            mat.depthWrite = false;
            mat.opacity = targetOpacity;
          } else {
            const needsTransparent = targetOpacity < 0.99;
            if (mat.transparent !== needsTransparent) {
              mat.transparent = needsTransparent;
              mat.depthWrite = !needsTransparent;
              mat.needsUpdate = true;
            }
            mat.opacity = targetOpacity;
          }

          if (isQuizFeedback && quiz.feedbackCorrect === false) {
            mat.emissive.copy(_emissiveWrong);
            mat.emissiveIntensity = 0.45;
          } else if (isQuizReveal || (isQuizFeedback && quiz.feedbackCorrect === true)) {
            mat.emissive.copy(_emissiveSelect);
            mat.emissiveIntensity = 0.5;
          } else if (isSelected) {
            mat.emissive.copy(_emissiveSelect);
            mat.emissiveIntensity = 0.34;
          } else if (isStepFocused) {
            mat.emissive.copy(_emissiveSelect);
            mat.emissiveIntensity = 0.22;
          } else {
            mat.emissive.copy(_emissiveNone);
            mat.emissiveIntensity = 0;
          }
        }
      }

      // Apply X-Ray Frame Cutaway after material loop when frame is not already dimmed
      if (isXray && !frameShouldDim) {
        bike.setXRayFrame(true);
      }

      // Fade ground contact shadows softly when bike lifts into exploded workshop stand state
      shadowMat.opacity = Math.max(0.08, 0.52 * (1 - targetExplode * 0.78));

      // Update technical exploded leader lines
      bike.updateLeaderLines(showLines && targetExplode > 0.06);

      // Smoothly damp camera toward preset/part focus goal
      if (hasCameraGoal) {
        if (isSoftwareGl) {
          camera.position.copy(_camGoalPos);
          controls.target.copy(_camGoalTarget);
          hasCameraGoal = false;
        } else {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _camGoalPos.x, 7.5, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _camGoalPos.y, 7.5, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _camGoalPos.z, 7.5, dt);
          controls.target.x = THREE.MathUtils.damp(controls.target.x, _camGoalTarget.x, 7.5, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _camGoalTarget.y, 7.5, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _camGoalTarget.z, 7.5, dt);
          if (
            camera.position.distanceToSquared(_camGoalPos) < 0.0004 &&
            controls.target.distanceToSquared(_camGoalTarget) < 0.0004
          ) {
            camera.position.copy(_camGoalPos);
            controls.target.copy(_camGoalTarget);
            hasCameraGoal = false;
          } else {
            stillAnimating = true;
          }
        }
      }

      return stillAnimating;
    }

    function requestRender() {
      if (disposed) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (disposed) return;
        renderDirty = false;

        // Apply any deferred resize right before rendering so canvas never flashes blank
        if (pendingResize) {
          const { w, h } = pendingResize;
          pendingResize = null;
          const nowPortrait = h > w;
          camera.fov = nowPortrait ? 42 : 36;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h, false);
          if (nowPortrait !== lastAspectPortrait) {
            lastAspectPortrait = nowPortrait;
            computeFramedPose(
              lastFocusUsed,
              w,
              h,
              stateRef.current.explodeAmount,
              camera.position,
              controls.target
            );
          }
        }

        const now = performance.now();
        const dt = Math.min((now - lastTime) / 1000, 0.08);
        lastTime = now;

        const keepGoing = updateSceneState(dt);
        controls.update();
        camera.updateMatrixWorld();
        renderer.render(scene, camera);
        updateProjectedLabels();

        const done = () => {
          renderBusy = false;
          if (!disposed && (renderDirty || keepGoing)) {
            requestRender();
          }
        };

        if (isSoftwareGl) {
          afterDraw(done);
        } else {
          done();
        }
      });
    }

    requestRenderRef.current = requestRender;

    // Tap / Click Raycasting (distinguishes tap vs touch drag)
    const raycaster = new THREE.Raycaster();
    let downX = 0;
    let downY = 0;
    let pointerActive = false;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      downX = e.clientX;
      downY = e.clientY;
      pointerActive = true;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerActive) return;
      pointerActive = false;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 10) return;

      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(bike.raycastTargets, false);
      if (hits.length > 0) {
        const hitPart = hits[0].object.userData.partId as PartId | undefined;
        if (hitPart) {
          stateRef.current.onSelectPart(hitPart);
        }
      } else if (!stateRef.current.quizState.active) {
        stateRef.current.onSelectPart(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    // WebGL Context Loss Recovery
    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const onContextRestored = () => {
      setWebglError(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    // Deferred Responsive ResizeObserver (never clears canvas outside render pass)
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(Math.floor(entry.contentRect.width), 200);
        const h = Math.max(Math.floor(entry.contentRect.height), 200);
        pendingResize = { w, h };
        requestRender();
      }
    });
    resizeObserver.observe(container);

    // Initial render
    requestRender();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', onControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      bike.dispose();
      textures.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      shadowGeo.dispose();
      shadowMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      requestRenderRef.current = null;
      setCameraGoalRef.current = null;
      applyColorwayRef.current = null;
    };
  }, []);

  if (webglError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#EAECEF] px-6 text-center">
        <p className="font-display text-lg font-semibold text-slate-900">
          3D 渲染暂不可用
        </p>
        <p className="mt-2 max-w-sm text-sm text-slate-600">
          当前设备浏览器未开启 WebGL，您仍可通过下方部件目录与保养指南查看美利达大九80完整拆洗图解与扭矩参数。
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div
        ref={mountRef}
        data-testid="bike-3d-canvas"
        data-selected-part={selectedPartId ?? ''}
        data-explode-pct={Math.round(explodeAmount * 100)}
        data-system={activeSystem}
        data-colorway={colorwayId}
        data-xray={xrayMode ? '1' : '0'}
        data-spinning={isSpinning ? '1' : '0'}
        aria-label="美利达大九80 3D交互模型视口，单指拖动旋转，双指缩放，点击任意部件查看拆洗分解"
        className="h-full w-full cursor-grab active:cursor-grabbing select-none"
      />

      {/* Projected 3D Anatomy Callout Labels Overlay (Zero per-frame React state) */}
      {showPartLabels && !quizState.active && (
        <div
          data-testid="bike-3d-labels"
          className="pointer-events-none absolute inset-0 overflow-hidden z-10"
        >
          {BIG_NINE_80_PARTS.map((part) => {
            const isSel = selectedPartId === part.id;
            return (
              <button
                key={part.id}
                ref={(el) => {
                  labelElsRef.current[part.id] = el;
                }}
                type="button"
                onClick={() => onSelectPart(part.id)}
                style={{ opacity: 0, position: 'absolute', top: 0, left: 0 }}
                className={`rounded-xl px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isSel
                    ? 'border border-blue-700 bg-blue-600 text-white shadow-sm'
                    : 'glass-card text-slate-800 hover:bg-white hover:text-blue-700'
                }`}
              >
                {SHORT_PART_LABELS[part.id]}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
