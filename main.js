import * as THREE from './vendor/three.module.js';
import { generateMaze, findPath, moveWithCollisions, moveWithCornerAssist } from './maze-core.js';

const CELL_SIZE = 2.2;
const WALL_HEIGHT = 1.55;
const PLAYER_SPEED = 2.8;
const ENEMY_SPEED = 0.48;
const SEED = 20261220;
const ENEMY_TYPES = ['creeper', 'spider', 'skeleton', 'zombie'];
const LEVELS = [
  {
    location: 'OVERWORLD', type: 'braided', size: 21, coinCount: 18, enemyCount: 4, enemySpeed: ENEMY_SPEED, exitColor: 0x66f6ff,
    theme: {
      floorA: ['#f6d88a', '#fff1b8'], floorB: ['#e9c36f', '#f9dfa0'], ground: ['#1d2a24', '#2b3a2d'],
      bushDark: ['#1f5a35', '#2f7d3a'], bush: ['#2f8f3f', '#55b84e'], bushLight: ['#55b84e', '#83d65e'],
      background: 0x10252a,
    },
  },
  {
    location: 'NETHER', type: 'labyrinth', size: 25, coinCount: 24, enemyCount: 6, enemySpeed: 0.62, exitColor: 0xff7f50,
    theme: {
      floorA: ['#d98b72', '#f0b08e'], floorB: ['#c97562', '#e39a78'], ground: ['#2b1820', '#3b2230'],
      bushDark: ['#4b2835', '#6b3945'], bush: ['#8f4445', '#bd6254'], bushLight: ['#bd6254', '#e58a62'],
      background: 0x2a1018,
    },
  },
  {
    location: 'END', type: 'open', size: 27, coinCount: 28, enemyCount: 8, enemySpeed: 0.68, exitColor: 0xc4b5fd,
    theme: {
      floorA: ['#dce8f5', '#f4f7ff'], floorB: ['#c6d6ea', '#e4edf8'], ground: ['#1b2438', '#2b3550'],
      bushDark: ['#3c3558', '#554b78'], bush: ['#625a91', '#8276b0'], bushLight: ['#9288bd', '#b8a9d4'],
      background: 0x141b2d,
    },
  },
  {
    location: 'CAVES', type: 'classic', size: 29, coinCount: 32, enemyCount: 10, enemySpeed: 0.74, exitColor: 0x7dd3fc,
    theme: {
      floorA: ['#b8c9b0', '#d9e4c8'], floorB: ['#9fb59f', '#c2d2b5'], ground: ['#17272a', '#243b3a'],
      bushDark: ['#24443f', '#35625a'], bush: ['#3f7565', '#5b9980'], bushLight: ['#79a98c', '#a5c5a0'],
      background: 0x101f24,
    },
  },
  {
    location: 'DESERT', type: 'braided', size: 31, coinCount: 36, enemyCount: 12, enemySpeed: 0.8, exitColor: 0xffd166,
    theme: {
      floorA: ['#e7c98f', '#f7e2b0'], floorB: ['#d6b37a', '#edd09a'], ground: ['#3a2930', '#51353a'],
      bushDark: ['#6b4b3a', '#8a6247'], bush: ['#4f8a70', '#6fa584'], bushLight: ['#91b78a', '#b9d29a'],
      background: 0x2b1d28,
    },
  },
  {
    location: 'FROZEN', type: 'labyrinth', size: 33, coinCount: 40, enemyCount: 14, enemySpeed: 0.86, exitColor: 0xa5f3fc,
    theme: {
      floorA: ['#b8e0d8', '#e0f5ef'], floorB: ['#9ccdc5', '#c9e9e2'], ground: ['#101d2b', '#1b3040'],
      bushDark: ['#1f3547', '#31536a'], bush: ['#315f78', '#4c8295'], bushLight: ['#66a3a0', '#96c9b8'],
      background: 0x0b1420,
    },
  },
];
const $ = (id) => document.getElementById(id);
const ui = {
  scene: $('scene'), loading: $('loading'), coinCount: $('coin-count'), timer: $('timer'),
  pauseButton: $('pause-button'), pauseScreen: $('pause-screen'), winScreen: $('win-screen'),
  resumeButton: $('resume-button'), pauseRestart: $('pause-restart-button'),
  winRestart: $('win-restart-button'), finalCoins: $('final-coins'), finalTime: $('final-time'),
  levelLabel: $('level-label'), missionTitle: $('mission-title'),
  levelButtons: [...document.querySelectorAll('.level-button')],
  winEyebrow: $('win-eyebrow'), winTitle: $('win-title'), winMessage: $('win-message'),
  toast: $('toast'),
};

