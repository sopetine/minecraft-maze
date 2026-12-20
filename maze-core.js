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

export function generateMaze(size = 21, seed = 42) {
  if (!Number.isInteger(size) || size < 5 || size % 2 === 0) {
    throw new Error('Maze size must be an odd integer of at least 5');
  }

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

  // A few loops keep the medium maze interesting without making it ambiguous.
  const loopWalls = [];
  for (let y = 1; y < size - 1; y += 1) {
    for (let x = 1; x < size - 1; x += 1) {
      if (grid[y][x] !== 1) continue;
      const horizontal = grid[y][x - 1] === 0 && grid[y][x + 1] === 0;
      const vertical = grid[y - 1][x] === 0 && grid[y + 1][x] === 0;
      if (horizontal !== vertical) loopWalls.push({ x, y });
    }
  }
  const loops = shuffled(loopWalls, random).slice(0, Math.floor(size * 0.35));
  for (const { x, y } of loops) grid[y][x] = 0;

  return {
    size,
    grid,
    start: { x: 1, y: 1 },
    goal: { x: size - 2, y: size - 2 },
  };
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

export function moveWithCollisions(grid, actor, dx, dy, actors = [actor]) {
  const radius = actor.radius ?? 0.28;
  const canOccupy = (x, y) => {
    if (!isPositionFree(grid, x, y, radius)) return false;
    for (const other of actors) {
      if (other === actor || (actor.id && other.id === actor.id)) continue;
      const otherRadius = other.radius ?? 0.3;
      const minDistance = radius + otherRadius + 0.06;
      const offsetX = x - other.x;
      const offsetY = y - other.y;
      if (offsetX * offsetX + offsetY * offsetY < minDistance * minDistance) return false;
    }
    return true;
  };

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
