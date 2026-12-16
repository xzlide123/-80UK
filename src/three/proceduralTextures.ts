import * as THREE from 'three';

export type FrameColorwayId = 'metallic_blue' | 'merida_green' | 'matt_silver' | 'dark_red';

export interface FrameColorwayConfig {
  id: FrameColorwayId;
  label: string;
  swatchHex: string;
  baseHex: string;
  midHex: string;
  darkHex: string;
  accentHex: string;
  decalTintHex: string;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
}

export const FRAME_COLORWAYS: FrameColorwayConfig[] = [
  {
    id: 'metallic_blue',
    label: '金属蓝',
    swatchHex: '#0F62C5',
    baseHex: '#0B53B0',
    midHex: '#1572D1',
    darkHex: '#073A82',
    accentHex: '#FFFFFF',
    decalTintHex: '#FFFFFF',
    roughness: 0.21,
    metalness: 0.68,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
  },
  {
    id: 'merida_green',
    label: '美利达绿',
    swatchHex: '#1F513F',
    baseHex: '#184234',
    midHex: '#245B47',
    darkHex: '#102B22',
    accentHex: '#10B981',
    decalTintHex: '#F0FDF4',
    roughness: 0.30,
    metalness: 0.48,
    clearcoat: 0.88,
    clearcoatRoughness: 0.12,
  },
  {
    id: 'matt_silver',
    label: '哑光深银',
    swatchHex: '#64748B',
    baseHex: '#4E5D73',
    midHex: '#64748B',
    darkHex: '#334155',
    accentHex: '#0F172A',
    decalTintHex: '#0F172A',
    roughness: 0.48,
    metalness: 0.62,
    clearcoat: 0.28,
    clearcoatRoughness: 0.38,
  },
  {
    id: 'dark_red',
    label: '暗红黑',
    swatchHex: '#881920',
    baseHex: '#6A141A',
    midHex: '#8E1D26',
    darkHex: '#3F0A0E',
    accentHex: '#F8FAFC',
    decalTintHex: '#F8FAFC',
    roughness: 0.26,
    metalness: 0.55,
    clearcoat: 0.92,
    clearcoatRoughness: 0.10,
  },
];

export interface ProceduralTextureSet {
  downTubeDecalMap: THREE.CanvasTexture;
  topTubeStripeMap: THREE.CanvasTexture;
  seatpostDecalMap: THREE.CanvasTexture;
  forkRockShoxMap: THREE.CanvasTexture;
  crankDeoreMap: THREE.CanvasTexture;
  tireSidewallDecalMap: THREE.CanvasTexture;
  paintFlakeBump: THREE.CanvasTexture;
  metalBrushBump: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  floorGridMap: THREE.CanvasTexture;
  dispose: () => void;
}

const DECAL_ASSET_PATHS = {
  downTube: '/assets/aistudio/decal_merida_downtube_dd3a8b06.png',
  topTube: '/assets/aistudio/decal_toptube_stripe_35fc9b6e.png',
  seatpost: '/assets/aistudio/decal_merida_seatpost_483c1fc2.png',
  fork: '/assets/aistudio/decal_rockshox_fork_7c5e4972.png',
  crank: '/assets/aistudio/decal_deore_crank_f3d9d39e.png',
  tire: '/assets/aistudio/decal_tire_sidewall_9d2acca8.png',
} as const;

function createDecalTextureWithFallback(
  width: number,
  height: number,
  maxAnisotropy: number,
  assetUrl: string,
  drawFallback: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  onLoaded?: () => void
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  drawFallback(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;

  if (typeof Image !== 'undefined') {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      tex.needsUpdate = true;
      onLoaded?.();
    };
    img.src = assetUrl;
  }

  return tex;
}