let scene;
let camera;
let renderer;
let levelGroup;
let maze;
let levelIndex = 0;
let floorCells = [];
let player;
let enemies = [];
let coins = [];
let exit = null;
let exitOpen = false;
const effects = [];
let materials = {};
let coinGeometry;
let coinRimGeometry;
let bushGeometry;
let bushSmallGeometry;
let effectRingGeometry;
let effectParticleGeometry;
let keys = new Set();
let elapsed = 0;
let lastFrame = 0;
let paused = false;
let won = false;
let toastTimeout;
let random = createRandom(SEED);
const textureRandom = createRandom(99);
const geometryCache = new Map();

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function makeTexture(draw, size = 16) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  draw(context, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function blockTexture(base, fleck, kind = 'stone') {
  return makeTexture((context, size) => {
    context.fillStyle = base;
    context.fillRect(0, 0, size, size);
    for (let i = 0; i < 48; i += 1) {
      const x = Math.floor(textureRandom() * size);
      const y = Math.floor(textureRandom() * size);
      context.fillStyle = textureRandom() > 0.45 ? fleck : 'rgba(0,0,0,0.16)';
      context.fillRect(x, y, 1 + Math.floor(textureRandom() * 3), 1 + Math.floor(textureRandom() * 2));
    }
    if (kind === 'grass') {
      context.fillStyle = 'rgba(190,220,115,0.22)';
      for (let i = 0; i < 12; i += 1) context.fillRect(Math.floor(textureRandom() * size), Math.floor(textureRandom() * size), 1, 2);
    }
    context.strokeStyle = 'rgba(0,0,0,0.25)';
    context.lineWidth = 1;
    context.strokeRect(0.5, 0.5, size - 1, size - 1);
  });
}

function faceTexture(kind) {
  const skins = { steve: '#d89b6a', creeper: '#35f05a', zombie: '#9be15d', skeleton: '#f4f7ff' };
  return makeTexture((context, size) => {
    const rect = (color, x, y, width = 1, height = 1) => {
      context.fillStyle = color;
      context.fillRect(x, y, width, height);
    };
    rect(skins[kind], 0, 0, size, size);
    for (let i = 0; i < 18; i += 1) {
      rect('rgba(0,0,0,0.08)', Math.floor(textureRandom() * size), Math.floor(textureRandom() * size));
    }
    if (kind === 'steve') {
      rect('#f4f1df', 3, 5, 3, 2); rect('#f4f1df', 10, 5, 3, 2);
      rect('#315b88', 4, 5, 1, 2); rect('#315b88', 11, 5, 1, 2);
      rect('#8e5e47', 7, 7, 2, 3); rect('#694438', 5, 12, 6, 1);
    } else if (kind === 'creeper') {
      rect('#102b1c', 3, 4, 3, 3); rect('#102b1c', 10, 4, 3, 3);
      rect('#102b1c', 6, 8, 4, 2); rect('#102b1c', 5, 10, 2, 3);
      rect('#102b1c', 9, 10, 2, 3); rect('#102b1c', 7, 12, 2, 2);
    } else if (kind === 'zombie') {
      rect('#17251d', 3, 5, 3, 2); rect('#17251d', 10, 5, 3, 2);
      rect('#42633d', 7, 8, 2, 2); rect('#24351f', 5, 12, 6, 1);
      rect('#a5c47b', 4, 4, 1, 1); rect('#a5c47b', 11, 4, 1, 1);
    } else {
      rect('#27332e', 3, 4, 4, 4); rect('#27332e', 9, 4, 4, 4);
      rect('#27332e', 7, 9, 2, 2); rect('#27332e', 4, 12, 8, 1);
      rect('#f0f0df', 5, 12, 1, 2); rect('#f0f0df', 8, 12, 1, 2); rect('#f0f0df', 11, 12, 1, 2);
    }
  });
}

function standard(color = 0xffffff, map = null) {
  return new THREE.MeshStandardMaterial({ color, map, roughness: 0.86, metalness: 0 });
}

function character(color = 0xffffff, map = null) {
  const material = standard(color, map);
  material.emissive.set(map ? 0x222222 : color);
  material.emissiveIntensity = map ? 0.12 : 0.24;
  material.roughness = 0.65;
  return material;
}

function createMaterials() {
  const floorATexture = blockTexture('#f6d88a', '#fff1b8');
  const floorBTexture = blockTexture('#e9c36f', '#f9dfa0');
  const ground = blockTexture('#1d2a24', '#2b3a2d');
  ground.wrapS = THREE.RepeatWrapping;
  ground.wrapT = THREE.RepeatWrapping;
  ground.repeat.set(28, 28);
  materials = {
    floorA: new THREE.MeshBasicMaterial({ map: floorATexture }),
    floorB: new THREE.MeshBasicMaterial({ map: floorBTexture }),
    ground: standard(0xffffff, ground),
    bushDark: standard(0xffffff, blockTexture('#1f5a35', '#2f7d3a')),
    bush: standard(0xffffff, blockTexture('#2f8f3f', '#55b84e')),
    bushLight: standard(0xffffff, blockTexture('#55b84e', '#83d65e')),
    coin: new THREE.MeshStandardMaterial({ color: 0xffe600, emissive: 0xffa000, emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.25, toneMapped: false }),
    coinRim: new THREE.MeshStandardMaterial({ color: 0x5a3200, emissive: 0x2b1700, emissiveIntensity: 0.25, roughness: 0.4, metalness: 0.15, toneMapped: false }),
  };
  coinGeometry = new THREE.CylinderGeometry(0.32, 0.32, 0.09, 16);
  coinRimGeometry = new THREE.TorusGeometry(0.36, 0.045, 6, 16);
  bushGeometry = new THREE.IcosahedronGeometry(0.72, 0);
  bushSmallGeometry = new THREE.IcosahedronGeometry(0.5, 0);
  effectRingGeometry = new THREE.RingGeometry(0.16, 0.28, 24);
  effectParticleGeometry = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  for (const material of [materials.bushDark, materials.bush, materials.bushLight]) material.flatShading = true;
}

function setThemeTexture(material, colors, repeat = false) {
  const [base, fleck] = colors;
  const texture = blockTexture(base, fleck);
  if (repeat) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(28, 28);
  }
  const previous = material.map;
  material.map = texture;
  material.color.set(0xffffff);
  material.needsUpdate = true;
  previous?.dispose();
}

