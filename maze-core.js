export function cellKey(x, y) {
  return `${x},${y}`;
}

function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function shuffled(items, random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export const MAZE_TYPES = ['braided', 'open', 'classic', 'labyrinth'];

function adjacentCells(x, y, size) {
  return [
    { x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 },
  ].filter((cell) => cell.x >= 0 && cell.y >= 0 && cell.x < size && cell.y < size);
}

function braidDeadEnds(grid, random) {
  const size = grid.length;
  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      if (grid[y][x] !== 0) continue;
      const openNeighbors = adjacentCells(x, y, size).filter((cell) => grid[cell.y][cell.x] === 0);
      if (openNeighbors.length !== 1) continue;
      const wallOptions = adjacentCells(x, y, size).filter((cell) => {
        if (grid[cell.y][cell.x] !== 1) return false;
        return adjacentCells(cell.x, cell.y, size).some((neighbor) => (
          grid[neighbor.y][neighbor.x] === 0 && (neighbor.x !== x || neighbor.y !== y)
        ));
      });
      if (!wallOptions.length) continue;
      const wall = wallOptions[Math.floor(random() * wallOptions.length)];
      grid[wall.y][wall.x] = 0;
    }
  }
}

function carveRooms(grid, random, count) {
  const size = grid.length;
  const floorCells = [];
  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) if (grid[y][x] === 0) floorCells.push({ x, y });
  }
  for (let i = 0; i < count && floorCells.length; i += 1) {
    const center = floorCells[Math.floor(random() * floorCells.length)];
    const roomSize = random() > 0.5 ? 2 : 3;
    const maxOrigin = size - roomSize - 1;
    const x = Math.max(1, Math.min(maxOrigin, center.x - Math.floor(roomSize / 2)));
    const y = Math.max(1, Math.min(maxOrigin, center.y - Math.floor(roomSize / 2)));
    for (let roomY = y; roomY < y + roomSize; roomY += 1) {
      for (let roomX = x; roomX < x + roomSize; roomX += 1) grid[roomY][roomX] = 0;
    }
  }
}

function carveAlternateRoutes(grid, start, goal, random) {
  const size = grid.length;
  const startKey = cellKey(start.x, start.y);
  const goalKey = cellKey(goal.x, goal.y);
  const openGrid = Array.from({ length: size }, (_, y) => (
    Array.from({ length: size }, (_, x) => (
      x > 0 && y > 0 && x < size - 1 && y < size - 1 ? 0 : 1
    ))
  ));

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const waypoint = {
      x: 1 + Math.floor(random() * (size - 2)),
      y: 1 + Math.floor(random() * (size - 2)),
    };
    if ((waypoint.x === start.x && waypoint.y === start.y) || (waypoint.x === goal.x && waypoint.y === goal.y)) continue;
    const first = findPath(openGrid, start, waypoint);
    const second = findPath(openGrid, waypoint, goal);
    if (!first.length || !second.length) continue;
    const route = [...first, ...second.slice(1)];
    const routeKeys = route.map((cell) => cellKey(cell.x, cell.y));
    if (new Set(routeKeys).size !== routeKeys.length) continue;
    const blocked = new Set(routeKeys.filter((key) => key !== startKey && key !== goalKey));
    const alternate = findPath(openGrid, start, goal, blocked);
    if (!alternate.length) continue;
    for (const cell of [...route, ...alternate]) grid[cell.y][cell.x] = 0;
    return;
  }

  // Keep a deterministic two-route fallback without opening the outer border.
  for (let y = start.y; y <= goal.y; y += 1) grid[y][start.x] = 0;
  for (let x = start.x; x <= goal.x; x += 1) grid[goal.y][x] = 0;
  for (let x = start.x; x <= goal.x; x += 1) grid[start.y][x] = 0;
  for (let y = start.y; y <= goal.y; y += 1) grid[y][goal.x] = 0;
}

export function generateMaze(size = 21, seed = 42, type = 'braided') {
  if (!Number.isInteger(size) || size < 5 || size % 2 === 0) {
    throw new Error('Maze size must be an odd integer of at least 5');
  }
  if (!MAZE_TYPES.includes(type)) throw new Error(`Unknown maze type: ${type}`);

  const random = createRandom(seed);
  const grid = Array.from({ length: size }, () => Array(size).fill(1));
  const stack = [{ x: 1, y: 1 }];
  grid[1][1] = 0;
  const directions = [
    { x: 2, y: 0 },
    { x: -2, y: 0 },
    { x: 0, y: 2 },
    { x: 0, y: -2 },
  ];

  while (stack.length) {
    const current = stack.at(-1);
    const options = shuffled(directions, random).filter(({ x, y }) => {
      const nextX = current.x + x;
      const nextY = current.y + y;
      return nextX > 0 && nextY > 0 && nextX < size - 1 && nextY < size - 1
        && grid[nextY][nextX] === 1;
    });

    if (!options.length) {
      stack.pop();
      continue;
    }

    const { x, y } = options[0];
    const nextX = current.x + x;
    const nextY = current.y + y;
    grid[current.y + y / 2][current.x + x / 2] = 0;
    grid[nextY][nextX] = 0;
    stack.push({ x: nextX, y: nextY });
  }

  const loopWalls = [];
  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      if (grid[y][x] !== 1) continue;
      const horizontal = grid[y][x - 1] === 0 && grid[y][x + 1] === 0;
      const vertical = grid[y - 1][x] === 0 && grid[y + 1][x] === 0;
      if (horizontal !== vertical) loopWalls.push({ x, y });
    }
  }
  const loopRatio = { classic: 0.2, braided: 0.55, open: 0.65, labyrinth: 0.08 }[type];
  const loops = shuffled(loopWalls, random).slice(0, Math.floor(size * loopRatio));
  for (const { x, y } of loops) grid[y][x] = 0;

  if (type === 'braided') braidDeadEnds(grid, random);
  if (type === 'open') carveRooms(grid, random, 5);

  const start = { x: 1, y: 1 };
  const goal = { x: size - 2, y: size - 2 };
  if (type !== 'labyrinth') carveAlternateRoutes(grid, start, goal, random);

  return { size, grid, start, goal, type };
}

