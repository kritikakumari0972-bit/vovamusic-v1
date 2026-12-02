import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type CompanionAction =
  | 'idle'
  | 'fly'
  | 'walk'
  | 'sit'
  | 'laugh'
  | 'dance'
  | 'headbang'
  | 'moonwalk'
  | 'dramatic'
  | 'sleep'
  | 'backflip';

export type CompanionFeeling =
  | 'romantic'
  | 'blush'
  | 'laughing'
  | 'vibing'
  | 'hyped'
  | 'dreamy'
  | 'smug'
  | 'chaotic'
  | 'dramatic';

export interface CompanionSceneState {
  action: CompanionAction;
  feeling: CompanionFeeling;
  isPlaying: boolean;
  expressionEmoji: string;
}

interface Floating3DEmoji {
  sprite: THREE.Sprite;
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
}

const _vec3 = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : (gl as WebGLRenderingContext).RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function drawStarCatchlight(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string
) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : r * 0.34;
    const ang = (i * Math.PI) / 4;
    const px = x + Math.cos(ang) * rad;
    const py = y + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawAnimeFaceCanvas(
  ctx: CanvasRenderingContext2D,
  feeling: CompanionFeeling,
  action: CompanionAction,
  blinking: boolean
) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Porcelain warm-pearl anime skin gradient
  const skinGrad = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.06, w * 0.5, h * 0.5, w * 0.56);
  skinGrad.addColorStop(0, '#fff0e8');
  skinGrad.addColorStop(0.65, '#ffe0d2');
  skinGrad.addColorStop(1, '#f4c0ac');
  ctx.fillStyle = skinGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft lavender ambient cheek contour & rosy blush glow
  const blushAlpha =
    feeling === 'blush' || feeling === 'romantic' || feeling === 'laughing' ? 0.62 : 0.32;
  for (const cx of [w * 0.33, w * 0.67]) {
    const blush = ctx.createRadialGradient(cx, h * 0.585, 2, cx, h * 0.585, w * 0.095);
    blush.addColorStop(0, `rgba(255, 95, 148, ${blushAlpha})`);
    blush.addColorStop(0.6, `rgba(244, 114, 182, ${blushAlpha * 0.4})`);
    blush.addColorStop(1, 'rgba(255, 95, 148, 0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(cx, h * 0.585, w * 0.095, 0, Math.PI * 2);
    ctx.fill();

    // Cute anime blush hatch marks + shimmer highlight dot
    if (feeling === 'blush' || feeling === 'romantic') {
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.55)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(cx + k * 11 - 4, h * 0.598);
        ctx.lineTo(cx + k * 11 + 4, h * 0.566);
        ctx.stroke();
      }
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.arc(cx + 8, h * 0.57, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }

  const leftX = w * 0.378;
  const rightX = w * 0.622;
  const eyeY = h * 0.475;

  const drawHappyArcEye = (ex: number) => {
    ctx.strokeStyle = '#261040';
    ctx.lineWidth = 9.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ex, eyeY + 10, 28, Math.PI * 1.14, Math.PI * 1.86);
    ctx.stroke();

    // Delicate pink accent under-lash
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.7)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 14, 24, Math.PI * 1.24, Math.PI * 1.76);
    ctx.stroke();
  };

  const drawClosedEye = (ex: number) => {
    ctx.strokeStyle = '#261040';
    ctx.lineWidth = 8.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ex, eyeY - 3, 25, Math.PI * 0.14, Math.PI * 0.86);
    ctx.stroke();
  };

  const drawWinkEye = (ex: number) => {
    ctx.strokeStyle = '#261040';
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - 22, eyeY - 7);
    ctx.quadraticCurveTo(ex + 6, eyeY + 2, ex - 20, eyeY + 12);
    ctx.stroke();
  };

  const drawCosmicAnimeEye = (ex: number, dir: -1 | 1, mode: 'normal' | 'heart' | 'star') => {
    // Soft upper eyelid shadow
    ctx.fillStyle = 'rgba(139, 92, 246, 0.16)';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY - 4, 29, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp sclera
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY + 1, 26, 30, 0, 0, Math.PI * 2);
    ctx.fill();

    // Multi-layered cosmic iris gradient
    const irisGrad = ctx.createLinearGradient(ex, eyeY - 26, ex, eyeY + 26);
    if (feeling === 'hyped') {
      irisGrad.addColorStop(0, '#1e1b4b');
      irisGrad.addColorStop(0.45, '#0ea5e9');
      irisGrad.addColorStop(0.82, '#67e8f9');
      irisGrad.addColorStop(1, '#e879f9');
    } else if (feeling === 'blush' || feeling === 'romantic') {
      irisGrad.addColorStop(0, '#3b0764');
      irisGrad.addColorStop(0.42, '#db2777');
      irisGrad.addColorStop(0.8, '#f472b6');
      irisGrad.addColorStop(1, '#fbcfe8');
    } else {
      irisGrad.addColorStop(0, '#2e1065');
      irisGrad.addColorStop(0.45, '#7e22ce');
      irisGrad.addColorStop(0.8, '#c084fc');
      irisGrad.addColorStop(1, '#67e8f9');
    }
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.ellipse(ex, eyeY + 2, 20.5, 25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Inner glowing crescent ring inside iris
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 5, 13.5, 0.25, Math.PI - 0.25);
    ctx.stroke();

    // Pupil or stylized emblem
    if (mode === 'heart') {
      ctx.fillStyle = '#fdf2f8';
      ctx.beginPath();
      ctx.moveTo(ex, eyeY + 13);
      ctx.bezierCurveTo(ex - 14, eyeY + 3, ex - 12, eyeY - 10, ex, eyeY - 3);
      ctx.bezierCurveTo(ex + 12, eyeY - 10, ex + 14, eyeY + 3, ex, eyeY + 13);
      ctx.fill();
    } else if (mode === 'star') {
      drawStarCatchlight(ctx, ex, eyeY + 2, 12, '#fef08a');
    } else {
      ctx.fillStyle = '#140626';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY + 2, 9.5, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Specular starlight reflections
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 8, eyeY - 9, 8.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + 8, eyeY + 9, 4.2, 0, Math.PI * 2);
    ctx.fill();
    drawStarCatchlight(ctx, ex + 8 * dir, eyeY - 10, 5.5, '#ffffff');

    // Bold idol upper eyelash + wing flick
    ctx.strokeStyle = '#1e0a34';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(ex, eyeY + 5, 28.5, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();

    // Outer winged lash tip
    ctx.lineWidth = 5.5;
    ctx.beginPath();
    ctx.moveTo(ex + 25 * dir, eyeY - 5);
    ctx.lineTo(ex + 33 * dir, eyeY - 12);
    ctx.stroke();

    // Subtle bottom lash
    ctx.strokeStyle = 'rgba(45, 22, 70, 0.5)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(ex, eyeY + 2, 27, Math.PI * 0.28, Math.PI * 0.72);
    ctx.stroke();
  };

  const drawSquintXD = (ex: number, dir: -1 | 1) => {
    ctx.strokeStyle = '#261040';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - 20 * dir, eyeY - 14);
    ctx.lineTo(ex + 16 * dir, eyeY);
    ctx.lineTo(ex - 20 * dir, eyeY + 14);
    ctx.stroke();
  };

  const drawDizzySpiralEye = (ex: number) => {
    ctx.strokeStyle = '#581c87';
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 4.4; a += 0.25) {
      const r = a * 2.1;
      const px = ex + Math.cos(a) * r;
      const py = eyeY + Math.sin(a) * r;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  };

  const drawDramaticCryEye = (ex: number, dir: -1 | 1) => {
    // Waterfall anime tears
    const tearGrad = ctx.createLinearGradient(ex, eyeY + 8, ex, eyeY + 72);
    tearGrad.addColorStop(0, 'rgba(103, 232, 249, 0.85)');
    tearGrad.addColorStop(1, 'rgba(103, 232, 249, 0.1)');
    ctx.fillStyle = tearGrad;
    ctx.fillRect(ex - 16, eyeY + 10, 32, 60);

    drawCosmicAnimeEye(ex, dir, 'star');
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(ex - 12 * dir, eyeY + 20, 7, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawSmugEye = (ex: number, dir: -1 | 1) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY + 4, 24, 15, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7e22ce';
    ctx.beginPath();
    ctx.arc(ex + 5 * dir, eyeY + 5, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex + 2 * dir, eyeY + 1, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Flat smug half-lid lash
    ctx.strokeStyle = '#1e0a34';
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ex - 26, eyeY - 6);
    ctx.lineTo(ex + 26, eyeY - 4);
    ctx.stroke();
  };

  if (blinking || action === 'sleep') {
    drawClosedEye(leftX);
    drawClosedEye(rightX);
    if (action === 'sleep') {
      // Cute anime translucent sleep bubble near cheek/nose
      ctx.fillStyle = 'rgba(186, 230, 253, 0.72)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(w * 0.54, h * 0.62, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(w * 0.53, h * 0.605, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (feeling === 'chaotic' || action === 'backflip') {
    drawDizzySpiralEye(leftX);
    drawDizzySpiralEye(rightX);
  } else if (feeling === 'dramatic' || action === 'dramatic') {
    drawDramaticCryEye(leftX, -1);
    drawDramaticCryEye(rightX, 1);
  } else if (feeling === 'smug' || action === 'moonwalk') {
    drawSmugEye(leftX, -1);
    drawSmugEye(rightX, 1);
  } else if (action === 'laugh' || feeling === 'laughing') {
    if (action === 'laugh') {
      drawSquintXD(leftX, 1);
      drawSquintXD(rightX, -1);
    } else {
      drawHappyArcEye(leftX);
      drawHappyArcEye(rightX);
    }
  } else if (action === 'sit' && feeling === 'dreamy') {
    drawClosedEye(leftX);
    drawClosedEye(rightX);
  } else if (action === 'dance') {
    drawCosmicAnimeEye(leftX, -1, 'star');
    drawWinkEye(rightX);
  } else {
    const mode = feeling === 'blush' ? 'heart' : feeling === 'hyped' || action === 'headbang' ? 'star' : 'normal';
    drawCosmicAnimeEye(leftX, -1, mode);
    drawCosmicAnimeEye(rightX, 1, mode);
  }

  // Expressive anime eyebrows
  ctx.strokeStyle = '#4c1d95';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  const browLift =
    action === 'laugh' || action === 'fly' || action === 'headbang'
      ? -10
      : feeling === 'dreamy' || action === 'sleep'
      ? 5
      : 0;
  for (const [bx, dir] of [
    [leftX, -1],
    [rightX, 1],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(bx - 18, eyeY - 40 + browLift);
    ctx.quadraticCurveTo(
      bx,
      eyeY - 48 + browLift,
      bx + 18 * dir,
      eyeY - 40 + browLift + (feeling === 'dreamy' || feeling === 'dramatic' ? -5 : 0)
    );
    ctx.stroke();
  }

  // Subtle sculpted anime nose dot + highlight
  ctx.fillStyle = '#e5927d';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.568, 3.6, 0, Math.PI * 2);
  ctx.fill();

  // Dynamic Idol Mouth
  const mouthY = h * 0.652;
  ctx.strokeStyle = '#881337';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  if (action === 'sleep') {
    ctx.fillStyle = '#fda4af';
    ctx.beginPath();
    ctx.arc(w * 0.5, mouthY + 3, 6.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (feeling === 'dramatic' || action === 'dramatic') {
    // Wobbly dramatic anime open cry mouth
    ctx.fillStyle = '#be123c';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, mouthY + 8, 16, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (feeling === 'chaotic' || action === 'backflip') {
    // Squiggly chaotic gremlin grin
    ctx.beginPath();
    ctx.moveTo(w * 0.43, mouthY + 2);
    ctx.bezierCurveTo(w * 0.46, mouthY - 10, w * 0.49, mouthY + 14, w * 0.52, mouthY - 6);
    ctx.bezierCurveTo(w * 0.54, mouthY + 12, w * 0.56, mouthY - 4, w * 0.57, mouthY + 2);
    ctx.stroke();
  } else if (action === 'laugh' || feeling === 'laughing') {
    ctx.fillStyle = '#be123c';
    ctx.beginPath();
    ctx.moveTo(w * 0.43, mouthY - 4);
    ctx.quadraticCurveTo(w * 0.5, mouthY + 28, w * 0.57, mouthY - 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fda4af';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, mouthY + 11, 10, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (feeling === 'hyped' || action === 'fly' || action === 'headbang') {
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.arc(w * 0.5, mouthY + 2, 12, 0, Math.PI);
    ctx.fill();
  } else if (feeling === 'smug' || action === 'moonwalk') {
    ctx.beginPath();
    ctx.moveTo(w * 0.45, mouthY + 3);
    ctx.quadraticCurveTo(w * 0.52, mouthY + 8, w * 0.56, mouthY - 5);
    ctx.stroke();
  } else if (feeling === 'dreamy' && action === 'sit') {
    ctx.beginPath();
    ctx.arc(w * 0.5, mouthY, 9, 0.2, Math.PI - 0.2);
    ctx.stroke();
  } else {
    // Cute idol `:3` cat-smile
    ctx.beginPath();
    ctx.moveTo(w * 0.445, mouthY - 1);
    ctx.quadraticCurveTo(w * 0.472, mouthY + 11, w * 0.5, mouthY + 1);
    ctx.quadraticCurveTo(w * 0.528, mouthY + 11, w * 0.555, mouthY - 1);
    ctx.stroke();
  }
}

function createEmojiSpriteTexture(emoji: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    ctx.font = '82px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 64, 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    grad.addColorStop(0, 'rgba(139, 92, 246, 0.62)');
    grad.addColorStop(0.55, 'rgba(236, 72, 153, 0.24)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class CompanionSceneController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private envRT: THREE.WebGLRenderTarget;
  private isSoftwareGl: boolean;
  private rafId = 0;
  private timerId = 0;
  private disposed = false;
  private clock = new THREE.Clock();

  // Articulated 3D Cyber-Idol Rig Hierarchy
  private rootGroup = new THREE.Group();
  private bodyPivot = new THREE.Group();
  private torsoMeshGroup = new THREE.Group();
  private headPivot = new THREE.Group();
  private haloGroup = new THREE.Group();
  private ahogePivot = new THREE.Group();
  private twinTailL = new THREE.Group();
  private twinTailR = new THREE.Group();
  private hairSideL = new THREE.Group();
  private hairSideR = new THREE.Group();
  private scarfRibbonL = new THREE.Group();
  private scarfRibbonR = new THREE.Group();

  // Two-joint Arms & Legs
  private leftShoulderPivot = new THREE.Group();
  private leftElbowPivot = new THREE.Group();
  private rightShoulderPivot = new THREE.Group();
  private rightElbowPivot = new THREE.Group();

  private leftHipPivot = new THREE.Group();
  private leftKneePivot = new THREE.Group();
  private rightHipPivot = new THREE.Group();
  private rightKneePivot = new THREE.Group();

  // Cyber Wings, Crescent Moon Perch, Orbiting Satellites & Headphone EQ Bars
  private wingLeftPivot = new THREE.Group();
  private wingRightPivot = new THREE.Group();
  private crescentPerch = new THREE.Group();
  private orbitRingGroup = new THREE.Group();
  private orbitCrystals: THREE.Mesh[] = [];
  private eqBars: THREE.Mesh[] = [];
  private floorShadow: THREE.Mesh;
  private floorHoloOuter: THREE.Mesh;
  private floorHoloInner: THREE.Mesh;

  // Materials & dynamic textures
  private faceCanvas: HTMLCanvasElement;
  private faceCtx: CanvasRenderingContext2D;
  private faceTexture: THREE.CanvasTexture;
  private earcupMat!: THREE.MeshStandardMaterial;
  private wingMat!: THREE.MeshPhysicalMaterial;
  private crystalMat!: THREE.MeshPhysicalMaterial;
  private perchMat!: THREE.MeshStandardMaterial;
  private ringMat!: THREE.MeshBasicMaterial;
  private emblemMat!: THREE.MeshStandardMaterial;
  private haloMat!: THREE.MeshStandardMaterial;

  // Floating 3D Emojis
  private emojiPool: Floating3DEmoji[] = [];
  private emojiTextures = new Map<string, THREE.CanvasTexture>();

  // State & interactive targets
  private state: CompanionSceneState = {
    action: 'sit',
    feeling: 'romantic',
    isPlaying: false,
    expressionEmoji: '🥰',
  };
  private pointerTarget = { x: 0, y: 0 };
  private travelTarget = { vx: 0, vy: 0 };
  private spinBoost = 0;
  private backflipBoost = 0;
  private lastBlinkCheck = 0;
  private isBlinking = false;
  private lastAmbientEmoji = 0;

  // Cleanup registries
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];

  constructor(container: HTMLElement) {
    this.container = container;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(120, container.clientWidth || 168);
    const height = Math.max(120, container.clientHeight || 168);

    this.renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(width, height);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    // Studio IBL environment for brushed chrome & iridescent crystal highlights
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = pmrem.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(33, width / height, 0.1, 30);
    this.camera.position.set(0, 1.24, 3.55);
    this.camera.lookAt(0, 0.96, 0);

    // Warm Key + Cool Hemisphere + Pink/Cyan Rim Light Rig
    const hemi = new THREE.HemisphereLight(0xd8b4fe, 0x2e1065, 1.0);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1f2, 1.9);
    keyLight.position.set(2.5, 4.0, 3.3);
    this.scene.add(keyLight);

    const rimPink = new THREE.PointLight(0xf472b6, 2.5, 9);
    rimPink.position.set(-2.1, 2.2, -1.6);
    this.scene.add(rimPink);

    const rimCyan = new THREE.PointLight(0x38bdf8, 2.0, 9);
    rimCyan.position.set(2.2, 1.6, -1.2);
    this.scene.add(rimCyan);

    // High-res 512x512 crisp anime face texture
    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = 512;
    this.faceCanvas.height = 512;
    const fCtx = this.faceCanvas.getContext('2d');
    if (!fCtx) throw new Error('2D context unavailable for 3D character face');
    this.faceCtx = fCtx;
    drawAnimeFaceCanvas(this.faceCtx, this.state.feeling, this.state.action, false);
    this.faceTexture = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTexture.colorSpace = THREE.SRGBColorSpace;
    this.faceTexture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    this.textures.push(this.faceTexture);

    // Ground Contact Shadow & Dual Spinning Holo-Stage Rings
    const shadowTex = createRadialShadowTexture();
    this.textures.push(shadowTex);
    const shadowGeo = this.trackGeo(new THREE.PlaneGeometry(1.9, 1.9));
    const shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      })
    );
    this.floorShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.floorShadow.rotation.x = -Math.PI / 2;
    this.floorShadow.position.y = 0.02;
    this.rootGroup.add(this.floorShadow);

    this.ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf472b6,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      })
    );
    this.floorHoloOuter = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.72, 0.77, 48, 1, 0, Math.PI * 1.45)),
      this.ringMat
    );
    this.floorHoloOuter.rotation.x = -Math.PI / 2;
    this.floorHoloOuter.position.y = 0.03;
    this.rootGroup.add(this.floorHoloOuter);

    this.floorHoloInner = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.56, 0.6, 36, 1, 0, Math.PI * 1.2)),
      this.ringMat
    );
    this.floorHoloInner.rotation.x = -Math.PI / 2;
    this.floorHoloInner.position.y = 0.04;
    this.rootGroup.add(this.floorHoloInner);

    this.buildCharacterRig();
    this.buildCrescentPerch();
    this.buildOrbitingSatellites();
    this.buildFloatingEmojiPool();

    this.scene.add(this.rootGroup);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.clock.start();
    this.tick();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private buildCharacterRig() {
    // Rich contrasting PBR material palette (>= 0.25 roughness contrast across adjacent parts)
    const skinMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffe0d2, roughness: 0.58, metalness: 0.02 })
    );
    const jacketMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x160e2e,
        roughness: 0.78,
        metalness: 0.12,
      })
    );
    const innerTopMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2e1758,
        roughness: 0.68,
        metalness: 0.06,
      })
    );
    const neonTrimMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf472b6,
        emissive: 0xec4899,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.45,
      })
    );
    const skirtMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b1569,
        roughness: 0.65,
        metalness: 0.1,
      })
    );
    const holoRibbonMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xc084fc,
        emissive: 0x9333ea,
        emissiveIntensity: 0.45,
        roughness: 0.15,
        metalness: 0.15,
        clearcoat: 1.0,
        iridescence: 0.85,
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
      })
    );
    const hairBaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x4c1d95,
        roughness: 0.42,
        metalness: 0.18,
      })
    );
    const hairOmbreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe879f9,
        emissive: 0xa21caf,
        emissiveIntensity: 0.35,
        roughness: 0.32,
        metalness: 0.22,
      })
    );
    const stockingMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x120a24,
        roughness: 0.72,
        metalness: 0.08,
      })
    );
    const bootMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0f0820,
        roughness: 0.24,
        metalness: 0.42,
      })
    );
    const chromeMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf1f5f9,
        roughness: 0.16,
        metalness: 0.94,
        anisotropy: 0.85,
        clearcoat: 0.8,
      })
    );
    this.earcupMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf472b6,
        emissive: 0xec4899,
        emissiveIntensity: 0.95,
        roughness: 0.18,
        metalness: 0.55,
      })
    );
    this.emblemMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf472b6,
        emissive: 0xf472b6,
        emissiveIntensity: 1.0,
        roughness: 0.2,
        metalness: 0.35,
      })
    );
    this.haloMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.65,
      })
    );
    this.crystalMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf9a8d4,
        emissive: 0xa855f7,
        emissiveIntensity: 0.55,
        roughness: 0.08,
        metalness: 0.1,
        clearcoat: 1.0,
        iridescence: 0.95,
        transparent: true,
        opacity: 0.88,
      })
    );

    // Body root
    this.bodyPivot.position.y = 0.72;
    this.rootGroup.add(this.bodyPivot);

    // 1. Sculpted Idol Torso + Cropped Cyber-Jacket + Raised Collar + Star-Heart Core
    const torsoProfile = [
      new THREE.Vector2(0.01, -0.02),
      new THREE.Vector2(0.175, 0.01),
      new THREE.Vector2(0.155, 0.15),
      new THREE.Vector2(0.195, 0.31),
      new THREE.Vector2(0.145, 0.43),
      new THREE.Vector2(0.01, 0.45),
    ];
    const innerTorso = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(torsoProfile, 26)),
      innerTopMat
    );
    this.torsoMeshGroup.add(innerTorso);

    // Cropped outer cyber-jacket bolero shell
    const jacketProfile = [
      new THREE.Vector2(0.19, 0.14),
      new THREE.Vector2(0.225, 0.22),
      new THREE.Vector2(0.215, 0.36),
      new THREE.Vector2(0.16, 0.43),
    ];
    const jacketMesh = new THREE.Mesh(
      this.trackGeo(new THREE.LatheGeometry(jacketProfile, 24, Math.PI * 0.2, Math.PI * 1.6)),
      jacketMat
    );
    // Open front gap faces +Z (rotate -PI*0.5? In LatheGeometry phi=0 is +X, +Z is PI*0.5 -> open front means omit around +Z)
    jacketMesh.rotation.y = Math.PI * 0.7;
    this.torsoMeshGroup.add(jacketMesh);

    // Raised Cyber-Collar arc
    const collar = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.165, 0.044, 14, 28, Math.PI * 1.45)),
      jacketMat
    );
    collar.rotation.x = Math.PI / 2 + 0.15;
    collar.rotation.z = -Math.PI * 0.225;
    collar.position.set(0, 0.425, -0.015);
    this.torsoMeshGroup.add(collar);

    // Glowing jacket piping collar rim
    const collarNeon = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.168, 0.012, 10, 28, Math.PI * 1.45)),
      neonTrimMat
    );
    collarNeon.rotation.copy(collar.rotation);
    collarNeon.position.set(0, 0.452, -0.015);
    this.torsoMeshGroup.add(collarNeon);

    // Dual-Tier Pleated Cyber Skirt + Iridescent Overskirt Hem + Star Belt
    const skirtInner = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.175, 0.32, 0.23, 24)),
      skirtMat
    );
    skirtInner.position.y = -0.055;
    this.torsoMeshGroup.add(skirtInner);

    const skirtHemRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.315, 0.015, 10, 32)),
      holoRibbonMat
    );
    skirtHemRing.rotation.x = Math.PI / 2;
    skirtHemRing.position.y = -0.16;
    this.torsoMeshGroup.add(skirtHemRing);

    const belt = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.185, 0.022, 10, 28)),
      chromeMat
    );
    belt.rotation.x = Math.PI / 2 + 0.08;
    belt.position.y = 0.045;
    this.torsoMeshGroup.add(belt);

    // Glowing 4-Point Star + Heart Core Emblem on Chest & Belt Buckle
    const heartShape = new THREE.Shape();
    heartShape.moveTo(0, 0.022);
    heartShape.bezierCurveTo(0, 0.055, -0.048, 0.06, -0.048, 0.022);
    heartShape.bezierCurveTo(-0.048, -0.01, 0, -0.038, 0, -0.055);
    heartShape.bezierCurveTo(0, -0.038, 0.048, -0.01, 0.048, 0.022);
    heartShape.bezierCurveTo(0.048, 0.06, 0, 0.055, 0, 0.022);
    const chestHeart = new THREE.Mesh(
      this.trackGeo(
        new THREE.ExtrudeGeometry(heartShape, {
          depth: 0.018,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.006,
        })
      ),
      this.emblemMat
    );
    chestHeart.position.set(0, 0.26, 0.175);
    this.torsoMeshGroup.add(chestHeart);

    const starBuckle = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(0.038, 0)),
      this.haloMat
    );
    starBuckle.scale.set(1, 1.3, 0.5);
    starBuckle.position.set(0, 0.035, 0.195);
    this.torsoMeshGroup.add(starBuckle);

    // Flowing Holographic Back Scarf / Ribbon Tails
    const buildScarfRibbon = (pivot: THREE.Group, side: -1 | 1) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.1, -0.18, -0.1),
        new THREE.Vector3(side * 0.18, -0.4, -0.18),
        new THREE.Vector3(side * 0.24, -0.62, -0.14),
      ]);
      const geo = this.trackGeo(new THREE.TubeGeometry(curve, 18, 0.028, 8, false));
      const ribbon = new THREE.Mesh(geo, holoRibbonMat);
      ribbon.scale.set(1.5, 1, 0.35);
      pivot.add(ribbon);
      pivot.position.set(side * 0.11, 0.36, -0.14);
      this.torsoMeshGroup.add(pivot);
    };
    buildScarfRibbon(this.scarfRibbonL, -1);
    buildScarfRibbon(this.scarfRibbonR, 1);

    // 2. Dual-Layer Iridescent Cyber-Angel Wings (Primary + Secondary Feather Blades)
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.bezierCurveTo(0.24, 0.38, 0.64, 0.44, 0.72, 0.2);
    wingShape.bezierCurveTo(0.62, 0.04, 0.4, -0.05, 0.52, -0.22);
    wingShape.bezierCurveTo(0.34, -0.3, 0.14, -0.18, 0, -0.06);
    const wingGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(wingShape, {
        depth: 0.016,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 2,
      })
    );
    const subWingShape = new THREE.Shape();
    subWingShape.moveTo(0, -0.04);
    subWingShape.bezierCurveTo(0.18, -0.06, 0.42, -0.18, 0.44, -0.34);
    subWingShape.bezierCurveTo(0.28, -0.4, 0.12, -0.28, 0, -0.14);
    const subWingGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(subWingShape, {
        depth: 0.012,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.005,
      })
    );

    this.wingMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xf472b6,
        emissive: 0xa855f7,
        emissiveIntensity: 0.72,
        roughness: 0.1,
        metalness: 0.12,
        iridescence: 1.0,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      })
    );
    for (const [pivot, side] of [
      [this.wingRightPivot, 1],
      [this.wingLeftPivot, -1],
    ] as const) {
      const mainBlade = new THREE.Mesh(wingGeo, this.wingMat);
      const subBlade = new THREE.Mesh(subWingGeo, holoRibbonMat);
      mainBlade.scale.x = side;
      subBlade.scale.x = side;
      pivot.add(mainBlade, subBlade);
      pivot.position.set(side * 0.1, 0.3, -0.17);
      pivot.scale.setScalar(0.001);
      this.torsoMeshGroup.add(pivot);
    }

    this.bodyPivot.add(this.torsoMeshGroup);

    // 3. Sculpted Anime Head + 512px Face + Twin Cyber-Pigtails + Cat-Ear Headphones + Halo
    this.headPivot.position.set(0, 0.47, 0);
    this.torsoMeshGroup.add(this.headPivot);

    const neck = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.062, 0.078, 0.12, 16)),
      skinMat
    );
    neck.position.y = 0.02;
    this.headPivot.add(neck);

    // Sculpted anime skull + subtle chin taper
    const headBase = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.32, 32, 24)),
      skinMat
    );
    headBase.position.y = 0.32;
    headBase.scale.set(1.02, 0.99, 0.96);
    this.headPivot.add(headBase);

    // Cute side anime ears
    for (const side of [-1, 1] as const) {
      const ear = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.055, 12, 10)),
        skinMat
      );
      ear.scale.set(0.55, 1.1, 0.75);
      ear.position.set(side * 0.31, 0.3, 0.02);
      this.headPivot.add(ear);
    }

    // Curved front face patch centered around +Z (phi = PI * 0.5)
    const frontPatch = this.trackGeo(
      new THREE.SphereGeometry(0.323, 30, 24, Math.PI * 0.22, Math.PI * 0.56, Math.PI * 0.18, Math.PI * 0.66)
    );
    const faceMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: this.faceTexture,
        roughness: 0.52,
        metalness: 0.02,
      })
    );
    const faceMesh = new THREE.Mesh(frontPatch, faceMat);
    faceMesh.position.y = 0.32;
    faceMesh.scale.set(1.02, 0.99, 0.96);
    this.headPivot.add(faceMesh);

    // Layered Hair Cap + Swept Bangs + Playful Ahoge Strand
    const hairCap = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.344, 28, 22, 0, Math.PI * 2, 0, Math.PI * 0.65)),
      hairBaseMat
    );
    hairCap.position.set(0, 0.35, -0.025);
    hairCap.rotation.x = -0.22;
    this.headPivot.add(hairCap);

    for (let i = -2; i <= 2; i++) {
      const bang = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.062, 0.19, 12)),
        i % 2 === 0 ? hairBaseMat : hairOmbreMat
      );
      bang.position.set(i * 0.072, 0.495 - Math.abs(i) * 0.02, 0.29 - Math.abs(i) * 0.032);
      bang.rotation.x = Math.PI + 0.36;
      bang.rotation.z = -i * 0.19;
      this.headPivot.add(bang);
    }

    // Signature anime Ahoge cowlick curve on top
    const ahogeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-0.04, 0.11, 0.02),
      new THREE.Vector3(0.06, 0.18, 0.06),
      new THREE.Vector3(0.13, 0.14, 0.08),
    ]);
    const ahogeMesh = new THREE.Mesh(
      this.trackGeo(new THREE.TubeGeometry(ahogeCurve, 14, 0.018, 8, false)),
      hairOmbreMat
    );
    this.ahogePivot.add(ahogeMesh);
    this.ahogePivot.position.set(0, 0.66, 0.04);
    this.headPivot.add(this.ahogePivot);

    // Flowing Front Side Framing Locks
    const sideLockGeo = this.trackGeo(new THREE.CapsuleGeometry(0.048, 0.22, 8, 12));
    for (const [pivot, side] of [
      [this.hairSideL, -1],
      [this.hairSideR, 1],
    ] as const) {
      const upper = new THREE.Mesh(sideLockGeo, hairBaseMat);
      upper.position.y = -0.12;
      const tip = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.046, 0.14, 10)),
        hairOmbreMat
      );
      tip.position.y = -0.28;
      tip.rotation.x = Math.PI;
      pivot.add(upper, tip);
      pivot.position.set(side * 0.28, 0.31, 0.14);
      this.headPivot.add(pivot);
    }

    // Long Flowing Cosmic Twin-Tails (Sculpted S-Curves + Ombre Tips + Chrome Hair Rings)
    for (const [pivot, side] of [
      [this.twinTailL, -1],
      [this.twinTailR, 1],
    ] as const) {
      const cuff = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.072, 0.022, 10, 20)),
        this.haloMat
      );
      cuff.rotation.y = Math.PI / 2;
      pivot.add(cuff);

      const upperCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(side * 0.13, -0.18, -0.06),
        new THREE.Vector3(side * 0.19, -0.42, -0.12),
      ]);
      const upperTube = new THREE.Mesh(
        this.trackGeo(new THREE.TubeGeometry(upperCurve, 16, 0.068, 10, false)),
        hairBaseMat
      );

      const lowerCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.19, -0.41, -0.12),
        new THREE.Vector3(side * 0.22, -0.66, -0.08),
        new THREE.Vector3(side * 0.17, -0.86, 0.02),
      ]);
      const lowerTube = new THREE.Mesh(
        this.trackGeo(new THREE.TubeGeometry(lowerCurve, 16, 0.052, 10, false)),
        hairOmbreMat
      );

      const tipCone = new THREE.Mesh(
        this.trackGeo(new THREE.ConeGeometry(0.052, 0.16, 10)),
        hairOmbreMat
      );
      tipCone.position.set(side * 0.16, -0.92, 0.04);
      tipCone.rotation.x = Math.PI + 0.18;
      tipCone.rotation.z = side * 0.2;

      pivot.add(upperTube, lowerTube, tipCone);
      pivot.position.set(side * 0.31, 0.48, -0.1);
      this.headPivot.add(pivot);
    }

    // Cyber Cat-Ear Studio Headphones + Glowing Crystal Ears + Dynamic EQ Bars
    const bandCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.35, 0.34, 0.0),
      new THREE.Vector3(-0.29, 0.64, 0.0),
      new THREE.Vector3(0, 0.74, 0.0),
      new THREE.Vector3(0.29, 0.64, 0.0),
      new THREE.Vector3(0.35, 0.34, 0.0),
    ]);
    const bandMesh = new THREE.Mesh(
      this.trackGeo(new THREE.TubeGeometry(bandCurve, 28, 0.032, 12, false)),
      chromeMat
    );
    this.headPivot.add(bandMesh);

    // Bevelled Cyber-Cat Ears mounted on Headphone Band
    const catEarShape = new THREE.Shape();
    catEarShape.moveTo(-0.075, 0);
    catEarShape.lineTo(0, 0.17);
    catEarShape.lineTo(0.075, 0);
    catEarShape.closePath();
    const catEarOuterGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(catEarShape, {
        depth: 0.04,
        bevelEnabled: true,
        bevelThickness: 0.01,
        bevelSize: 0.01,
      })
    );
    catEarOuterGeo.center();

    const catInnerShape = new THREE.Shape();
    catInnerShape.moveTo(-0.04, 0);
    catInnerShape.lineTo(0, 0.105);
    catInnerShape.lineTo(0.04, 0);
    catInnerShape.closePath();
    const catEarInnerGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(catInnerShape, {
        depth: 0.048,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.004,
      })
    );
    catEarInnerGeo.center();

    for (const side of [-1, 1] as const) {
      const catGroup = new THREE.Group();
      const frame = new THREE.Mesh(catEarOuterGeo, chromeMat);
      const gem = new THREE.Mesh(catEarInnerGeo, this.crystalMat);
      catGroup.add(frame, gem);
      catGroup.position.set(side * 0.22, 0.73, 0.0);
      catGroup.rotation.z = -side * 0.26;
      this.headPivot.add(catGroup);

      // Chrome Earcup + Glowing LED Ring
      const cup = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.118, 0.118, 0.08, 24)),
        chromeMat
      );
      cup.rotation.z = Math.PI / 2;
      cup.position.set(side * 0.36, 0.33, 0);
      this.headPivot.add(cup);

      const ledRing = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.088, 0.018, 12, 24)),
        this.earcupMat
      );
      ledRing.rotation.y = Math.PI / 2;
      ledRing.position.set(side * 0.402, 0.33, 0);
      this.headPivot.add(ledRing);

      // 3 Animated Mini EQ Bars per Earcup
      for (let b = -1; b <= 1; b++) {
        const bar = new THREE.Mesh(
          this.trackGeo(new THREE.BoxGeometry(0.018, 0.06, 0.022)),
          this.haloMat
        );
        bar.position.set(side * 0.415, 0.33, b * 0.035);
        this.headPivot.add(bar);
        this.eqBars.push(bar);
      }
    }

    // Floating Celestial Halo Crown above Head
    const haloRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(0.28, 0.014, 12, 42)),
      this.haloMat
    );
    haloRing.rotation.x = Math.PI / 2;
    this.haloGroup.add(haloRing);

    const haloDiamond = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(0.045, 0)),
      this.crystalMat
    );
    haloDiamond.position.set(0, 0.02, 0.28);
    this.haloGroup.add(haloDiamond);
    this.haloGroup.position.set(0, 0.93, -0.05);
    this.haloGroup.rotation.x = -0.18;
    this.headPivot.add(this.haloGroup);

    // 4. Two-Joint Articulated Arms (Shoulder -> Upper Arm -> Elbow -> Forearm -> Glove)
    const buildArm = (shoulder: THREE.Group, elbow: THREE.Group, side: -1 | 1) => {
      shoulder.position.set(side * 0.215, 0.37, 0);
      const shoulderPad = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.062, 12, 10)),
        jacketMat
      );
      const upperArm = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.048, 0.14, 8, 12)),
        jacketMat
      );
      upperArm.position.y = -0.1;

      elbow.position.set(0, -0.19, 0);
      const forearm = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.043, 0.13, 8, 12)),
        skinMat
      );
      forearm.position.y = -0.085;
      const cuff = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.049, 0.013, 8, 16)),
        neonTrimMat
      );
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.15;
      const hand = new THREE.Mesh(
        this.trackGeo(new THREE.SphereGeometry(0.048, 14, 12)),
        bootMat
      );
      hand.position.y = -0.195;

      elbow.add(forearm, cuff, hand);
      shoulder.add(shoulderPad, upperArm, elbow);
      this.torsoMeshGroup.add(shoulder);
    };
    buildArm(this.leftShoulderPivot, this.leftElbowPivot, -1);
    buildArm(this.rightShoulderPivot, this.rightElbowPivot, 1);

    // 5. Two-Joint Articulated Legs (Hip -> Thigh -> Knee -> Shin/Stocking -> Cyber Platform Boot)
    const buildLeg = (hip: THREE.Group, knee: THREE.Group, side: -1 | 1) => {
      hip.position.set(side * 0.105, -0.08, 0);
      const thigh = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.062, 0.16, 8, 12)),
        skinMat
      );
      thigh.position.y = -0.1;

      knee.position.set(0, -0.21, 0);
      const stocking = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.054, 0.13, 8, 12)),
        stockingMat
      );
      stocking.position.y = -0.08;
      const sockBand = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.056, 0.011, 8, 16)),
        neonTrimMat
      );
      sockBand.rotation.x = Math.PI / 2;
      sockBand.position.y = -0.01;

      const bootShaft = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.068, 0.078, 0.18, 16)),
        bootMat
      );
      bootShaft.position.y = -0.2;
      const shoe = new THREE.Mesh(
        this.trackGeo(new THREE.CapsuleGeometry(0.072, 0.095, 8, 12)),
        bootMat
      );
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(0, -0.3, 0.045);
      const neonSole = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.145, 0.032, 0.23)),
        neonTrimMat
      );
      neonSole.position.set(0, -0.365, 0.042);

      knee.add(stocking, sockBand, bootShaft, shoe, neonSole);
      hip.add(thigh, knee);
      this.torsoMeshGroup.add(hip);
    };
    buildLeg(this.leftHipPivot, this.leftKneePivot, -1);
    buildLeg(this.rightHipPivot, this.rightKneePivot, 1);
  }

  private buildCrescentPerch() {
    const outerR = 0.66;
    const shape = new THREE.Shape();
    shape.absarc(0, 0, outerR, Math.PI * 1.04, Math.PI * 1.96, false);
    shape.bezierCurveTo(0.3, -0.29, -0.3, -0.29, -outerR * 0.98, -0.09);

    const perchGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(shape, {
        depth: 0.16,
        bevelEnabled: true,
        bevelThickness: 0.04,
        bevelSize: 0.04,
        bevelSegments: 3,
      })
    );
    perchGeo.center();

    this.perchMat = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x6366f1,
        emissive: 0x4f46e5,
        emissiveIntensity: 0.7,
        roughness: 0.2,
        metalness: 0.45,
        clearcoat: 0.85,
      })
    );
    const moonMesh = new THREE.Mesh(perchGeo, this.perchMat);
    moonMesh.position.set(0, 0.43, -0.02);

    // Floating star charm dangling below crescent tip
    const starCharm = new THREE.Mesh(
      this.trackGeo(new THREE.OctahedronGeometry(0.055, 0)),
      this.crystalMat
    );
    starCharm.position.set(0.58, 0.48, 0.02);
    this.crescentPerch.add(moonMesh, starCharm);

    this.rootGroup.add(this.crescentPerch);
  }

  private buildOrbitingSatellites() {
    const crystalGeo = this.trackGeo(new THREE.OctahedronGeometry(0.045, 0));
    for (let i = 0; i < 4; i++) {
      const gem = new THREE.Mesh(crystalGeo, this.crystalMat);
      const angle = (i * Math.PI) / 2;
      gem.position.set(Math.cos(angle) * 0.86, 0.95 + (i % 2) * 0.35, Math.sin(angle) * 0.55);
      this.orbitRingGroup.add(gem);
      this.orbitCrystals.push(gem);
    }
    this.rootGroup.add(this.orbitRingGroup);
  }

  private buildFloatingEmojiPool() {
    for (let i = 0; i < 12; i++) {
      const mat = this.trackMat(
        new THREE.SpriteMaterial({
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.emojiPool.push({
        sprite,
        active: false,
        age: 0,
        maxAge: 2.2,
        vx: 0,
        vy: 0.7,
        vz: 0,
        baseScale: 0.28,
      });
    }
  }

  private getEmojiTexture(emoji: string): THREE.CanvasTexture {
    let tex = this.emojiTextures.get(emoji);
    if (!tex) {
      tex = createEmojiSpriteTexture(emoji);
      this.emojiTextures.set(emoji, tex);
      this.textures.push(tex);
    }
    return tex;
  }

  public burstEmojis(emojis: string[]) {
    for (let i = 0; i < emojis.length; i++) {
      const slot = this.emojiPool.find((e) => !e.active) || this.emojiPool[i % this.emojiPool.length];
      slot.active = true;
      slot.age = -i * 0.1;
      slot.maxAge = 2.1 + Math.random() * 0.6;
      slot.baseScale = 0.25 + Math.random() * 0.09;
      const spreadAngle = (i - (emojis.length - 1) / 2) * 0.55;
      slot.vx = Math.sin(spreadAngle) * 0.55 + (Math.random() - 0.5) * 0.15;
      slot.vy = 0.68 + Math.random() * 0.35;
      slot.vz = 0.25 + Math.random() * 0.3;

      const mat = slot.sprite.material as THREE.SpriteMaterial;
      mat.map = this.getEmojiTexture(emojis[i]);
      mat.opacity = 0;
      mat.needsUpdate = true;

      slot.sprite.position.set(
        (Math.random() - 0.5) * 0.3,
        1.32 + Math.random() * 0.25,
        0.38
      );
      slot.sprite.scale.setScalar(0.01);
      slot.sprite.visible = true;
    }
  }

  public updateState(next: CompanionSceneState, burstEmojis?: string[]) {
    const faceChanged =
      next.feeling !== this.state.feeling || next.action !== this.state.action;
    if (next.action === 'backflip' && this.state.action !== 'backflip') {
      this.backflipBoost = Math.PI * 2;
    }
    this.state = next;
    if (faceChanged) {
      drawAnimeFaceCanvas(this.faceCtx, next.feeling, next.action, this.isBlinking);
      this.faceTexture.needsUpdate = true;
    }
    this.updateThemeColors();
    if (burstEmojis && burstEmojis.length > 0) {
      this.burstEmojis(burstEmojis);
    }
  }

  public setPointer(nx: number, ny: number) {
    this.pointerTarget.x = THREE.MathUtils.clamp(nx, -1, 1);
    this.pointerTarget.y = THREE.MathUtils.clamp(ny, -1, 1);
  }

  public setTravelVelocity(vx: number, vy: number) {
    this.travelTarget.vx = THREE.MathUtils.clamp(vx, -1.5, 1.5);
    this.travelTarget.vy = THREE.MathUtils.clamp(vy, -1.5, 1.5);
  }

  public triggerSpin() {
    this.spinBoost = Math.PI * 2;
  }

  private updateThemeColors() {
    const map: Record<CompanionFeeling, { ear: number; ring: number; perch: number; halo: number }> = {
      romantic: { ear: 0xf472b6, ring: 0xf472b6, perch: 0xa855f7, halo: 0xf9a8d4 },
      blush: { ear: 0xfb7185, ring: 0xf43f5e, perch: 0xec4899, halo: 0xfda4af },
      laughing: { ear: 0xfbbf24, ring: 0xf59e0b, perch: 0xec4899, halo: 0xfef08a },
      hyped: { ear: 0x38bdf8, ring: 0x22d3ee, perch: 0x7c3aed, halo: 0x67e8f9 },
      vibing: { ear: 0xc084fc, ring: 0xa855f7, perch: 0x6366f1, halo: 0x38bdf8 },
      dreamy: { ear: 0x818cf8, ring: 0x6366f1, perch: 0x4338ca, halo: 0xc4b5fd },
      smug: { ear: 0x2dd4bf, ring: 0x14b8a6, perch: 0x6d28d9, halo: 0x5eead4 },
      chaotic: { ear: 0xf43f5e, ring: 0xfacc15, perch: 0xdb2777, halo: 0xfde047 },
      dramatic: { ear: 0x60a5fa, ring: 0x3b82f6, perch: 0x312e81, halo: 0x93c5fd },
    };
    const c = map[this.state.feeling];
    this.earcupMat.color.setHex(c.ear);
    this.earcupMat.emissive.setHex(c.ear);
    this.emblemMat.color.setHex(c.ear);
    this.emblemMat.emissive.setHex(c.ear);
    this.ringMat.color.setHex(c.ring);
    this.perchMat.color.setHex(c.perch);
    this.perchMat.emissive.setHex(c.perch);
    this.haloMat.color.setHex(c.halo);
    this.haloMat.emissive.setHex(c.halo);
  }

  public handleResize() {
    if (this.disposed) return;
    const w = Math.max(120, this.container.clientWidth || 168);
    const h = Math.max(120, this.container.clientHeight || 168);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const status =
          sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (status === gl.UNSIGNALED) {
          this.timerId = window.setTimeout(poll, 5);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          this.timerId = window.setTimeout(() => this.tick(), 50);
        }
      };
      this.timerId = window.setTimeout(poll, 5);
    } else {
      this.rafId = window.requestAnimationFrame(() => this.tick());
    }
  }

  private tick() {
    if (this.disposed) return;
    if (document.visibilityState === 'hidden') {
      this.timerId = window.setTimeout(() => this.tick(), 300);
      return;
    }

    const delta = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.getElapsedTime();

    // Natural blink every ~3.8s
    if (t - this.lastBlinkCheck > 3.8 && !this.isBlinking) {
      this.lastBlinkCheck = t;
      this.isBlinking = true;
      drawAnimeFaceCanvas(this.faceCtx, this.state.feeling, this.state.action, true);
      this.faceTexture.needsUpdate = true;
      window.setTimeout(() => {
        if (this.disposed) return;
        this.isBlinking = false;
        drawAnimeFaceCanvas(this.faceCtx, this.state.feeling, this.state.action, false);
        this.faceTexture.needsUpdate = true;
      }, 130);
    }

    // Periodic ambient 3D emoji burst
    if (t - this.lastAmbientEmoji > (this.state.isPlaying ? 1.8 : 3.2)) {
      this.lastAmbientEmoji = t;
      this.burstEmojis([this.state.expressionEmoji]);
    }

    const act = this.state.action;
    const playBoost = this.state.isPlaying ? 1.25 : 1.0;

    // Two-joint pose targets
    let targetBodyY = 0.72;
    let targetBodyX = 0;
    let targetBodyRotX = 0;
    let targetBodyRotY = this.pointerTarget.x * 0.28;
    let targetBodyRotZ = 0;

    let targetArmLZ = 0.24;
    let targetArmRZ = -0.24;
    let targetArmLX = 0;
    let targetArmRX = 0;
    let targetElbowLX = -0.28;
    let targetElbowRX = -0.28;
    let targetElbowLZ = 0.1;
    let targetElbowRZ = -0.1;

    let targetHipLX = 0;
    let targetHipRX = 0;
    let targetKneeLX = 0.08;
    let targetKneeRX = 0.08;

    let targetWingScale = 0.001;
    let targetPerchScale = 0.001;

    if (act === 'fly') {
      targetBodyY = 0.92 + Math.sin(t * 3.0) * 0.16;
      targetBodyX = Math.sin(t * 1.6) * 0.12;
      targetBodyRotX = 0.3 + Math.sin(t * 2.4) * 0.08;
      targetBodyRotZ = -Math.cos(t * 1.6) * 0.16;

      targetArmLZ = 1.35 + Math.sin(t * 5) * 0.22;
      targetArmRZ = -1.35 - Math.sin(t * 5) * 0.22;
      targetArmLX = -0.4;
      targetArmRX = -0.4;
      targetElbowLX = -0.35;
      targetElbowRX = -0.35;

      // Graceful asymmetrical air leg tuck
      targetHipLX = 0.28 + Math.sin(t * 3.2) * 0.14;
      targetKneeLX = 0.85;
      targetHipRX = 0.48 - Math.sin(t * 3.2) * 0.14;
      targetKneeRX = 0.35;

      targetWingScale = 1.25;
      this.wingLeftPivot.rotation.y = 0.45 + Math.sin(t * 10.5) * 0.58;
      this.wingRightPivot.rotation.y = -0.45 - Math.sin(t * 10.5) * 0.58;
    } else if (act === 'walk') {
      const stride = Math.sin(t * 6.8);
      targetBodyY = 0.72 + Math.abs(Math.cos(t * 6.8)) * 0.1;
      targetBodyX = Math.sin(t * 1.8) * 0.22;
      targetBodyRotY += Math.cos(t * 1.8) * 0.45;
      targetBodyRotX = 0.1;
      targetBodyRotZ = stride * 0.08;

      targetArmLX = -stride * 0.85;
      targetArmRX = stride * 0.85;
      targetElbowLX = -0.65 - Math.max(0, -stride) * 0.45;
      targetElbowRX = -0.65 - Math.max(0, stride) * 0.45;

      targetHipLX = stride * 0.72;
      targetHipRX = -stride * 0.72;
      targetKneeLX = Math.max(0.1, -stride * 0.9);
      targetKneeRX = Math.max(0.1, stride * 0.9);
    } else if (act === 'sit') {
      targetBodyY = 0.54 + Math.sin(t * 2.0) * 0.05;
      targetBodyRotX = -0.06;
      targetBodyRotZ = Math.sin(t * 1.3) * 0.05;

      targetArmLZ = 0.2;
      targetArmRZ = -0.2;
      targetArmLX = -0.4;
      targetArmRX = -0.4;
      targetElbowLX = -0.7;
      targetElbowRX = -0.7;

      // Playful swinging legs on the glowing crescent moon!
      targetHipLX = -1.28;
      targetHipRX = -1.28;
      targetKneeLX = 1.1 + Math.sin(t * 3.0) * 0.28;
      targetKneeRX = 1.1 - Math.sin(t * 3.0) * 0.28;

      targetPerchScale = 1.08;
      this.crescentPerch.position.y = Math.sin(t * 2.0) * 0.05;
    } else if (act === 'laugh') {
      const laughBounce = Math.abs(Math.sin(t * 11.0));
      targetBodyY = 0.72 + laughBounce * 0.18;
      targetBodyRotX = -0.14 + laughBounce * 0.18;
      targetBodyRotZ = Math.sin(t * 8.0) * 0.14;

      // Big expressive arms raised near face & kicking giggles
      targetArmLZ = 1.4 + Math.sin(t * 11.0) * 0.28;
      targetArmRZ = -1.4 - Math.sin(t * 11.0) * 0.28;
      targetArmLX = -0.6;
      targetArmRX = -0.6;
      targetElbowLX = -1.25;
      targetElbowRX = -1.25;
      targetElbowLZ = -0.5;
      targetElbowRZ = 0.5;

      targetHipLX = Math.sin(t * 11.0) * 0.28;
      targetHipRX = -Math.sin(t * 11.0) * 0.28;
      targetKneeLX = 0.35;
      targetKneeRX = 0.35;
    } else if (act === 'headbang') {
      const bang = Math.sin(t * 12.0);
      targetBodyY = 0.7 + Math.abs(bang) * 0.14;
      targetBodyRotX = 0.22 + bang * 0.28;
      targetBodyRotZ = Math.sin(t * 6.0) * 0.12;

      targetArmLZ = 2.0 + bang * 0.38;
      targetArmRZ = -2.0 - bang * 0.38;
      targetArmLX = -0.7;
      targetArmRX = -0.7;
      targetElbowLX = -1.25;
      targetElbowRX = -1.25;

      targetHipLX = -0.2;
      targetHipRX = -0.2;
      targetKneeLX = 0.42 + Math.max(0, bang) * 0.3;
      targetKneeRX = 0.42 + Math.max(0, bang) * 0.3;
    } else if (act === 'moonwalk') {
      const glide = Math.sin(t * 2.4);
      const step = Math.sin(t * 6.8);
      targetBodyY = 0.72 + Math.abs(Math.cos(t * 6.8)) * 0.05;
      targetBodyX = -glide * 0.28;
      targetBodyRotY += -0.68;
      targetBodyRotX = -0.1;
      targetBodyRotZ = 0.08;

      targetArmLX = 0.35 + step * 0.45;
      targetArmRX = -0.45;
      targetElbowLX = -0.95;
      targetElbowRX = -1.25;

      targetHipLX = step * 0.55;
      targetHipRX = -step * 0.55;
      targetKneeLX = Math.max(0.05, step * 0.75);
      targetKneeRX = Math.max(0.05, -step * 0.75);
    } else if (act === 'dramatic') {
      targetBodyY = 0.74 + Math.sin(t * 2.6) * 0.07;
      targetBodyRotX = -0.3 + Math.sin(t * 4.2) * 0.06;
      targetBodyRotZ = Math.sin(t * 2.4) * 0.16;

      targetArmLZ = 2.2;
      targetArmLX = -0.65;
      targetElbowLX = -1.6;
      targetElbowLZ = -0.75;

      targetArmRZ = -0.5;
      targetArmRX = -0.75;
      targetElbowRX = -1.5;
      targetElbowRZ = 0.9;

      targetHipLX = 0.2;
      targetKneeLX = 0.55;
      targetWingScale = 0.85;
      this.wingLeftPivot.rotation.y = 0.8;
      this.wingRightPivot.rotation.y = -0.8;
    } else if (act === 'sleep') {
      targetBodyY = 0.51 + Math.sin(t * 1.4) * 0.04;
      targetBodyRotX = 0.24;
      targetBodyRotZ = 0.16;

      targetArmLZ = 0.2;
      targetArmRZ = -0.2;
      targetArmLX = -0.75;
      targetArmRX = -0.75;
      targetElbowLX = -1.1;
      targetElbowRX = -1.1;

      targetHipLX = -1.35;
      targetHipRX = -1.35;
      targetKneeLX = 1.45;
      targetKneeRX = 1.45;
      targetPerchScale = 1.05;
      this.crescentPerch.position.y = Math.sin(t * 1.4) * 0.04;
    } else if (act === 'backflip') {
      targetBodyY = 1.0 + Math.abs(Math.sin(t * 4.5)) * 0.22;
      targetArmLZ = 1.65;
      targetArmRZ = -1.65;
      targetHipLX = -0.85;
      targetHipRX = -0.85;
      targetKneeLX = 1.35;
      targetKneeRX = 1.35;
      targetWingScale = 1.15;
      this.wingLeftPivot.rotation.y = 0.45 + Math.sin(t * 12) * 0.55;
      this.wingRightPivot.rotation.y = -0.45 - Math.sin(t * 12) * 0.55;
    } else if (act === 'dance' || this.state.isPlaying) {
      const beat = Math.sin(t * 5.6 * playBoost);
      targetBodyY = 0.72 + Math.abs(beat) * 0.12;
      targetBodyRotY += Math.sin(t * 2.8) * 0.34;
      targetBodyRotZ = beat * 0.12;

      targetArmRZ = -1.55;
      targetArmRX = -0.35;
      targetElbowRX = -1.72;
      targetElbowRZ = 0.6;

      targetArmLZ = 0.75 + beat * 0.58;
      targetArmLX = -0.4 + Math.cos(t * 5.6) * 0.35;
      targetElbowLX = -0.6 + beat * 0.3;

      targetHipLX = beat * 0.34;
      targetHipRX = -beat * 0.34;
      targetKneeLX = Math.max(0.12, -beat * 0.55);
      targetKneeRX = Math.max(0.12, beat * 0.55);
    } else {
      targetBodyY = 0.72 + Math.sin(t * 2.4) * 0.06;
      targetArmLZ = 0.25 + Math.sin(t * 2.4) * 0.08;
      targetArmRZ = -0.25 - Math.sin(t * 2.4) * 0.08;
    }

    // Spin & Backflip boosts
    if (this.spinBoost > 0.01) {
      const stepSpin = this.spinBoost * Math.min(1, delta * 7);
      this.spinBoost -= stepSpin;
      this.rootGroup.rotation.y += stepSpin;
      targetWingScale = Math.max(targetWingScale, 0.85);
    } else {
      this.rootGroup.rotation.y = THREE.MathUtils.damp(this.rootGroup.rotation.y, 0, 8, delta);
    }

    if (this.backflipBoost > 0.01) {
      const stepFlip = this.backflipBoost * Math.min(1, delta * 6.5);
      this.backflipBoost -= stepFlip;
      targetBodyRotX -= this.backflipBoost;
    }

    // Travel banking & facing direction while roaming across viewport
    const speedMag = Math.min(1, Math.hypot(this.travelTarget.vx, this.travelTarget.vy));
    if (speedMag > 0.04) {
      targetBodyRotY += this.travelTarget.vx * 0.55;
      targetBodyRotZ -= this.travelTarget.vx * 0.14;
      targetBodyRotX += speedMag * 0.12 - this.travelTarget.vy * 0.08;
      if (act === 'fly' || act === 'backflip') {
        targetWingScale = Math.max(targetWingScale, 1);
      }
    }

    // Smooth damped kinematics across body, dual-joint limbs, twin-tails, and scarf ribbons
    const dampLambda = 9.5;
    this.bodyPivot.position.y = THREE.MathUtils.damp(this.bodyPivot.position.y, targetBodyY, dampLambda, delta);
    this.bodyPivot.position.x = THREE.MathUtils.damp(this.bodyPivot.position.x, targetBodyX, dampLambda, delta);
    this.bodyPivot.rotation.x = THREE.MathUtils.damp(this.bodyPivot.rotation.x, targetBodyRotX, dampLambda, delta);
    this.bodyPivot.rotation.y = THREE.MathUtils.damp(this.bodyPivot.rotation.y, targetBodyRotY, dampLambda, delta);
    this.bodyPivot.rotation.z = THREE.MathUtils.damp(this.bodyPivot.rotation.z, targetBodyRotZ, dampLambda, delta);

    // Head look + musical head nod + headbang/sleep extra motion
    const targetHeadY =
      this.pointerTarget.x * 0.34 + (this.state.isPlaying ? Math.sin(t * 3.2) * 0.08 : 0);
    const targetHeadX =
      act === 'headbang'
        ? Math.sin(t * 11.5) * 0.52
        : act === 'sleep'
        ? 0.28 + Math.sin(t * 1.4) * 0.06
        : act === 'dramatic'
        ? -0.3
        : -this.pointerTarget.y * 0.24 + (act === 'laugh' ? -0.14 + Math.sin(t * 11) * 0.08 : 0);
    this.headPivot.rotation.y = THREE.MathUtils.damp(this.headPivot.rotation.y, targetHeadY, 10, delta);
    this.headPivot.rotation.x = THREE.MathUtils.damp(this.headPivot.rotation.x, targetHeadX, 12, delta);

    // Floating Halo & Ahoge Bounce
    this.haloGroup.rotation.z = Math.sin(t * 2.4) * 0.08;
    this.haloGroup.rotation.y = t * 0.9;
    this.haloGroup.position.y = 0.93 + Math.sin(t * 3.1) * 0.025;
    this.ahogePivot.rotation.z = Math.sin(t * 4.5) * 0.14;

    // Twin-tail & Ribbon inertia
    const airBack = act === 'fly' ? 0.5 : 0.1;
    this.twinTailL.rotation.z = THREE.MathUtils.damp(
      this.twinTailL.rotation.z,
      -0.14 + Math.sin(t * 3.4) * 0.12 - (act === 'fly' ? 0.22 : 0),
      7.5,
      delta
    );
    this.twinTailR.rotation.z = THREE.MathUtils.damp(
      this.twinTailR.rotation.z,
      0.14 - Math.sin(t * 3.4 + 0.5) * 0.12 + (act === 'fly' ? 0.22 : 0),
      7.5,
      delta
    );
    this.twinTailL.rotation.x = THREE.MathUtils.damp(
      this.twinTailL.rotation.x,
      airBack + Math.cos(t * 2.8) * 0.08,
      7.5,
      delta
    );
    this.twinTailR.rotation.x = THREE.MathUtils.damp(
      this.twinTailR.rotation.x,
      airBack + Math.cos(t * 2.8 + 0.4) * 0.08,
      7.5,
      delta
    );
    this.hairSideL.rotation.z = -0.06 + Math.sin(t * 3.2) * 0.06;
    this.hairSideR.rotation.z = 0.06 - Math.sin(t * 3.2) * 0.06;
    this.scarfRibbonL.rotation.x = 0.15 + Math.sin(t * 3.8) * 0.14 + (act === 'fly' ? 0.35 : 0);
    this.scarfRibbonR.rotation.x = 0.15 + Math.cos(t * 3.8) * 0.14 + (act === 'fly' ? 0.35 : 0);

    // Two-joint Arms & Legs
    this.leftShoulderPivot.rotation.z = THREE.MathUtils.damp(this.leftShoulderPivot.rotation.z, targetArmLZ, dampLambda, delta);
    this.rightShoulderPivot.rotation.z = THREE.MathUtils.damp(this.rightShoulderPivot.rotation.z, targetArmRZ, dampLambda, delta);
    this.leftShoulderPivot.rotation.x = THREE.MathUtils.damp(this.leftShoulderPivot.rotation.x, targetArmLX, dampLambda, delta);
    this.rightShoulderPivot.rotation.x = THREE.MathUtils.damp(this.rightShoulderPivot.rotation.x, targetArmRX, dampLambda, delta);

    this.leftElbowPivot.rotation.x = THREE.MathUtils.damp(this.leftElbowPivot.rotation.x, targetElbowLX, dampLambda, delta);
    this.rightElbowPivot.rotation.x = THREE.MathUtils.damp(this.rightElbowPivot.rotation.x, targetElbowRX, dampLambda, delta);
    this.leftElbowPivot.rotation.z = THREE.MathUtils.damp(this.leftElbowPivot.rotation.z, targetElbowLZ, dampLambda, delta);
    this.rightElbowPivot.rotation.z = THREE.MathUtils.damp(this.rightElbowPivot.rotation.z, targetElbowRZ, dampLambda, delta);

    this.leftHipPivot.rotation.x = THREE.MathUtils.damp(this.leftHipPivot.rotation.x, targetHipLX, dampLambda, delta);
    this.rightHipPivot.rotation.x = THREE.MathUtils.damp(this.rightHipPivot.rotation.x, targetHipRX, dampLambda, delta);
    this.leftKneePivot.rotation.x = THREE.MathUtils.damp(this.leftKneePivot.rotation.x, targetKneeLX, dampLambda, delta);
    this.rightKneePivot.rotation.x = THREE.MathUtils.damp(this.rightKneePivot.rotation.x, targetKneeRX, dampLambda, delta);

    // Wings & Perch
    const wingS = THREE.MathUtils.damp(this.wingLeftPivot.scale.x, targetWingScale, 9, delta);
    this.wingLeftPivot.scale.setScalar(wingS);
    this.wingRightPivot.scale.setScalar(wingS);

    const perchS = THREE.MathUtils.damp(this.crescentPerch.scale.x, targetPerchScale, 9, delta);
    this.crescentPerch.scale.setScalar(perchS);

    // Orbiting Crystals & Headphone Equalizer Bars
    this.orbitRingGroup.rotation.y = t * 0.7;
    for (let i = 0; i < this.orbitCrystals.length; i++) {
      const gem = this.orbitCrystals[i];
      gem.rotation.y = t * 1.8 + i;
      gem.rotation.z = Math.sin(t * 2 + i) * 0.35;
      gem.position.y = 0.96 + Math.sin(t * 2.5 + i * 1.6) * 0.16;
    }
    const eqSpeed = this.state.isPlaying ? 12 : 4.2;
    const eqAmp = this.state.isPlaying ? 0.95 : 0.3;
    for (let i = 0; i < this.eqBars.length; i++) {
      const bar = this.eqBars[i];
      const pulse = 0.55 + eqAmp * Math.abs(Math.sin(t * eqSpeed + i * 1.1));
      bar.scale.y = pulse;
    }

    // Floor Shadow & Dual Spinning Holo-Stage Rings
    const heightFactor = THREE.MathUtils.clamp(1.22 - (this.bodyPivot.position.y - 0.68) * 0.72, 0.5, 1.05);
    this.floorShadow.scale.setScalar(heightFactor);
    this.floorShadow.position.x = this.bodyPivot.position.x * 0.7;
    this.floorHoloOuter.rotation.z = t * 0.65;
    this.floorHoloInner.rotation.z = -t * 1.1;
    const pulseRing = 1 + Math.sin(t * 3.5) * 0.05;
    this.floorHoloOuter.scale.setScalar(pulseRing);

    // Update 3D floating emoji sprites
    for (const item of this.emojiPool) {
      if (!item.active) continue;
      item.age += delta;
      if (item.age < 0) continue;
      const p = item.age / item.maxAge;
      if (p >= 1) {
        item.active = false;
        item.sprite.visible = false;
        continue;
      }
      _vec3.set(item.vx * delta, item.vy * delta, item.vz * delta);
      item.sprite.position.add(_vec3);
      item.sprite.position.x += Math.sin(item.age * 5) * 0.004;

      const mat = item.sprite.material as THREE.SpriteMaterial;
      mat.opacity = p < 0.2 ? p / 0.2 : Math.max(0, 1 - (p - 0.2) / 0.8);
      const scaleCurve = item.baseScale * (0.7 + 0.55 * Math.sin(Math.min(1, p * 1.4) * Math.PI));
      item.sprite.scale.setScalar(Math.max(0.05, scaleCurve));
    }

    this.renderer.render(this.scene, this.camera);
    this.scheduleNextFrame();
  }

  public dispose() {
    this.disposed = true;
    if (this.rafId) window.cancelAnimationFrame(this.rafId);
    if (this.timerId) window.clearTimeout(this.timerId);

    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
    this.textures.forEach((tex) => tex.dispose());
    this.envRT.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