function applyLevelTheme(config) {
  setThemeTexture(materials.floorA, config.theme.floorA);
  setThemeTexture(materials.floorB, config.theme.floorB);
  setThemeTexture(materials.ground, config.theme.ground, true);
  setThemeTexture(materials.bushDark, config.theme.bushDark);
  setThemeTexture(materials.bush, config.theme.bush);
  setThemeTexture(materials.bushLight, config.theme.bushLight);
  scene.background.set(config.theme.background);
  scene.fog.color.set(config.theme.background);
}

function boxGeometry(width, height, depth) {
  const key = `${width}:${height}:${depth}`;
  if (!geometryCache.has(key)) geometryCache.set(key, new THREE.BoxGeometry(width, height, depth));
  return geometryCache.get(key);
}

function addBox(parent, width, height, depth, material, x, y, z) {
  const mesh = new THREE.Mesh(boxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createHumanoid(type) {
  const group = new THREE.Group();
  const configs = {
    steve: { skin: 0xd89b6a, shirt: 0x00c8ff, pants: 0x2447ff },
    skeleton: { skin: 0xf4f7ff, shirt: 0xf4f7ff, pants: 0x9fb4d8 },
    zombie: { skin: 0x9be15d, shirt: 0x7c3cff, pants: 0x1f2d4d },
  };
  const config = configs[type];
  const skin = character(config.skin);
  const shirt = character(config.shirt);
  const pants = character(config.pants);
  const face = character(0xffffff, faceTexture(type));
  const headMaterials = [skin, skin, skin, skin, face, skin];
  addBox(group, 0.62, 0.62, 0.62, headMaterials, 0, 1.65, 0);
  addBox(group, 0.62, 0.72, 0.34, shirt, 0, 0.95, 0);
  const armMaterial = type === 'steve' || type === 'zombie' ? skin : shirt;
  const leftArm = addBox(group, 0.18, 0.72, 0.22, armMaterial, -0.43, 0.95, 0);
  const rightArm = addBox(group, 0.18, 0.72, 0.22, armMaterial, 0.43, 0.95, 0);
  const leftLeg = addBox(group, 0.24, 0.65, 0.28, pants, -0.16, 0.3, 0);
  const rightLeg = addBox(group, 0.24, 0.65, 0.28, pants, 0.16, 0.3, 0);
  if (type === 'zombie') {
    leftArm.rotation.x = Math.PI / 2;
    rightArm.rotation.x = Math.PI / 2;
    leftArm.position.z = 0.3;
    rightArm.position.z = 0.3;
  }
  if (type === 'skeleton') {
    const ribMaterial = character(0x26354a);
    for (let i = 0; i < 3; i += 1) addBox(group, 0.48, 0.055, 0.035, ribMaterial, 0, 1.15 - i * 0.15, 0.19);
  }
  leftArm.userData.baseX = leftArm.rotation.x;
  rightArm.userData.baseX = rightArm.rotation.x;
  group.userData.parts = { leftArm, rightArm, leftLeg, rightLeg };
  return group;
}

function createCreeper() {
  const group = new THREE.Group();
  const green = character(0x35f05a);
  const darkGreen = character(0x087a32);
  const face = character(0xffffff, faceTexture('creeper'));
  addBox(group, 0.68, 0.78, 0.42, green, 0, 0.88, 0);
  addBox(group, 0.68, 0.68, 0.68, [green, green, green, green, face, green], 0, 1.58, 0);
  const legs = [];
  for (const x of [-0.2, 0.2]) {
    for (const z of [-0.17, 0.17]) legs.push(addBox(group, 0.22, 0.58, 0.24, darkGreen, x, 0.29, z));
  }
  group.userData.parts = { legs };
  return group;
}

function createSpider() {
  const group = new THREE.Group();
  const body = character(0x8c4b32);
  const dark = character(0x291a2e);
  const face = character(0xffffff, faceTexture('zombie'));
  addBox(group, 0.72, 0.32, 0.78, body, 0, 0.38, 0);
  addBox(group, 0.44, 0.28, 0.42, [body, body, body, body, face, body], 0, 0.42, 0.48);
  const spiderLegs = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i += 1) {
      const leg = addBox(group, 0.12, 0.12, 0.72, dark, side * 0.48, 0.25, (i - 1.5) * 0.22);
      leg.rotation.y = side * (0.45 + i * 0.12);
      leg.userData.baseRotation = leg.rotation.y;
      spiderLegs.push(leg);
    }
  }
  group.userData.parts = { spiderLegs };
  return group;
}