export function createProceduralTextures(
  maxAnisotropy: number,
  onTextureLoaded?: () => void
): ProceduralTextureSet {
  // 1. Italic White "MERIDA" Down Tube Decal
  const downTubeDecalMap = createDecalTextureWithFallback(
    1024,
    256,
    maxAnisotropy,
    DECAL_ASSET_PATHS.downTube,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w * 0.5, h * 0.52);
      ctx.transform(1, 0, -0.22, 1, 0, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 132px "Outfit", sans-serif';
      ctx.fillText('MERIDA', 0, 0);
      ctx.restore();
    },
    onTextureLoaded
  );

  // 2. Top Tube Glossy White Tapered Accent Stripe
  const topTubeStripeMap = createDecalTextureWithFallback(
    1024,
    256,
    maxAnisotropy,
    DECAL_ASSET_PATHS.topTube,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(w * 0.02, h * 0.28);
      ctx.lineTo(w * 0.96, h * 0.44);
      ctx.lineTo(w * 0.96, h * 0.56);
      ctx.lineTo(w * 0.02, h * 0.72);
      ctx.closePath();
      ctx.fill();
    },
    onTextureLoaded
  );

  // 3. Seatpost Vertical White "MERIDA" + Triangle Decal
  const seatpostDecalMap = createDecalTextureWithFallback(
    256,
    1024,
    maxAnisotropy,
    DECAL_ASSET_PATHS.seatpost,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w * 0.5, h * 0.52);
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '700 48px "Outfit", sans-serif';
      ctx.fillText('MERIDA', -60, 0);
      ctx.restore();
      // Merida triangle badge
      ctx.strokeStyle = '#F8FAFC';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h * 0.72);
      ctx.lineTo(w * 0.34, h * 0.80);
      ctx.lineTo(w * 0.66, h * 0.80);
      ctx.closePath();
      ctx.stroke();
    },
    onTextureLoaded
  );

  // 4. RockShox Fork Lower Stealth Gray Vertical Decal
  const forkRockShoxMap = createDecalTextureWithFallback(
    256,
    1024,
    maxAnisotropy,
    DECAL_ASSET_PATHS.fork,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#6B7280';
      ctx.fillRect(w * 0.22, h * 0.1, w * 0.04, h * 0.8);
      ctx.save();
      ctx.translate(w * 0.56, h * 0.5);
      ctx.rotate(Math.PI / 2);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 88px "Outfit", sans-serif';
      ctx.fillText('ROCKSHOX', 0, 0);
      ctx.restore();
    },
    onTextureLoaded
  );

  // 5. Shimano Deore Crank Arm Italic Light-Gray Decal
  const crankDeoreMap = createDecalTextureWithFallback(
    512,
    256,
    maxAnisotropy,
    DECAL_ASSET_PATHS.crank,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w * 0.5, h * 0.52);
      ctx.transform(1, 0, -0.22, 1, 0, 0);
      ctx.fillStyle = '#CBD5E1';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '800 92px "Outfit", sans-serif';
      ctx.fillText('DEORE', 0, 0);
      ctx.restore();
    },
    onTextureLoaded
  );

  // 6. Tire Sidewall Hollow Outlined "MERIDA" Polar Decal
  const tireSidewallDecalMap = createDecalTextureWithFallback(
    1024,
    1024,
    maxAnisotropy,
    DECAL_ASSET_PATHS.tire,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 3;
      for (const ang of [0, Math.PI]) {
        ctx.save();
        ctx.translate(w * 0.5, h * 0.5);
        ctx.rotate(ang);
        ctx.translate(w * 0.45, 0);
        ctx.rotate(Math.PI / 2);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '700 34px "Outfit", sans-serif';
        ctx.strokeText('M E R I D A', 0, 0);
        ctx.restore();
      }
    },
    onTextureLoaded
  );

  // 7. Microscopic Metallic Aluminum Paint Flake Bump Map
  const flakeCanvas = document.createElement('canvas');
  flakeCanvas.width = 256;
  flakeCanvas.height = 256;
  const fCtx = flakeCanvas.getContext('2d')!;
  fCtx.fillStyle = '#808080';
  fCtx.fillRect(0, 0, 256, 256);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i++) {
    const x = Math.floor(rand() * 256);
    const y = Math.floor(rand() * 256);
    const v = 96 + Math.floor(rand() * 64);
    fCtx.fillStyle = `rgb(${v},${v},${v})`;
    fCtx.fillRect(x, y, 2, 2);
  }
  const paintFlakeBump = new THREE.CanvasTexture(flakeCanvas);
  paintFlakeBump.wrapS = THREE.RepeatWrapping;
  paintFlakeBump.wrapT = THREE.RepeatWrapping;
  paintFlakeBump.repeat.set(8, 8);
  paintFlakeBump.anisotropy = maxAnisotropy;

  // 8. Brushed Metal Micro-Relief Bump Map
  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = 256;
  metalCanvas.height = 256;
  const mCtx = metalCanvas.getContext('2d')!;
  mCtx.fillStyle = '#808080';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = 114 + Math.floor(Math.sin(y * 1.9) * 16 + ((y * 29) % 22));
    mCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    mCtx.fillRect(0, y, 256, 1.5);
  }
  const metalBrushBump = new THREE.CanvasTexture(metalCanvas);
  metalBrushBump.wrapS = THREE.RepeatWrapping;
  metalBrushBump.wrapT = THREE.RepeatWrapping;
  metalBrushBump.repeat.set(4, 4);
  metalBrushBump.anisotropy = maxAnisotropy;

  // 9. Soft Radial Contact Shadow Disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d')!;
  const sGrad = sCtx.createRadialGradient(128, 128, 14, 128, 128, 122);
  sGrad.addColorStop(0, 'rgba(15, 23, 42, 0.56)');
  sGrad.addColorStop(0.45, 'rgba(15, 23, 42, 0.22)');
  sGrad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 256, 256);
  const contactShadowMap = new THREE.CanvasTexture(shadowCanvas);

  // 10. Clean Technical Workshop Studio Floor Grid
  const gridCanvas = document.createElement('canvas');
  gridCanvas.width = 512;
  gridCanvas.height = 512;
  const gCtx = gridCanvas.getContext('2d')!;
  gCtx.fillStyle = '#E8EBEF';
  gCtx.fillRect(0, 0, 512, 512);
  gCtx.strokeStyle = 'rgba(15, 23, 42, 0.042)';
  gCtx.lineWidth = 1;
  for (let i = 0; i <= 512; i += 64) {
    gCtx.beginPath();
    gCtx.moveTo(i, 0);
    gCtx.lineTo(i, 512);
    gCtx.stroke();
    gCtx.beginPath();
    gCtx.moveTo(0, i);
    gCtx.lineTo(512, i);
    gCtx.stroke();
  }
  gCtx.strokeStyle = 'rgba(15, 23, 42, 0.085)';
  gCtx.lineWidth = 2;
  gCtx.strokeRect(0, 0, 512, 512);

  const floorGridMap = new THREE.CanvasTexture(gridCanvas);
  floorGridMap.colorSpace = THREE.SRGBColorSpace;
  floorGridMap.wrapS = THREE.RepeatWrapping;
  floorGridMap.wrapT = THREE.RepeatWrapping;
  floorGridMap.repeat.set(18, 18);
  floorGridMap.anisotropy = maxAnisotropy;

  return {
    downTubeDecalMap,
    topTubeStripeMap,
    seatpostDecalMap,
    forkRockShoxMap,
    crankDeoreMap,
    tireSidewallDecalMap,
    paintFlakeBump,
    metalBrushBump,
    contactShadowMap,
    floorGridMap,
    dispose: () => {
      downTubeDecalMap.dispose();
      topTubeStripeMap.dispose();
      seatpostDecalMap.dispose();
      forkRockShoxMap.dispose();
      crankDeoreMap.dispose();
      tireSidewallDecalMap.dispose();
      paintFlakeBump.dispose();
      metalBrushBump.dispose();
      contactShadowMap.dispose();
      floorGridMap.dispose();
    },
  };
}
