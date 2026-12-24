/**
 * Flagship Next-Gen Three.js Renderer for LOOP SNARE // DUAL-PIN:
 * - Real PCFSoftShadowMap (2048x2048) + Procedural Studio Softbox PMREM Environment IBL.
 * - Procedural PBR brushed obsidian / alabaster / jade deck textures (0 external assets, 0 ms boot).
 * - Post-processing EffectComposer (RenderPass -> UnrealBloomPass -> Vignette/Shock ShaderPass -> OutputPass).
 * - Diegetic 3D perimeter 180s timer frame melting around all 4 edges of the monolith deck.
 * - Sculpted metallic Dual-Pin Compass Bar with slamming magnetic pistons, overdrive core & ghost hologram.
 * - Zero-alloc dynamic 3D glowing plasma filament ribbon with proximity danger shimmer.
 * - Crisp beveled ExtrudeGeometry 3D Sealed Islands with spring pop-in & rim glow.
 * - 3 distinct Threat Core 3D silhouettes (Orbiter, Seeker, Splitter) + warp-in telegraph rings.
 * - Pooled InstancedMesh 3D shard/spark explosions & expanding floor shockwave rings.
 * - 3 Cinematic Cameras (V): TACTICAL, TOP-DOWN, DYNAMIC + 3 Visual Themes (B).
 */

import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  ExtrudeGeometry,
  FogExp2,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineLoop,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  RingGeometry,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

import type { GhostPose } from './ghost.ts';
import {
  ARENA_HALF,
  ARENA_SIZE,
  BAR_HALF_LEN,
  MAX_TRAIL_PTS,
  type SealedIsland,
  type SimEvent,
  type SimState,
  type ThreatCore,
} from './sim.ts';

export type CameraMode = 'tactical' | 'topdown' | 'dynamic';
export type ArenaTheme = 'obsidian' | 'alabaster' | 'jade';

interface ThemePalette {
  name: string;
  bg: number;
  fog: number;
  fogDensity: number;
  deckBase: string;
  deckGrid: string;
  deckSubGrid: string;
  deckRim: number;
  leftPin: number;
  rightPin: number;
  barMetal: number;
  trailBase: number;
  trailHot: number;
  trailDanger: number;
  islandColor: number;
  islandEmissive: number;
  islandRim: number;
  orbiter: number;
  seeker: number;
  splitter: number;
  timerNormal: number;
  timerUrgent: number;
  bloomStrength: number;
  bloomThreshold: number;
  keyLightColor: number;
  keyLightIntensity: number;
  hemiSky: number;
  hemiGround: number;
}

export const THEME_PALETTES: Record<ArenaTheme, ThemePalette> = {
  obsidian: {
    name: 'ОБСИДИАН',
    bg: 0x060a14,
    fog: 0x060a14,
    fogDensity: 0.014,
    deckBase: '#0d1424',
    deckGrid: '#1a2a47',
    deckSubGrid: '#121d33',
    deckRim: 0x162238,
    leftPin: 0x1ce8ff,
    rightPin: 0xff7b29,
    barMetal: 0xcbd8ec,
    trailBase: 0x2ef2ff,
    trailHot: 0xffd24c,
    trailDanger: 0xff2b55,
    islandColor: 0x0f3b52,
    islandEmissive: 0x0d5c75,
    islandRim: 0x45f5ff,
    orbiter: 0xff2d6b,
    seeker: 0xff5a1f,
    splitter: 0xb94cff,
    timerNormal: 0x2de8ff,
    timerUrgent: 0xff3355,
    bloomStrength: 0.58,
    bloomThreshold: 0.72,
    keyLightColor: 0xdbeeff,
    keyLightIntensity: 2.2,
    hemiSky: 0x4b74b8,
    hemiGround: 0x0a1020,
  },
  alabaster: {
    name: 'АЛЕБАСТР',
    bg: 0xdce6f2,
    fog: 0xdce6f2,
    fogDensity: 0.009,
    deckBase: '#edf2f8',
    deckGrid: '#c4d2e4',
    deckSubGrid: '#dbe4f0',
    deckRim: 0x9fb2cb,
    leftPin: 0x0b68f0,
    rightPin: 0xf23b24,
    barMetal: 0x263448,
    trailBase: 0x0d74ff,
    trailHot: 0xff7a00,
    trailDanger: 0xe60039,
    islandColor: 0x1a56b8,
    islandEmissive: 0x0a2e70,
    islandRim: 0x56c4ff,
    orbiter: 0xe81e53,
    seeker: 0xf24e07,
    splitter: 0x7d2be8,
    timerNormal: 0x1470f2,
    timerUrgent: 0xe61c3d,
    bloomStrength: 0.24,
    bloomThreshold: 0.88,
    keyLightColor: 0xfff8ed,
    keyLightIntensity: 2.5,
    hemiSky: 0xffffff,
    hemiGround: 0x8ea4c2,
  },
  jade: {
    name: 'КИОТО · НЕФРИТ',
    bg: 0x051311,
    fog: 0x051311,
    fogDensity: 0.015,
    deckBase: '#0a1e1b',
    deckGrid: '#163b34',
    deckSubGrid: '#0f2b26',
    deckRim: 0x163830,
    leftPin: 0x2cf5b5,
    rightPin: 0xffbf33,
    barMetal: 0xd9e8df,
    trailBase: 0x3ef7bc,
    trailHot: 0xffd24d,
    trailDanger: 0xff3b52,
    islandColor: 0x0f4c3c,
    islandEmissive: 0x10684d,
    islandRim: 0x6bffce,
    orbiter: 0xff3c5f,
    seeker: 0xff6e26,
    splitter: 0xd95eff,
    timerNormal: 0x3cf5bc,
    timerUrgent: 0xff3b52,
    bloomStrength: 0.54,
    bloomThreshold: 0.74,
    keyLightColor: 0xfff2d6,
    keyLightIntensity: 2.15,
    hemiSky: 0x4ca896,
    hemiGround: 0x071512,
  },
};