function createModel(type) {
  if (type === 'creeper') return createCreeper();
  if (type === 'spider') return createSpider();
  return createHumanoid(type);
}

function cellToWorld(x, y) {
  const center = (maze.size - 1) / 2;
  return { x: (x - center) * CELL_SIZE, z: (y - center) * CELL_SIZE };
}

function syncActor(actor) {
  const position = cellToWorld(actor.x, actor.y);
  actor.group.position.x = position.x;
  actor.group.position.z = position.z;
}

function createActor(type, cell, radius, id) {
  const group = createModel(type);
  const isPlayer = type === 'steve';
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(radius * CELL_SIZE * 0.9, radius * CELL_SIZE * 1.18, 24),
    new THREE.MeshBasicMaterial({
      color: isPlayer ? 0x00e5ff : 0xff4040,
      transparent: true, opacity: isPlayer ? 0.9 : 0.8,
      side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  group.add(ring);
  if (isPlayer) {
    const glow = new THREE.Mesh(
      new THREE.RingGeometry(radius * CELL_SIZE * 1.15, radius * CELL_SIZE * 1.65, 32),
      new THREE.MeshBasicMaterial({
        color: 0x66f6ff, transparent: true, opacity: 0.22,
        side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.035;
    group.add(glow);
    const light = new THREE.PointLight(0x66f6ff, 1.1, 4.5, 2);
    light.position.y = 1.1;
    group.add(light);
  }
  levelGroup.add(group);
  const actor = {
    id, type, x: cell.x, y: cell.y, radius, group, path: [], wait: 0, walkPhase: 0,
    health: 3, fightCooldown: 0, respawnTimer: 0, defeated: false,
  };
  syncActor(actor);
  return actor;
}

function createBushes(cells) {
  if (!cells.length) return;
  const baseGeometry = boxGeometry(CELL_SIZE * 0.94, 0.35, CELL_SIZE * 0.94);
  const base = new THREE.InstancedMesh(baseGeometry, materials.bushDark, cells.length);
  const crown = new THREE.InstancedMesh(bushGeometry, materials.bush, cells.length);
  const side = new THREE.InstancedMesh(bushSmallGeometry, materials.bushLight, cells.length);
  const dummy = new THREE.Object3D();
  cells.forEach(({ x, y, position }, index) => {
    const variant = (x * 17 + y * 31) % 4;
    dummy.position.set(position.x, 0.18, position.z);
    dummy.rotation.set(0, variant * 0.35, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    base.setMatrixAt(index, dummy.matrix);

    dummy.position.set(position.x, 0.72, position.z);
    dummy.rotation.set(0, variant * 0.5, 0);
    dummy.scale.set(1.05, 0.9 + variant * 0.04, 1.05);
    dummy.updateMatrix();
    crown.setMatrixAt(index, dummy.matrix);

    dummy.position.set(
      position.x + (variant % 2 ? 0.42 : -0.42),
      0.58,
      position.z + (variant % 2 ? -0.25 : 0.25),
    );
    dummy.rotation.set(0, variant * 0.7, 0);
    dummy.scale.set(0.9, 0.8, 0.9);
    dummy.updateMatrix();
    side.setMatrixAt(index, dummy.matrix);
  });
  for (const mesh of [base, crown, side]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    levelGroup.add(mesh);
  }
}

function createFloorAndWalls() {
  const floorGeometry = boxGeometry(CELL_SIZE * 0.96, 0.12, CELL_SIZE * 0.96);
  const bushCells = [];
  for (let y = 0; y < maze.size; y += 1) {
    for (let x = 0; x < maze.size; x += 1) {
      const position = cellToWorld(x, y);
      if (maze.grid[y][x] === 0) {
        const floor = new THREE.Mesh(floorGeometry, (x + y) % 2 ? materials.floorA : materials.floorB);
        floor.position.set(position.x, -0.06, position.z);
        floor.receiveShadow = true;
        levelGroup.add(floor);
      } else {
        bushCells.push({ x, y, position });
      }
    }
  }
  createBushes(bushCells);
}

function createCoins() {
  const targetCount = LEVELS[levelIndex].coinCount;
  const candidates = shuffle(floorCells.filter((cell) => Math.hypot(cell.x - maze.start.x, cell.y - maze.start.y) > 2));
  const selected = [];
  for (const cell of candidates) {
    if (selected.length >= targetCount) break;
    if (selected.every((other) => Math.hypot(cell.x - other.x, cell.y - other.y) >= 2.4)) selected.push(cell);
  }
  for (const cell of candidates) {
    if (selected.length >= targetCount) break;
    if (!selected.includes(cell)) selected.push(cell);
  }
  coins = selected.map((cell) => {
    const group = new THREE.Group();
    const disc = new THREE.Mesh(coinGeometry, materials.coin);
    disc.rotation.x = Math.PI / 2;
    disc.castShadow = true;
    const rim = new THREE.Mesh(coinRimGeometry, materials.coinRim);
    group.add(disc, rim);
    const position = cellToWorld(cell.x, cell.y);
    group.position.set(position.x, 0.55, position.z);
    group.rotation.y = (random() - 0.5) * 0.5;
    levelGroup.add(group);
    return { x: cell.x, y: cell.y, group, collected: false, phase: random() * Math.PI * 2 };
  });
}

function chooseSpawns(count) {
  const candidates = shuffle(floorCells.filter((cell) => Math.hypot(cell.x - maze.start.x, cell.y - maze.start.y) > 5));
  const chosen = [];
  for (const cell of candidates) {
    if (chosen.every((other) => Math.hypot(cell.x - other.x, cell.y - other.y) >= 4)) chosen.push(cell);
    if (chosen.length === count) break;
  }
  for (const cell of candidates) {
    if (chosen.length === count) break;
    if (!chosen.includes(cell)) chosen.push(cell);
  }
  return chosen;
}

function createExit() {
  const position = cellToWorld(maze.goal.x, maze.goal.y);
  const color = LEVELS[levelIndex].exitColor;
  const group = new THREE.Group();
  group.position.set(position.x, 0, position.z);
  const ringMaterial = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
    depthWrite: false, toneMapped: false,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.08, 8, 24), ringMaterial);
  ring.position.y = 1;
  group.add(ring);
  const disk = new THREE.Mesh(
    new THREE.CircleGeometry(0.54, 24),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.18, side: THREE.DoubleSide,
      depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
    }),
  );
  disk.position.y = 1;
  group.add(disk);
  const floorRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.78, 24), ringMaterial);
  floorRing.rotation.x = -Math.PI / 2;
  floorRing.position.y = 0.04;
  group.add(floorRing);
  const light = new THREE.PointLight(color, 1.2, 4, 2);
  light.position.y = 1;
  group.add(light);
  group.visible = false;
  levelGroup.add(group);
  exit = { x: maze.goal.x, y: maze.goal.y, group, ring, disk };
}