export function findPath(grid, start, goal, blocked = new Set()) {
  const size = grid.length;
  const startKey = cellKey(start.x, start.y);
  const goalKey = cellKey(goal.x, goal.y);
  const isOpen = (x, y) => x >= 0 && y >= 0 && x < size && y < size && grid[y][x] === 0;
  if (!isOpen(start.x, start.y) || !isOpen(goal.x, goal.y)) return [];

  const queue = [{ x: start.x, y: start.y }];
  const cells = new Map([[startKey, queue[0]]]);
  const previous = new Map([[startKey, null]]);
  const directions = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    if (cellKey(current.x, current.y) === goalKey) break;
    for (const direction of directions) {
      const x = current.x + direction.x;
      const y = current.y + direction.y;
      const key = cellKey(x, y);
      if (!isOpen(x, y) || cells.has(key) || (blocked.has(key) && key !== startKey)) continue;
      const cell = { x, y };
      cells.set(key, cell);
      previous.set(key, cellKey(current.x, current.y));
      queue.push(cell);
    }
  }

  if (!cells.has(goalKey)) return [];
  const path = [];
  let currentKey = goalKey;
  while (currentKey !== null) {
    path.push(cells.get(currentKey));
    currentKey = previous.get(currentKey) ?? null;
  }
  return path.reverse();
}

export function isPositionFree(grid, x, y, radius = 0.28) {
  const size = grid.length;
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > size - 1 || y > size - 1) {
    return false;
  }

  const minX = Math.max(0, Math.floor(x - radius - 0.5));
  const maxX = Math.min(size - 1, Math.ceil(x + radius + 0.5));
  const minY = Math.max(0, Math.floor(y - radius - 0.5));
  const maxY = Math.min(size - 1, Math.ceil(y + radius + 0.5));
  for (let cellY = minY; cellY <= maxY; cellY += 1) {
    for (let cellX = minX; cellX <= maxX; cellX += 1) {
      if (grid[cellY][cellX] !== 1) continue;
      const nearestX = Math.max(cellX - 0.5, Math.min(x, cellX + 0.5));
      const nearestY = Math.max(cellY - 0.5, Math.min(y, cellY + 0.5));
      const dx = x - nearestX;
      const dy = y - nearestY;
      if (dx * dx + dy * dy < radius * radius) return false;
    }
  }
  return true;
}

export function moveWithCollisions(grid, actor, dx, dy) {
  const radius = actor.radius ?? 0.28;
  const canOccupy = (x, y) => isPositionFree(grid, x, y, radius);

  let moved = false;
  if (dx !== 0 && canOccupy(actor.x + dx, actor.y)) {
    actor.x += dx;
    moved = true;
  }
  if (dy !== 0 && canOccupy(actor.x, actor.y + dy)) {
    actor.y += dy;
    moved = true;
  }
  return moved;
}

export function moveWithCornerAssist(grid, actor, dx, dy) {
  const startX = actor.x;
  const startY = actor.y;
  if (moveWithCollisions(grid, actor, dx, dy)) return true;

  const distance = Math.hypot(dx, dy);
  if (distance === 0) return false;
  const horizontal = Math.abs(dx) >= Math.abs(dy);
  const stepX = horizontal ? Math.sign(dx) : 0;
  const stepY = horizontal ? 0 : Math.sign(dy);
  const perpendicularX = horizontal ? 0 : 1;
  const perpendicularY = horizontal ? 1 : 0;
  const current = { x: Math.round(actor.x), y: Math.round(actor.y) };
  const isOpen = (cell) => grid[cell.y]?.[cell.x] === 0;
  if (!isOpen(current)) return false;

  const forward = { x: current.x + stepX, y: current.y + stepY };
  let target = null;
  if (isOpen(forward)) {
    target = forward;
  } else {
    const candidates = [-1, 1].map((side) => ({
      x: current.x + perpendicularX * side,
      y: current.y + perpendicularY * side,
    })).filter((cell) => isOpen(cell) && isOpen({ x: cell.x + stepX, y: cell.y + stepY }));
    const distanceTo = (cell) => Math.abs(
      perpendicularX * (cell.x - actor.x) + perpendicularY * (cell.y - actor.y),
    );
    candidates.sort((a, b) => distanceTo(a) - distanceTo(b));
    target = candidates[0] || null;
  }
  if (!target) return false;

  const towardPassage = perpendicularX * (target.x - actor.x) + perpendicularY * (target.y - actor.y);
  if (Math.abs(towardPassage) < 0.001) return false;
  const step = Math.min(0.025, Math.abs(towardPassage));
  const direction = Math.sign(towardPassage);
  const nextX = actor.x + perpendicularX * direction * step;
  const nextY = actor.y + perpendicularY * direction * step;
  if (!isPositionFree(grid, nextX, nextY, actor.radius ?? 0.28)) return false;

  actor.x = nextX;
  actor.y = nextY;
  moveWithCollisions(grid, actor, dx, dy);
  return actor.x !== startX || actor.y !== startY;
}