const POST_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uShock: { value: 0 },
    uVignette: { value: 0.26 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uShock;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec2 centered = vUv - 0.5;
      float r = length(centered);
      vec2 shift = centered * uShock * 0.022;
      float cr = texture2D(tDiffuse, vUv + shift).r;
      float cg = texture2D(tDiffuse, vUv).g;
      float cb = texture2D(tDiffuse, vUv - shift).b;
      vec3 col = vec3(cr, cg, cb);
      float vig = smoothstep(0.92, 0.34, r);
      col *= mix(1.0 - uVignette, 1.0, vig);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  age: number;
  life: number;
  size: number;
  color: Color;
}

interface ShockRingSlot {
  mesh: Mesh;
  mat: MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  maxScale: number;
}

interface CoreVisual {
  group: Group;
  body: Mesh;
  ring: Mesh;
  warpRing: Mesh;
  bodyMat: MeshStandardMaterial;
  ringMat: MeshBasicMaterial;
  warpMat: MeshBasicMaterial;
}

interface IslandVisual {
  id: number;
  group: Group;
  spawnTime: number;
  mat: MeshPhysicalMaterial;
  rimMat: LineBasicMaterial;
}

function buildDeckTexture(pal: ThemePalette): CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = pal.deckBase;
  ctx.fillRect(0, 0, size, size);

  // Subtle brushed stone micro-grain
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const a = 0.015 + Math.random() * 0.025;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Fine architectural sub-grid (4 subdivisions per tile)
  ctx.strokeStyle = pal.deckSubGrid;
  ctx.lineWidth = 1.5;
  const sub = size / 4;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(i * sub, 0);
    ctx.lineTo(i * sub, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * sub);
    ctx.lineTo(size, i * sub);
    ctx.stroke();
  }

  // Major tile border + corner registration crosshairs
  ctx.strokeStyle = pal.deckGrid;
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, size - 3, size - 3);

  ctx.fillStyle = pal.deckGrid;
  const mark = 10;
  ctx.fillRect(0, 0, mark, 3);
  ctx.fillRect(0, 0, 3, mark);

  const tex = new CanvasTexture(c);
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export class LoopSnareRenderer {
  private renderer: WebGLRenderer;
  private scene: Scene;
  private camera: PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private postPass: ShaderPass;

  private keyLight: DirectionalLight;
  private hemiLight: HemisphereLight;
  private deckMat!: MeshStandardMaterial;
  private rimMat!: MeshStandardMaterial;
  private deckTex: CanvasTexture | null = null;

  // Diegetic perimeter timer bars (4 sides)
  private timerBars: Mesh[] = [];
  private timerMat!: MeshBasicMaterial;

  // Dual-Pin Compass Bar rig
  private compassGroup: Group;
  private barBridgeMat!: MeshStandardMaterial;
  private coreOrbMesh!: Mesh;
  private coreOrbMat!: MeshStandardMaterial;
  private leftPinGroup!: Group;
  private rightPinGroup!: Group;
  private leftPinMat!: MeshStandardMaterial;
  private rightPinMat!: MeshStandardMaterial;
  private leftAnchorRing!: Mesh;
  private rightAnchorRing!: Mesh;
  private overdriveHalo!: Mesh;
  private overdriveHaloMat!: MeshBasicMaterial;

  // Holographic Ghost Compass Bar
  private ghostGroup: Group;

  // Live Filament Ribbon (pre-allocated zero-GC geometry)
  private trailGeom: BufferGeometry;
  private trailPosAttr: BufferAttribute;
  private trailMat: MeshBasicMaterial;
  private trailMesh: Mesh;
  private snapMarker: Mesh;
  private snapMarkerMat: MeshBasicMaterial;

  // Dynamic entity pools
  private islandsGroup = new Group();
  private islandVisuals = new Map<number, IslandVisual>();
  private coresGroup = new Group();
  private coreVisuals = new Map<number, CoreVisual>();
  private abyssPillars = new Group();

  // Instanced 3D shard particles (360 pooled instances)
  private readonly maxParticles = 360;
  private particleMesh: InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;
  private tmpObj = new Object3D();

  // Pooled floor shockwave rings
  private shockRings: ShockRingSlot[] = [];
  private shockCursor = 0;

  // Shared geometries for cores
  private geoOrbiter = new IcosahedronGeometry(1, 0);
  private geoSeeker = new OctahedronGeometry(1, 0);
  private geoSplitter = new BoxGeometry(1.15, 1.15, 1.15);
  private geoCoreRing = new TorusGeometry(1.38, 0.08, 8, 24);
  private geoWarpRing = new RingGeometry(1.15, 1.45, 28);

  // Camera & Juice state
  private cameraMode: CameraMode = 'tactical';
  private theme: ArenaTheme = 'obsidian';
  private camPos = new Vector3(0, 22, 15);
  private camLook = new Vector3(0, 0, 0);
  private shakeTrauma = 0;
  private shockEffect = 0;
  private elapsed = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;

    this.scene = new Scene();
    this.camera = new PerspectiveCamera(44, window.innerWidth / window.innerHeight, 0.5, 180);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // Build crisp procedural studio softbox HDRI reflection map
    this.buildProceduralEnv();

    // Lighting
    this.hemiLight = new HemisphereLight(0x4b74b8, 0x0a1020, 0.85);
    this.scene.add(this.hemiLight);
    this.scene.add(new AmbientLight(0xffffff, 0.16));

    this.keyLight = new DirectionalLight(0xdbeeff, 2.2);
    this.keyLight.position.set(11, 26, 14);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 6;
    this.keyLight.shadow.camera.far = 55;
    this.keyLight.shadow.camera.left = -16;
    this.keyLight.shadow.camera.right = 16;
    this.keyLight.shadow.camera.top = 16;
    this.keyLight.shadow.camera.bottom = -16;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    // Arena monolith deck + perimeter timer + abyss depth pillars
    this.buildArenaDeck();
    this.buildAbyssBackdrop();

    // Dynamic world layers
    this.scene.add(this.islandsGroup);
    this.scene.add(this.coresGroup);

    // Live plasma filament ribbon (pre-allocated buffer)
    const maxVerts = MAX_TRAIL_PTS * 2;
    this.trailGeom = new BufferGeometry();
    this.trailPosAttr = new BufferAttribute(new Float32Array(maxVerts * 3), 3);
    this.trailPosAttr.setUsage(DynamicDrawUsage);
    this.trailGeom.setAttribute('position', this.trailPosAttr);
    this.trailGeom.setDrawRange(0, 0);
    this.trailMat = new MeshBasicMaterial({
      color: 0x2ef2ff,
      side: DoubleSide,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    });
    this.trailMesh = new Mesh(this.trailGeom, this.trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.renderOrder = 3;
    this.scene.add(this.trailMesh);

    // Snap-point impact crimson ring
    this.snapMarkerMat = new MeshBasicMaterial({
      color: 0xff2244,
      side: DoubleSide,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.snapMarker = new Mesh(new RingGeometry(0.25, 0.9, 32), this.snapMarkerMat);
    this.snapMarker.rotation.x = -Math.PI / 2;
    this.snapMarker.position.y = 0.25;
    this.snapMarker.visible = false;
    this.scene.add(this.snapMarker);

    // Sculpted Dual-Pin Compass Bar + Holographic Ghost
    this.compassGroup = this.buildCompassRig();
    this.scene.add(this.compassGroup);

    this.ghostGroup = this.buildGhostRig();
    this.ghostGroup.visible = false;
    this.scene.add(this.ghostGroup);

    // Instanced 3D Shard Particles
    const shardGeo = new OctahedronGeometry(0.18, 0);
    const shardMat = new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.35,
      emissive: 0x222222,
    });
    this.particleMesh = new InstancedMesh(shardGeo, shardMat, this.maxParticles);
    this.particleMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.particleMesh.frustumCulled = false;
    const zeroMat = new Matrix4().makeScale(0, 0, 0);
    const white = new Color(0xffffff);
    for (let i = 0; i < this.maxParticles; i++) {
      this.particleMesh.setMatrixAt(i, zeroMat);
      this.particleMesh.setColorAt(i, white);
      this.particles.push({
        active: false,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        vrx: 0,
        vry: 0,
        age: 0,
        life: 1,
        size: 1,
        color: new Color(0xffffff),
      });
    }
    this.scene.add(this.particleMesh);

    // Shockwave Ring Pool
    const ringGeo = new RingGeometry(0.84, 1.0, 40);
    for (let i = 0; i < 18; i++) {
      const mat = new MeshBasicMaterial({
        color: 0x2ef2ff,
        side: DoubleSide,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.08;
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockRings.push({ mesh, mat, active: false, age: 0, life: 0.45, maxScale: 3 });
    }

    // Post-processing Composer
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new Vector2(window.innerWidth, window.innerHeight),
      0.56,
      0.45,
      0.72,
    );
    this.composer.addPass(this.bloomPass);
    this.postPass = new ShaderPass(POST_SHADER);
    this.composer.addPass(this.postPass);
    this.composer.addPass(new OutputPass());

    this.setTheme('obsidian');
    window.addEventListener('resize', this.onResize);
  }

  private buildProceduralEnv(): void {
    const pmrem = new PMREMGenerator(this.renderer);
    const envScene = new Scene();
    envScene.background = new Color(0x0b1220);

    const panels: Array<[number, number, number, number, number, number, number]> = [
      [0, 12, 0, 18, 18, 1, 0xffffff],
      [-14, 7, 8, 10, 8, 1, 0x70d8ff],
      [14, 7, -6, 10, 8, 1, 0xffaa66],
      [0, -10, 0, 20, 20, 1, 0x10203a],
    ];
    for (const [x, y, z, w, h, d, col] of panels) {
      const m = new Mesh(
        new BoxGeometry(w, h, d),
        new MeshBasicMaterial({ color: col }),
      );
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    }

    const rt = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = rt.texture;
    pmrem.dispose();
  }

  private buildArenaDeck(): void {
    // Primary stone/obsidian surface
    this.deckMat = new MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.22,
    });
    const deck = new Mesh(new PlaneGeometry(ARENA_SIZE, ARENA_SIZE), this.deckMat);
    deck.rotation.x = -Math.PI / 2;
    deck.receiveShadow = true;
    this.scene.add(deck);

    // Architectural floating monolith base underneath
    this.rimMat = new MeshStandardMaterial({
      color: 0x162238,
      roughness: 0.35,
      metalness: 0.65,
    });
    const slab = new Mesh(new BoxGeometry(ARENA_SIZE + 1.1, 1.5, ARENA_SIZE + 1.1), this.rimMat);
    slab.position.y = -0.78;
    slab.receiveShadow = true;
    this.scene.add(slab);

    // 4 raised metallic boundary bumpers
    const bumpThick = 0.36;
    const bumpHeight = 0.42;
    const rimSpecs: Array<[number, number, number, number]> = [
      [0, -ARENA_HALF - bumpThick * 0.5, ARENA_SIZE + bumpThick * 2, bumpThick],
      [0, ARENA_HALF + bumpThick * 0.5, ARENA_SIZE + bumpThick * 2, bumpThick],
      [-ARENA_HALF - bumpThick * 0.5, 0, bumpThick, ARENA_SIZE],
      [ARENA_HALF + bumpThick * 0.5, 0, bumpThick, ARENA_SIZE],
    ];
    for (const [x, z, w, d] of rimSpecs) {
      const m = new Mesh(new BoxGeometry(w, bumpHeight, d), this.rimMat);
      m.position.set(x, bumpHeight * 0.5 - 0.04, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Diegetic 180s Perimeter Timer Luminous Strips (4 sides)
    this.timerMat = new MeshBasicMaterial({ color: 0x2de8ff });
    const stripH = 0.08;
    const stripW = 0.14;
    const stripSpecs: Array<[number, number, number, number]> = [
      [0, -ARENA_HALF - 0.18, ARENA_SIZE, stripW],
      [0, ARENA_HALF + 0.18, ARENA_SIZE, stripW],
      [-ARENA_HALF - 0.18, 0, stripW, ARENA_SIZE],
      [ARENA_HALF + 0.18, 0, stripW, ARENA_SIZE],
    ];
    for (const [x, z, w, d] of stripSpecs) {
      const bar = new Mesh(new BoxGeometry(w, stripH, d), this.timerMat);
      bar.position.set(x, bumpHeight + 0.01, z);
      this.scene.add(bar);
      this.timerBars.push(bar);
    }
  }

  private buildAbyssBackdrop(): void {
    // Distant sculptural monolith columns below deck for subtle 3D depth parallax
    const pillarGeo = new BoxGeometry(1.8, 18, 1.8);
    const pillarMat = new MeshStandardMaterial({
      color: 0x0c1424,
      roughness: 0.7,
      metalness: 0.35,
    });
    const positions: Array<[number, number, number]> = [
      [-19, -11, -18],
      [19, -12, -17],
      [-21, -13, 6],
      [22, -11, 8],
      [-14, -14, 19],
      [16, -13, 20],
      [0, -14, -22],
      [-9, -12, -21],
      [10, -13, -20],
    ];
    for (const [x, y, z] of positions) {
      const p = new Mesh(pillarGeo, pillarMat);
      p.position.set(x, y, z);
      this.abyssPillars.add(p);
    }
    this.scene.add(this.abyssPillars);
  }

  private buildCompassRig(): Group {
    const group = new Group();

    // Sculpted titanium main bridge beam
    this.barBridgeMat = new MeshStandardMaterial({
      color: 0xcbd8ec,
      roughness: 0.22,
      metalness: 0.88,
    });
    const bridge = new Mesh(new BoxGeometry(BAR_HALF_LEN * 2, 0.22, 0.34), this.barBridgeMat);
    bridge.position.y = 0.42;
    bridge.castShadow = true;
    group.add(bridge);

    // Side beveled accent rails along the bridge
    const rail = new Mesh(new BoxGeometry(BAR_HALF_LEN * 1.65, 0.28, 0.14), this.barBridgeMat);
    rail.position.y = 0.45;
    rail.castShadow = true;
    group.add(rail);

    // Central Overdrive Energy Core orb (heats up cyan -> molten gold with spin charge!)
    this.coreOrbMat = new MeshStandardMaterial({
      color: 0x3ef5ff,
      emissive: 0x1ec8ff,
      emissiveIntensity: 1.4,
      roughness: 0.15,
      metalness: 0.2,
    });
    this.coreOrbMesh = new Mesh(new SphereGeometry(0.27, 20, 20), this.coreOrbMat);
    this.coreOrbMesh.position.y = 0.52;
    group.add(this.coreOrbMesh);

    // Overdrive magnetic deflection halo
    this.overdriveHaloMat = new MeshBasicMaterial({
      color: 0xffd24c,
      side: DoubleSide,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.overdriveHalo = new Mesh(new RingGeometry(1.45, 1.72, 36), this.overdriveHaloMat);
    this.overdriveHalo.rotation.x = -Math.PI / 2;
    this.overdriveHalo.position.y = 0.24;
    group.add(this.overdriveHalo);

    // Left Pin (Cyan) & Right Pin (Amber) magnetic pistons
    this.leftPinMat = new MeshStandardMaterial({
      color: 0x1ce8ff,
      emissive: 0x12c8e8,
      emissiveIntensity: 1.6,
      roughness: 0.18,
      metalness: 0.45,
    });
    this.rightPinMat = new MeshStandardMaterial({
      color: 0xff7b29,
      emissive: 0xff5e14,
      emissiveIntensity: 1.6,
      roughness: 0.18,
      metalness: 0.45,
    });

    const makePin = (xOff: number, mat: MeshStandardMaterial): { pinGrp: Group; ring: Mesh } => {
      const pinGrp = new Group();
      pinGrp.position.set(xOff, 0, 0);

      // Outer collar housing
      const collar = new Mesh(new CylinderGeometry(0.32, 0.36, 0.32, 20), this.barBridgeMat);
      collar.position.y = 0.44;
      collar.castShadow = true;
      pinGrp.add(collar);

      // Magnetic glowing piston plunger
      const plunger = new Mesh(new CylinderGeometry(0.2, 0.12, 0.72, 20), mat);
      plunger.position.y = 0.58;
      plunger.castShadow = true;
      plunger.name = 'plunger';
      pinGrp.add(plunger);

      // Top luminous cap
      const cap = new Mesh(new SphereGeometry(0.21, 16, 16), mat);
      cap.position.y = 0.92;
      cap.name = 'cap';
      pinGrp.add(cap);

      // Ground magnetic lock ring
      const ring = new Mesh(
        new RingGeometry(0.36, 0.56, 28),
        new MeshBasicMaterial({
          color: mat.color.getHex(),
          side: DoubleSide,
          transparent: true,
          opacity: 0,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.04;
      pinGrp.add(ring);

      group.add(pinGrp);
      return { pinGrp, ring };
    };

    const leftBuilt = makePin(-BAR_HALF_LEN, this.leftPinMat);
    this.leftPinGroup = leftBuilt.pinGrp;
    this.leftAnchorRing = leftBuilt.ring;

    const rightBuilt = makePin(BAR_HALF_LEN, this.rightPinMat);
    this.rightPinGroup = rightBuilt.pinGrp;
    this.rightAnchorRing = rightBuilt.ring;

    return group;
  }

  private buildGhostRig(): Group {
    const g = new Group();
    const mat = new MeshBasicMaterial({
      color: 0x72e6ff,
      transparent: true,
      opacity: 0.34,
      wireframe: false,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const beam = new Mesh(new BoxGeometry(BAR_HALF_LEN * 2, 0.14, 0.2), mat);
    beam.position.y = 0.42;
    g.add(beam);
    for (const sx of [-BAR_HALF_LEN, BAR_HALF_LEN]) {
      const cap = new Mesh(new CylinderGeometry(0.22, 0.22, 0.6, 12), mat);
      cap.position.set(sx, 0.42, 0);
      g.add(cap);
    }
    return g;
  }

  // ---------- Public Controls ----------

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  cycleCamera(): CameraMode {
    const order: CameraMode[] = ['tactical', 'topdown', 'dynamic'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    return this.cameraMode;
  }

  getTheme(): ArenaTheme {
    return this.theme;
  }

  setTheme(next: ArenaTheme): ArenaTheme {
    this.theme = next;
    const pal = THEME_PALETTES[next];

    this.scene.background = new Color(pal.bg);
    this.scene.fog = new FogExp2(pal.fog, pal.fogDensity);

    if (this.deckTex) this.deckTex.dispose();
    this.deckTex = buildDeckTexture(pal);
    this.deckMat.map = this.deckTex;
    this.deckMat.needsUpdate = true;
    this.rimMat.color.setHex(pal.deckRim);

    this.keyLight.color.setHex(pal.keyLightColor);
    this.keyLight.intensity = pal.keyLightIntensity;
    this.hemiLight.color.setHex(pal.hemiSky);
    this.hemiLight.groundColor.setHex(pal.hemiGround);

    this.barBridgeMat.color.setHex(pal.barMetal);
    this.leftPinMat.color.setHex(pal.leftPin);
    this.leftPinMat.emissive.setHex(pal.leftPin);
    (this.leftAnchorRing.material as MeshBasicMaterial).color.setHex(pal.leftPin);

    this.rightPinMat.color.setHex(pal.rightPin);
    this.rightPinMat.emissive.setHex(pal.rightPin);
    (this.rightAnchorRing.material as MeshBasicMaterial).color.setHex(pal.rightPin);

    this.bloomPass.strength = pal.bloomStrength;
    this.bloomPass.threshold = pal.bloomThreshold;

    // Retint existing islands & cores
    for (const isl of this.islandVisuals.values()) {
      isl.mat.color.setHex(pal.islandColor);
      isl.mat.emissive.setHex(pal.islandEmissive);
      isl.rimMat.color.setHex(pal.islandRim);
    }
    this.abyssPillars.visible = next !== 'alabaster';
    return this.theme;
  }

  cycleTheme(): ArenaTheme {
    const order: ArenaTheme[] = ['obsidian', 'alabaster', 'jade'];
    return this.setTheme(order[(order.indexOf(this.theme) + 1) % order.length]);
  }

  clearWorld(): void {
    for (const isl of this.islandVisuals.values()) {
      this.islandsGroup.remove(isl.group);
      isl.group.traverse((o) => {
        if ((o as Mesh).geometry) (o as Mesh).geometry.dispose();
      });
      isl.mat.dispose();
      isl.rimMat.dispose();
    }
    this.islandVisuals.clear();

    for (const cv of this.coreVisuals.values()) {
      this.coresGroup.remove(cv.group);
      cv.bodyMat.dispose();
      cv.ringMat.dispose();
      cv.warpMat.dispose();
    }
    this.coreVisuals.clear();

    this.trailGeom.setDrawRange(0, 0);
    this.snapMarker.visible = false;
    this.shakeTrauma = 0;
    this.shockEffect = 0;
  }

  // ---------- Particle & Shockwave Spawners ----------

  private spawnBurst(x: number, y: number, z: number, count: number, hexColor: number, speed = 7.5, size = 1.0): void {
    const baseCol = new Color(hexColor);
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.maxParticles;

      const theta = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.3;
      slot.y = y + Math.random() * 0.25;
      slot.z = z + (Math.random() - 0.5) * 0.3;
      slot.vx = Math.cos(theta) * spd;
      slot.vy = 2.4 + Math.random() * 5.2;
      slot.vz = Math.sin(theta) * spd;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.vrx = (Math.random() - 0.5) * 12;
      slot.vry = (Math.random() - 0.5) * 12;
      slot.age = 0;
      slot.life = 0.42 + Math.random() * 0.45;
      slot.size = (0.55 + Math.random() * 0.9) * size;
      slot.color.copy(baseCol);
    }
  }

  private spawnShockRing(x: number, z: number, hexColor: number, maxScale: number, life = 0.45): void {
    const slot = this.shockRings[this.shockCursor];
    this.shockCursor = (this.shockCursor + 1) % this.shockRings.length;
    slot.active = true;
    slot.age = 0;
    slot.life = life;
    slot.maxScale = maxScale;
    slot.mat.color.setHex(hexColor);
    slot.mat.opacity = 0.9;
    slot.mesh.position.set(x, 0.08, z);
    slot.mesh.scale.setScalar(0.3);
    slot.mesh.visible = true;
  }

  // ---------- Dynamic World Sync ----------

  private syncIslands(st: SimState): void {
    const pal = THEME_PALETTES[this.theme];
    const activeIds = new Set<number>();

    for (let i = 0; i < st.islands.length; i++) {
      const isl = st.islands[i];
      activeIds.add(isl.id);
      if (!this.islandVisuals.has(isl.id)) {
        this.createIslandMesh(isl, pal);
      }
      const vis = this.islandVisuals.get(isl.id)!;
      const age = Math.max(0, st.time - vis.spawnTime);
      // Crisp elastic pop-in extrusion!
      const t = Math.min(1, age / 0.34);
      const easeOutBack = 1 + 1.45 * Math.pow(t - 1, 3) + 0.45 * Math.pow(t - 1, 2);
      vis.group.scale.y = Math.max(0.02, easeOutBack);
      // Subtle celebratory emissive flash right after sealing
      vis.mat.emissiveIntensity = 0.48 + Math.max(0, 1 - age * 1.4) * (isl.overdrive ? 1.5 : 0.9);
    }

    // Remove stale islands on reset / endless stage advance
    for (const [id, vis] of this.islandVisuals) {
      if (!activeIds.has(id)) {
        this.islandsGroup.remove(vis.group);
        vis.group.traverse((o) => {
          if ((o as Mesh).geometry) (o as Mesh).geometry.dispose();
        });
        vis.mat.dispose();
        vis.rimMat.dispose();
        this.islandVisuals.delete(id);
      }
    }
  }

  private createIslandMesh(isl: SealedIsland, pal: ThemePalette): void {
    if (isl.polygon.length < 3) return;
    const shape = new Shape();
    // Shape is in XY, rotated -PI/2 around X -> (x, -z) maps cleanly to (x, z)!
    shape.moveTo(isl.polygon[0].x, -isl.polygon[0].z);
    for (let i = 1; i < isl.polygon.length; i++) {
      shape.lineTo(isl.polygon[i].x, -isl.polygon[i].z);
    }
    shape.closePath();

    const depth = 0.48 + Math.min(0.28, isl.coresCaptured * 0.08);
    const geom = new ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2,
      curveSegments: 1,
    });
    geom.rotateX(-Math.PI / 2);

    const mat = new MeshPhysicalMaterial({
      color: isl.overdrive ? pal.trailHot : pal.islandColor,
      emissive: isl.overdrive ? 0x664000 : pal.islandEmissive,
      emissiveIntensity: 0.55,
      roughness: 0.2,
      metalness: 0.35,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
      transparent: true,
      opacity: 0.92,
    });

    const mesh = new Mesh(geom, mat);
    mesh.position.y = 0.02;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    // Glowing crisp top border outline
    const rimPts = isl.polygon.map((p) => new Vector3(p.x, depth + 0.1, p.z));
    const rimGeom = new BufferGeometry().setFromPoints(rimPts);
    const rimMat = new LineBasicMaterial({
      color: isl.overdrive ? 0xffe47a : pal.islandRim,
      transparent: true,
      opacity: 0.95,
    });
    const rimLine = new LineLoop(rimGeom, rimMat);

    const group = new Group();
    group.add(mesh);
    group.add(rimLine);
    group.scale.y = 0.02;
    this.islandsGroup.add(group);

    this.islandVisuals.set(isl.id, {
      id: isl.id,
      group,
      spawnTime: isl.spawnTime,
      mat,
      rimMat,
    });
  }

  private syncCores(st: SimState): void {
    const pal = THEME_PALETTES[this.theme];
    const activeIds = new Set<number>();

    for (let i = 0; i < st.cores.length; i++) {
      const c = st.cores[i];
      activeIds.add(c.id);
      let vis = this.coreVisuals.get(c.id);
      if (!vis) {
        vis = this.createCoreVisual(c, pal);
        this.coreVisuals.set(c.id, vis);
      }

      const hoverY = 0.55 + Math.sin(c.pulsePhase) * 0.09;
      vis.group.position.set(c.x, hoverY, c.z);

      // Materializing warp-in animation vs live lethal animation
      if (c.spawnProtect > 0) {
        const prog = 1 - Math.min(1, c.spawnProtect / 1.25);
        vis.body.scale.setScalar(c.radius * (0.25 + prog * 0.75));
        vis.bodyMat.opacity = 0.28 + prog * 0.55;
        vis.bodyMat.transparent = true;
        vis.warpRing.visible = true;
        vis.warpRing.scale.setScalar(c.radius * (2.6 - prog * 1.6));
        vis.warpRing.position.y = -hoverY + 0.06;
        vis.warpMat.opacity = 0.85 * (1 - prog * 0.4);
      } else {
        const pulse = 1 + Math.sin(c.pulsePhase * 1.4) * 0.08 + c.hitFlash * 0.25;
        vis.body.scale.setScalar(c.radius * pulse);
        vis.bodyMat.opacity = 1.0;
        vis.bodyMat.transparent = false;
        vis.warpRing.visible = false;
      }

      // Spin / aim silhouette by core kind
      if (c.kind === 'seeker') {
        const heading = Math.atan2(c.vx, c.vz);
        vis.body.rotation.set(Math.PI * 0.5, heading, c.pulsePhase * 0.8);
      } else {
        vis.body.rotation.x = c.pulsePhase * 0.7;
        vis.body.rotation.y = c.pulsePhase * 1.1;
      }
      vis.ring.scale.setScalar(c.radius * 1.02);
      vis.ring.rotation.x = Math.PI * 0.5 + Math.sin(c.pulsePhase) * 0.35;
      vis.ring.rotation.y = c.pulsePhase * 0.9;
      vis.bodyMat.emissiveIntensity = 1.15 + c.hitFlash * 2.2;
    }

    for (const [id, vis] of this.coreVisuals) {
      if (!activeIds.has(id)) {
        this.coresGroup.remove(vis.group);
        vis.bodyMat.dispose();
        vis.ringMat.dispose();
        vis.warpMat.dispose();
        this.coreVisuals.delete(id);
      }
    }
  }

  private createCoreVisual(c: ThreatCore, pal: ThemePalette): CoreVisual {
    const colorHex =
      c.kind === 'seeker' ? pal.seeker : c.kind === 'splitter' ? pal.splitter : pal.orbiter;
    const geo =
      c.kind === 'seeker' ? this.geoSeeker : c.kind === 'splitter' ? this.geoSplitter : this.geoOrbiter;

    const bodyMat = new MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      metalness: 0.45,
    });
    const body = new Mesh(geo, bodyMat);
    body.castShadow = true;

    const ringMat = new MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.78,
    });
    const ring = new Mesh(this.geoCoreRing, ringMat);

    const warpMat = new MeshBasicMaterial({
      color: colorHex,
      side: DoubleSide,
      transparent: true,
      opacity: 0.8,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const warpRing = new Mesh(this.geoWarpRing, warpMat);
    warpRing.rotation.x = -Math.PI / 2;

    const group = new Group();
    group.add(body);
    group.add(ring);
    group.add(warpRing);
    this.coresGroup.add(group);

    return { group, body, ring, warpRing, bodyMat, ringMat, warpMat };
  }

  private syncTrail(st: SimState): void {
    const pts = st.trail;
    const count = pts.length;
    if (count < 2) {
      this.trailGeom.setDrawRange(0, 0);
      return;
    }

    // Check closest threat core to trail for diegetic danger glow (100% readable in mute!)
    let minCoreDist = Infinity;
    for (let c = 0; c < st.cores.length; c++) {
      const core = st.cores[c];
      if (core.spawnProtect > 0) continue;
      const step = Math.max(1, Math.floor(count / 24));
      for (let t = 0; t < count; t += step) {
        const d = Math.hypot(core.x - pts[t].x, core.z - pts[t].z) - core.radius;
        if (d < minCoreDist) minCoreDist = d;
      }
    }

    const pal = THEME_PALETTES[this.theme];
    const danger = Math.max(0, Math.min(1, 1 - minCoreDist / 2.6));
    const baseCol = new Color(st.overdriveTimer > 0 ? pal.trailHot : pal.trailBase);
    const dangerCol = new Color(pal.trailDanger);
    if (st.phase === 'snapped') {
      this.trailMat.color.copy(dangerCol);
    } else {
      this.trailMat.color.copy(baseCol).lerp(dangerCol, danger * 0.82);
    }

    const arr = this.trailPosAttr.array as Float32Array;
    const halfWBase = 0.095 + danger * 0.04;
    let outIdx = 0;
    const limit = Math.min(count, MAX_TRAIL_PTS - 1);

    for (let i = 0; i < limit; i++) {
      const cur = pts[i];
      const prev = i > 0 ? pts[i - 1] : cur;
      const next = i < limit - 1 ? pts[i + 1] : { x: st.cx, z: st.cz };
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      // Normal in XZ plane
      const nx = -tz;
      const nz = tx;
      // Slight taper at tail start, brighter/full near bar
      const taper = 0.65 + 0.45 * (i / Math.max(1, limit - 1));
      const hw = halfWBase * taper;

      arr[outIdx++] = cur.x - nx * hw;
      arr[outIdx++] = 0.16;
      arr[outIdx++] = cur.z - nz * hw;

      arr[outIdx++] = cur.x + nx * hw;
      arr[outIdx++] = 0.16;
      arr[outIdx++] = cur.z + nz * hw;
    }

    // Append live connection directly to bar center
    const last = pts[limit - 1];
    let tx = st.cx - last.x;
    let tz = st.cz - last.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const nx = -tz;
    const nz = tx;
    const hw = halfWBase * 1.15;
    arr[outIdx++] = st.cx - nx * hw;
    arr[outIdx++] = 0.16;
    arr[outIdx++] = st.cz - nz * hw;
    arr[outIdx++] = st.cx + nx * hw;
    arr[outIdx++] = 0.16;
    arr[outIdx++] = st.cz + nz * hw;

    // Build triangle strip order via index? Even simpler: use triangle strip draw mode?
    // Three.js Mesh expects indexed or triangle list; convert strip pairs cleanly to triangle list!
    // Wait: let's write triangle pairs directly below (6 verts per quad) using a dedicated index buffer!
    if (!this.trailGeom.index) {
      const maxQuads = MAX_TRAIL_PTS - 1;
      const indices = new Uint32Array(maxQuads * 6);
      for (let q = 0; q < maxQuads; q++) {
        const v = q * 2;
        const o = q * 6;
        indices[o] = v;
        indices[o + 1] = v + 1;
        indices[o + 2] = v + 2;
        indices[o + 3] = v + 1;
        indices[o + 4] = v + 3;
        indices[o + 5] = v + 2;
      }
      this.trailGeom.setIndex(new BufferAttribute(indices, 1));
    }

    this.trailPosAttr.needsUpdate = true;
    const quads = limit; // limit segments including live tip
    this.trailGeom.setDrawRange(0, quads * 6);
  }

  private handleEvents(events: SimEvent[]): void {
    const pal = THEME_PALETTES[this.theme];
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      switch (ev.type) {
        case 'pin_down': {
          const col = ev.pin === 'left' ? pal.leftPin : pal.rightPin;
          this.spawnShockRing(ev.x, ev.z, col, 1.85, 0.28);
          this.spawnBurst(ev.x, 0.15, ev.z, 7, col, 4.2, 0.65);
          break;
        }
        case 'brake':
          this.spawnShockRing(ev.x, ev.z, 0xffffff, 2.2, 0.26);
          this.spawnBurst(ev.x, 0.2, ev.z, 10, 0xffffff, 4.5, 0.6);
          break;
        case 'slingshot': {
          const col = ev.overdrive ? pal.trailHot : pal.trailBase;
          this.spawnShockRing(ev.x, ev.z, col, ev.overdrive ? 3.4 : 2.3, 0.36);
          this.spawnBurst(ev.x, 0.35, ev.z, ev.overdrive ? 20 : 10, col, ev.overdrive ? 9.5 : 6.2, 0.85);
          if (ev.overdrive) this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.18);
          break;
        }
        case 'loop_seal': {
          const col = ev.overdrive ? pal.trailHot : pal.islandRim;
          const kills = ev.coresKilled ?? 0;
          this.spawnShockRing(ev.x, ev.z, col, 4.2 + kills * 1.4, 0.55);
          this.spawnBurst(ev.x, 0.5, ev.z, 22 + kills * 18, col, 8.5 + kills * 2, 1.1);
          if (ev.corePositions) {
            for (const cp of ev.corePositions) {
              this.spawnBurst(cp.x, 0.6, cp.z, 28, pal.orbiter, 11.5, 1.25);
              this.spawnShockRing(cp.x, cp.z, pal.trailHot, 4.5, 0.5);
            }
          }
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.24 + kills * 0.18);
          this.shockEffect = Math.min(1, this.shockEffect + 0.25 + kills * 0.22);
          break;
        }
        case 'self_cut':
          this.spawnShockRing(ev.x, ev.z, pal.trailBase, 2.0, 0.28);
          this.spawnBurst(ev.x, 0.2, ev.z, 10, pal.trailBase, 5.2, 0.65);
          break;
        case 'core_deflect':
          this.spawnBurst(ev.x, 0.4, ev.z, 12, 0xfff0a0, 7.5, 0.75);
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.12);
          break;
        case 'wall_bounce':
          this.spawnBurst(ev.x, 0.3, ev.z, 8, pal.trailBase, 5.5, 0.6);
          break;
        case 'trail_snap':
          this.spawnShockRing(ev.x, ev.z, 0xff2244, 5.6, 0.65);
          this.spawnBurst(ev.x, 0.35, ev.z, 46, 0xff2244, 12.5, 1.25);
          this.shakeTrauma = 0.85;
          this.shockEffect = 0.95;
          break;
        case 'wave_clear':
        case 'stage_clear':
          this.spawnShockRing(0, 0, pal.trailHot, 14, 0.85);
          this.spawnBurst(ev.x, 0.6, ev.z, 40, pal.trailHot, 11, 1.2);
          this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.35);
          break;
      }
    }
  }

  private stepFX(dt: number): void {
    // Particles
    let anyDirty = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.tmpObj.position.set(0, -30, 0);
        this.tmpObj.scale.setScalar(0);
        this.tmpObj.updateMatrix();
        this.particleMesh.setMatrixAt(i, this.tmpObj.matrix);
        continue;
      }
      p.vy -= 16.5 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.1) {
        p.y = 0.1;
        p.vy = -p.vy * 0.45;
        p.vx *= 0.82;
        p.vz *= 0.82;
      }
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      const fade = 1 - p.age / p.life;
      this.tmpObj.position.set(p.x, p.y, p.z);
      this.tmpObj.rotation.set(p.rx, p.ry, 0);
      this.tmpObj.scale.setScalar(p.size * fade);
      this.tmpObj.updateMatrix();
      this.particleMesh.setMatrixAt(i, this.tmpObj.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyDirty) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }

    // Shockwave rings
    for (let i = 0; i < this.shockRings.length; i++) {
      const r = this.shockRings[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.life) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.life;
      const eased = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(0.3 + eased * r.maxScale);
      r.mat.opacity = (1 - t) * 0.85;
    }
  }

  private updateCompass(st: SimState): void {
    const pal = THEME_PALETTES[this.theme];
    this.compassGroup.position.set(st.cx, 0, st.cz);
    this.compassGroup.rotation.y = -st.angle;

    // Slam pistons down when anchored!
    const animatePin = (grp: Group, down: number, ring: Mesh) => {
      const plunger = grp.getObjectByName('plunger');
      const cap = grp.getObjectByName('cap');
      const drop = down * 0.38;
      if (plunger) plunger.position.y = 0.58 - drop;
      if (cap) cap.position.y = 0.92 - drop;
      const ringMat = ring.material as MeshBasicMaterial;
      ringMat.opacity = down * (0.72 + Math.sin(this.elapsed * 16) * 0.18);
      ring.scale.setScalar(0.95 + down * 0.32 + Math.sin(this.elapsed * 12) * 0.06);
    };
    animatePin(this.leftPinGroup, st.leftPinDown, this.leftAnchorRing);
    animatePin(this.rightPinGroup, st.rightPinDown, this.rightAnchorRing);

    // Core heat color shifts cyan -> blazing gold as slingshot charge builds
    const cBase = new Color(pal.trailBase);
    const cHot = new Color(pal.trailHot);
    const heat = Math.max(st.charge, st.overdriveTimer > 0 ? 1 : 0);
    this.coreOrbMat.color.copy(cBase).lerp(cHot, heat);
    this.coreOrbMat.emissive.copy(this.coreOrbMat.color);
    this.coreOrbMat.emissiveIntensity = 1.1 + heat * 2.2;
    this.coreOrbMesh.scale.setScalar(1 + heat * 0.28);

    // Overdrive halo ripple
    if (st.overdriveTimer > 0) {
      const k = st.overdriveTimer / 0.65;
      this.overdriveHaloMat.opacity = k * 0.65;
      this.overdriveHalo.scale.setScalar(1 + (1 - k) * 0.3);
    } else {
      this.overdriveHaloMat.opacity = 0;
    }

    // Snap-point crimson marker
    if (st.breakPoint && (st.phase === 'snapped' || st.phase === 'finished')) {
      this.snapMarker.visible = true;
      this.snapMarker.position.set(st.breakPoint.x, 0.26, st.breakPoint.z);
      const pulse = 1 + Math.sin(this.elapsed * 26) * 0.22;
      this.snapMarker.scale.setScalar(pulse);
      this.snapMarkerMat.opacity = 0.92;
    } else {
      this.snapMarker.visible = false;
    }
  }

  private updatePerimeterTimer(st: SimState): void {
    const pal = THEME_PALETTES[this.theme];
    const total = st.mode === 'classic' ? 180 : st.mode === 'blitz' ? 90 : 0;
    const frac =
      total > 0
        ? Math.max(0.001, st.timeRemaining / total)
        : Math.max(0.05, Math.min(1, st.sealedPct / 62));

    const isUrgent = total > 0 && st.timeRemaining <= 15;
    this.timerMat.color.setHex(isUrgent ? pal.timerUrgent : pal.timerNormal);

    // Top & bottom scale along X; left & right scale along Z
    this.timerBars[0].scale.x = frac;
    this.timerBars[1].scale.x = frac;
    this.timerBars[2].scale.z = frac;
    this.timerBars[3].scale.z = frac;
  }

  private updateCamera(st: SimState, dt: number, isTitle: boolean): void {
    const targetPos = new Vector3();
    const targetLook = new Vector3();

    if (isTitle) {
      // Elegant orbiting architectural showcase on Title lobby!
      const orbit = this.elapsed * 0.22;
      targetPos.set(Math.sin(orbit) * 16.5, 19.5, Math.cos(orbit) * 16.5);
      targetLook.set(0, 0, 0);
    } else if (this.cameraMode === 'topdown') {
      targetPos.set(st.cx * 0.08, 29.5, 1.4 + st.cz * 0.08);
      targetLook.set(st.cx * 0.08, 0, st.cz * 0.08);
    } else if (this.cameraMode === 'dynamic') {
      targetPos.set(st.cx * 0.55 + st.vx * 0.12, 14.5, st.cz * 0.55 + 12.6 + st.vz * 0.12);
      targetLook.set(st.cx * 0.52, 0.2, st.cz * 0.52);
    } else {
      // Tactical (default): crisp, full-arena readability + subtle velocity parallax!
      targetPos.set(st.cx * 0.16, 22.0, 14.6 + st.cz * 0.12);
      targetLook.set(st.cx * 0.12, 0, st.cz * 0.12);
    }

    const lerp = 1 - Math.exp(-7.5 * dt);
    this.camPos.lerp(targetPos, lerp);
    this.camLook.lerp(targetLook, lerp);

    // Trauma micro-shake
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.4);
    this.shockEffect = Math.max(0, this.shockEffect - dt * 3.1);
    const shake = this.shakeTrauma * this.shakeTrauma * 0.65;
    const sx = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0.001 ? (Math.random() - 0.5) * shake * 0.5 : 0;
    const sz = shake > 0.001 ? (Math.random() - 0.5) * shake : 0;

    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z + sz);
    this.camera.lookAt(this.camLook);
    this.postPass.uniforms.uShock.value = this.shockEffect;
  }

  render(st: SimState, dt: number, isTitle: boolean, ghost: GhostPose | null): void {
    this.elapsed += dt;
    this.handleEvents(st.events);
    this.syncIslands(st);
    this.syncCores(st);
    this.syncTrail(st);
    this.updateCompass(st);
    this.updatePerimeterTimer(st);
    this.stepFX(dt);

    if (ghost && ghost.active && !isTitle) {
      this.ghostGroup.visible = true;
      this.ghostGroup.position.set(ghost.cx, 0.06, ghost.cz);
      this.ghostGroup.rotation.y = -ghost.angle;
    } else {
      this.ghostGroup.visible = false;
    }

    this.updateCamera(st, dt, isTitle);
    this.composer.render();
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  };

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.clearWorld();
    this.renderer.dispose();
  }
}