function selectLevel(index) {
  if (!Number.isInteger(index) || index < 0 || index >= LEVELS.length) return;
  levelIndex = index;
  resetLevel();
}

function resetLevel() {
  if (levelGroup) scene.remove(levelGroup);
  clearEffects();
  const config = LEVELS[levelIndex];
  const levelSeed = SEED + levelIndex * 101;
  random = createRandom(levelSeed);
  maze = generateMaze(config.size, levelSeed, config.type);
  applyLevelTheme(config);
  floorCells = [];
  for (let y = 0; y < maze.size; y += 1) {
    for (let x = 0; x < maze.size; x += 1) if (maze.grid[y][x] === 0) floorCells.push({ x, y });
  }
  levelGroup = new THREE.Group();
  scene.add(levelGroup);
  createFloorAndWalls();
  createCoins();
  exitOpen = false;
  createExit();
  player = createActor('steve', maze.start, 0.28, 'steve');
  const spawns = chooseSpawns(config.enemyCount);
  enemies = Array.from({ length: config.enemyCount }, (_, index) => {
    const type = ENEMY_TYPES[index % ENEMY_TYPES.length];
    return createActor(type, spawns[index], type === 'spider' ? 0.34 : 0.3, `${type}-${index}`);
  });
  elapsed = 0;
  paused = false;
  won = false;
  keys.clear();
  ui.pauseScreen.classList.add('hidden');
  ui.winScreen.classList.add('hidden');
  ui.pauseButton.textContent = 'PAUSE';
  ui.levelLabel.textContent = `${config.location} / LEVEL 0${levelIndex + 1}`;
  for (const button of ui.levelButtons) {
    const active = Number(button.dataset.level) === levelIndex;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
  ui.missionTitle.textContent = 'Соберите все монеты';
  document.title = `Minecraft Maze // Level 0${levelIndex + 1}`;
  updateHUD();
  fitCamera();
  showToast(`Лабиринт: ${config.type}. Светлые клетки — путь, кусты — стена.`, 2800);
}

function initScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x10252a);
  scene.fog = new THREE.Fog(0x10252a, 55, 110);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  ui.scene.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xd9f2ff, 0x26351f, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1d0, 2.1);
  sun.position.set(-18, 32, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -35;
  sun.shadow.camera.right = 35;
  sun.shadow.camera.top = 35;
  sun.shadow.camera.bottom = -35;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 100;
  sun.shadow.bias = -0.0004;
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), materials.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.14;
  ground.receiveShadow = true;
  scene.add(ground);
}

function fitCamera() {
  const aspect = window.innerWidth / window.innerHeight;
  camera.position.set(0, 34, 24);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const half = maze.size * CELL_SIZE / 2;
  const corners = [];
  for (const x of [-half, half]) {
    for (const y of [0, WALL_HEIGHT]) {
      for (const z of [-half, half]) corners.push(new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse));
    }
  }
  const minX = Math.min(...corners.map((point) => point.x));
  const maxX = Math.max(...corners.map((point) => point.x));
  const minY = Math.min(...corners.map((point) => point.y));
  const maxY = Math.max(...corners.map((point) => point.y));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const viewHeight = Math.max((maxY - minY) * 1.14, (maxX - minX) * 1.14 / aspect);
  camera.left = centerX - viewHeight * aspect / 2;
  camera.right = centerX + viewHeight * aspect / 2;
  camera.top = centerY + viewHeight / 2;
  camera.bottom = centerY - viewHeight / 2;
  camera.updateProjectionMatrix();
}

function onResize() {
  renderer.setSize(window.innerWidth, window.innerHeight);
  fitCamera();
}

function animateActor(actor, dt, moving) {
  actor.walkPhase += dt * (moving ? 9 : 2);
  const parts = actor.group.userData.parts || {};
  const swing = moving ? Math.sin(actor.walkPhase) * 0.35 : 0;
  if (parts.leftLeg) parts.leftLeg.rotation.x = swing;
  if (parts.rightLeg) parts.rightLeg.rotation.x = -swing;
  if (parts.leftArm) parts.leftArm.rotation.x = (parts.leftArm.userData.baseX || 0) - swing * 0.55;
  if (parts.rightArm) parts.rightArm.rotation.x = (parts.rightArm.userData.baseX || 0) + swing * 0.55;
  if (parts.legs) parts.legs.forEach((leg, index) => { leg.rotation.x = moving ? Math.sin(actor.walkPhase + index) * 0.22 : 0; });
  if (parts.spiderLegs) parts.spiderLegs.forEach((leg, index) => {
    leg.rotation.y = leg.userData.baseRotation + (moving ? Math.sin(actor.walkPhase + index) * 0.16 : 0);
  });
  actor.group.position.y = moving ? Math.abs(Math.sin(actor.walkPhase * 2)) * 0.035 : 0;
}

function updatePlayer(dt) {
  let x = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  let y = Number(keys.has('KeyS') || keys.has('ArrowDown')) - Number(keys.has('KeyW') || keys.has('ArrowUp'));
  const moving = x !== 0 || y !== 0;
  if (moving) {
    const length = Math.hypot(x, y);
    x /= length;
    y /= length;
    moveWithCornerAssist(maze.grid, player, x * PLAYER_SPEED * dt, y * PLAYER_SPEED * dt);
    player.group.rotation.y = Math.atan2(x, y);
  }
  animateActor(player, dt, moving);
  syncActor(player);
}

function chooseEnemyPath(enemy) {
  const current = { x: Math.round(enemy.x), y: Math.round(enemy.y) };
  const otherBots = enemies.filter((other) => other !== enemy && !other.defeated);
  const nearestBot = otherBots.sort((a, b) => (
    Math.hypot(a.x - enemy.x, a.y - enemy.y) - Math.hypot(b.x - enemy.x, b.y - enemy.y)
  ))[0];
  if (nearestBot && random() < 0.65) {
    const target = { x: Math.round(nearestBot.x), y: Math.round(nearestBot.y) };
    const path = findPath(maze.grid, current, target);
    if (path.length > 1) {
      enemy.path = path.slice(1);
      return;
    }
  }
  const candidates = shuffle(floorCells.filter((cell) => (
    Math.hypot(cell.x - current.x, cell.y - current.y) > 4
    && Math.hypot(cell.x - player.x, cell.y - player.y) > 3
  )));
  for (const target of candidates.slice(0, 40)) {
    const path = findPath(maze.grid, current, target);
    if (path.length > 1) {
      enemy.path = path.slice(1);
      return;
    }
  }
  enemy.wait = 0.6;
}

function defeatEnemy(enemy) {
  enemy.defeated = true;
  enemy.respawnTimer = 3;
  enemy.path = [];
  enemy.group.visible = false;
}

function respawnEnemy(enemy) {
  const candidates = floorCells.filter((cell) => (
    Math.hypot(cell.x - player.x, cell.y - player.y) > 4
    && enemies.every((other) => other === enemy || other.defeated || Math.hypot(cell.x - other.x, cell.y - other.y) > 2)
  ));
  const cell = candidates[Math.floor(random() * candidates.length)] || floorCells[Math.floor(random() * floorCells.length)];
  enemy.x = cell.x;
  enemy.y = cell.y;
  enemy.health = 3;
  enemy.fightCooldown = 1;
  enemy.respawnTimer = 0;
  enemy.defeated = false;
  enemy.path = [];
  enemy.wait = 0;
  enemy.group.visible = true;
  syncActor(enemy);
  enemy.group.position.y = 0;
}

function updateBotFights() {
  for (let i = 0; i < enemies.length; i += 1) {
    const a = enemies[i];
    if (a.defeated || a.fightCooldown > 0) continue;
    for (let j = i + 1; j < enemies.length; j += 1) {
      if (a.defeated) break;
      const b = enemies[j];
      if (b.defeated || b.fightCooldown > 0) continue;
      if (Math.hypot(a.x - b.x, a.y - b.y) >= 0.72) continue;
      a.fightCooldown = 1.8;
      b.fightCooldown = 1.8;
      a.health -= 1;
      b.health -= 1;
      const position = a.group.position.clone().add(b.group.position).multiplyScalar(0.5);
      position.y = 0.9;
      spawnEffect(position, 0xff6b4a);
      if (a.health <= 0) defeatEnemy(a);
      if (b.health <= 0) defeatEnemy(b);
    }
  }
}

function updateEnemies(dt) {
  const enemySpeed = LEVELS[levelIndex].enemySpeed;
  for (const enemy of enemies) {
    if (enemy.defeated) {
      enemy.respawnTimer -= dt;
      if (enemy.respawnTimer <= 0) respawnEnemy(enemy);
      continue;
    }
    enemy.fightCooldown = Math.max(0, enemy.fightCooldown - dt);
    if (enemy.wait > 0) {
      enemy.wait -= dt;
      animateActor(enemy, dt, false);
      syncActor(enemy);
      continue;
    }
    if (!enemy.path.length) chooseEnemyPath(enemy);
    const target = enemy.path[0];
    if (!target) {
      animateActor(enemy, dt, false);
      syncActor(enemy);
      continue;
    }
    const dx = target.x - enemy.x;
    const dy = target.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.08) {
      enemy.path.shift();
      continue;
    }
    const step = Math.min(distance, enemySpeed * dt);
    const moved = moveWithCollisions(maze.grid, enemy, dx / distance * step, dy / distance * step);
    if (!moved) {
      enemy.path = [];
      enemy.wait = 0.35 + random() * 0.35;
    } else {
      enemy.group.rotation.y = Math.atan2(dx, dy);
    }
    animateActor(enemy, dt, moved);
    syncActor(enemy);
  }
}

function spawnEffect(position, color) {
  const material = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 1, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
  });
  const group = new THREE.Group();
  group.position.copy(position);
  const ring = new THREE.Mesh(effectRingGeometry, material);
  ring.rotation.x = -Math.PI / 2;
  group.add(ring);
  const particles = [];
  for (let i = 0; i < 12; i += 1) {
    const particle = new THREE.Mesh(effectParticleGeometry, material);
    const angle = (i / 12) * Math.PI * 2;
    particle.userData.velocity = new THREE.Vector3(
      Math.cos(angle) * (1.1 + textureRandom() * 0.5),
      1.4 + textureRandom() * 0.8,
      Math.sin(angle) * (1.1 + textureRandom() * 0.5),
    );
    group.add(particle);
    particles.push(particle);
  }
  scene.add(group);
  effects.push({ group, ring, particles, material, age: 0, duration: 1.1 });
}

function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i -= 1) {
    const effect = effects[i];
    effect.age += dt;
    const progress = Math.min(effect.age / effect.duration, 1);
    effect.ring.scale.setScalar(1 + progress * 6);
    effect.material.opacity = 1 - progress;
    for (const particle of effect.particles) {
      particle.position.addScaledVector(particle.userData.velocity, dt);
      particle.userData.velocity.y -= 4 * dt;
      particle.rotation.x += dt * 6;
      particle.rotation.y += dt * 4;
    }
    if (progress >= 1) {
      scene.remove(effect.group);
      effect.material.dispose();
      effects.splice(i, 1);
    }
  }
}

function clearEffects() {
  for (const effect of effects) {
    scene.remove(effect.group);
    effect.material.dispose();
  }
  effects.length = 0;
}

function updateCoins(dt) {
  for (const coin of coins) {
    if (coin.collected) continue;
    coin.group.rotation.y = Math.sin(elapsed * 2 + coin.phase) * 0.45;
    coin.group.position.y = 0.55 + Math.sin(elapsed * 3 + coin.phase) * 0.08;
  }
}

function openExit() {
  if (exitOpen || !exit) return;
  exitOpen = true;
  exit.group.visible = true;
  ui.missionTitle.textContent = 'Дойдите до выхода';
  showToast('Все монеты собраны. Выход открыт!', 3500);
}

function checkExit() {
  if (!exitOpen || !exit || Math.hypot(player.x - exit.x, player.y - exit.y) >= 0.55) return;
  if (levelIndex < LEVELS.length - 1) {
    levelIndex += 1;
    resetLevel();
    showToast(`Уровень ${levelIndex + 1}: ${LEVELS[levelIndex].location}. Более сложный лабиринт!`, 3500);
  } else {
    finishLevel();
  }
}

function updateExit() {
  if (!exitOpen || !exit) return;
  exit.ring.scale.setScalar(1 + Math.sin(elapsed * 4) * 0.06);
  exit.disk.material.opacity = 0.14 + Math.sin(elapsed * 4) * 0.06;
}

function collectNearbyCoins() {
  for (const coin of coins) {
    if (coin.collected || Math.hypot(player.x - coin.x, player.y - coin.y) >= 0.48) continue;
    coin.collected = true;
    spawnEffect(coin.group.position.clone(), 0xffd52a);
    levelGroup.remove(coin.group);
    updateHUD();
    ui.coinCount.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }], { duration: 180 });
  }
  if (coins.every((coin) => coin.collected) && !exitOpen) openExit();
}

function finishLevel() {
  won = true;
  keys.clear();
  ui.winEyebrow.textContent = `LEVEL 0${levelIndex + 1} COMPLETE`;
  ui.winTitle.textContent = 'MAZE CLEARED';
  ui.winMessage.textContent = `Все монеты собраны. ${LEVELS[levelIndex].location} пройден.`;
  ui.finalCoins.textContent = `${coins.length} / ${coins.length}`;
  ui.finalTime.textContent = formatTime(elapsed);
  ui.winScreen.classList.remove('hidden');
}

function formatTime(seconds) {
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

function updateHUD() {
  const collected = coins.filter((coin) => coin.collected).length;
  ui.coinCount.textContent = `${collected} / ${coins.length}`;
  ui.timer.textContent = formatTime(elapsed);
}

function showToast(message, duration = 1800) {
  clearTimeout(toastTimeout);
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  toastTimeout = setTimeout(() => ui.toast.classList.remove('show'), duration);
}

function setPaused(value) {
  if (won) return;
  paused = value;
  keys.clear();
  ui.pauseScreen.classList.toggle('hidden', !paused);
  ui.pauseButton.textContent = paused ? 'RESUME' : 'PAUSE';
}

function setupInput() {
  const movementCodes = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  window.addEventListener('keydown', (event) => {
    if (movementCodes.has(event.code)) {
      keys.add(event.code);
      event.preventDefault();
    }
    if (event.code === 'Escape') setPaused(!paused);
    if (event.code === 'KeyR') resetLevel();
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());
  ui.pauseButton.addEventListener('click', () => setPaused(!paused));
  ui.resumeButton.addEventListener('click', () => setPaused(false));
  ui.pauseRestart.addEventListener('click', resetLevel);
  ui.winRestart.addEventListener('click', () => {
    levelIndex = 0;
    resetLevel();
  });
  for (const button of ui.levelButtons) {
    button.addEventListener('click', () => selectLevel(Number(button.dataset.level)));
  }
  window.addEventListener('resize', onResize);
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.max(0, Math.min((now - lastFrame) / 1000 || 0, 0.05));
  lastFrame = now;
  if (!paused && !won) {
    elapsed += dt;
    updatePlayer(dt);
    updateEnemies(dt);
    updateBotFights();
    for (const actor of [player, ...enemies]) syncActor(actor);
    collectNearbyCoins();
    checkExit();
    updateExit();
    updateCoins(dt);
    updateHUD();
  }
  updateEffects(dt);
  renderer.render(scene, camera);
}

function init() {
  try {
    createMaterials();
    initScene();
    resetLevel();
    setupInput();
    onResize();
    window.__mazeGame = {
      getState: () => ({
        grid: maze.grid.map((row) => [...row]),
        type: maze.type,
        size: maze.size,
        level: levelIndex + 1,
        location: LEVELS[levelIndex].location,
        exitOpen,
        exit: exit ? { x: exit.x, y: exit.y, visible: exit.group.visible } : null,
        player: { x: player.x, y: player.y },
        enemies: enemies.map((enemy) => ({
          type: enemy.type, x: enemy.x, y: enemy.y, radius: enemy.radius,
          health: enemy.health, defeated: enemy.defeated,
        })),
        coins: coins.filter((coin) => !coin.collected).map((coin) => ({ x: coin.x, y: coin.y })),
        collected: coins.filter((coin) => coin.collected).length,
        total: coins.length,
        paused,
        won,
      }),
      restart: resetLevel,
    };
    lastFrame = performance.now();
    ui.loading.classList.add('hidden');
    requestAnimationFrame(animate);
  } catch (error) {
    console.error(error);
    ui.loading.textContent = `WEBGL ERROR: ${error.message}`;
  }
}

init();
