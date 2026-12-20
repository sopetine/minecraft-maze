import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cellKey,
  generateMaze,
  findPath,
  isPositionFree,
  moveWithCollisions,
  moveWithCornerAssist,
} from '../maze-core.js';

function assertAlternateRoutes(maze) {
  const { grid, start, goal } = maze;
  for (let y = 1; y < grid.length - 1; y += 1) {
    for (let x = 1; x < grid.length - 1; x += 1) {
      if (grid[y][x] !== 0) continue;
      if ((x === start.x && y === start.y) || (x === goal.x && y === goal.y)) continue;
      const path = findPath(grid, start, goal, new Set([cellKey(x, y)]));
      assert.ok(path.length > 0, `expected another route when blocking ${x},${y}`);
    }
  }
}

test('generated maze is connected and has a solvable route', () => {
  const maze = generateMaze(21, 42);
  assert.equal(maze.grid.length, 21);
  assert.equal(maze.grid[0].length, 21);
  assert.equal(maze.grid[0][0], 1);
  assert.equal(maze.grid[1][1], 0);

  const path = findPath(maze.grid, maze.start, maze.goal);
  assert.ok(path.length > 1, 'expected a path through the maze');
  assert.deepEqual(path[0], maze.start);
  assert.deepEqual(path.at(-1), maze.goal);
  for (const cell of path) {
    assert.equal(maze.grid[cell.y][cell.x], 0);
  }
});

test('paths can avoid cells occupied by the player', () => {
  const maze = generateMaze(11, 7);
  const blocked = new Set(['5,5']);
  const path = findPath(maze.grid, maze.start, maze.goal, blocked);
  assert.ok(path.length > 0);
  assert.ok(!path.some((cell) => cell.x === 5 && cell.y === 5));
});

test('walls block movement while actors pass through each other', () => {
  const maze = generateMaze(7, 7);
  assert.equal(isPositionFree(maze.grid, 1, 1), true);
  assert.equal(isPositionFree(maze.grid, 0, 0), false);
  assert.equal(isPositionFree(maze.grid, -1, 1), false);

  const player = { id: 'steve', x: 1, y: 1, radius: 0.28 };
  const creeper = { id: 'creeper', x: 1.4, y: 1, radius: 0.3 };
  assert.equal(moveWithCollisions(maze.grid, player, 0.2, 0), true);
  assert.ok(Math.abs(player.x - 1.2) < 0.001);

  const zombie = { id: 'zombie', x: 1.8, y: 1, radius: 0.3 };
  assert.equal(moveWithCollisions(maze.grid, zombie, -0.2, 0), true);
  assert.ok(Math.abs(zombie.x - 1.6) < 0.001);
});

test('maze types provide alternate routes instead of single-cell chokepoints', () => {
  for (const type of ['classic', 'braided', 'open']) {
    for (const seed of [20261220, 42, 7, 99]) {
      assertAlternateRoutes(generateMaze(21, seed, type));
    }
  }
});

test('maze types produce distinct layouts', () => {
  const layouts = ['classic', 'braided', 'open'].map((type) => generateMaze(21, 42, type));
  for (const maze of layouts) assert.ok(['classic', 'braided', 'open'].includes(maze.type));
  assert.notDeepEqual(layouts[0].grid, layouts[1].grid);
  assert.notDeepEqual(layouts[1].grid, layouts[2].grid);
  assert.notDeepEqual(layouts[0].grid, layouts[2].grid);
});

test('labyrinth mazes are connected and more restrictive', () => {
  const maze = generateMaze(25, 42, 'labyrinth');
  const braided = generateMaze(25, 42, 'braided');
  const openCells = (grid) => grid.flat().filter((cell) => cell === 0).length;

  assert.equal(maze.type, 'labyrinth');
  assert.ok(findPath(maze.grid, maze.start, maze.goal).length > 1);
  assert.ok(openCells(maze.grid) < openCells(braided.grid));
});

test('corner assist gently aligns the player before a turn', () => {
  const grid = [
    [1, 1, 1, 1, 1],
    [1, 0, 0, 0, 1],
    [1, 1, 0, 1, 1],
    [1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1],
  ];
  const player = { x: 1.6, y: 1.2, radius: 0.28 };

  assert.equal(moveWithCollisions(grid, player, 0, 0.05), false);
  for (let i = 0; i < 3; i += 1) moveWithCornerAssist(grid, player, 0, 0.05);

  assert.ok(player.x > 1.6, 'expected a small perpendicular correction');
  assert.ok(player.y > 1.2, 'expected forward movement after alignment');
  assert.ok(isPositionFree(grid, player.x, player.y, player.radius));
});

test('corner assist never crosses a straight wall', () => {
  const grid = [
    [1, 1, 1, 1, 1],
    [1, 0, 1, 0, 1],
    [1, 0, 1, 0, 1],
    [1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1],
  ];
  const player = { x: 1.2, y: 1.1, radius: 0.28 };

  for (let i = 0; i < 4; i += 1) moveWithCornerAssist(grid, player, 0.05, 0);

  assert.equal(player.x, 1.2);
  assert.ok(isPositionFree(grid, player.x, player.y, player.radius));
});

test('corner assist chooses the open passage instead of the cell center', () => {
  const grid = [
    [1, 1, 1, 1, 1],
    [1, 0, 0, 1, 1],
    [1, 1, 0, 1, 1],
    [1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1],
  ];
  const player = { x: 1.4, y: 1.2, radius: 0.28 };

  for (let i = 0; i < 12; i += 1) moveWithCornerAssist(grid, player, 0, 0.05);

  assert.ok(player.x > 1.4, 'expected movement toward the open passage on the right');
  assert.ok(isPositionFree(grid, player.x, player.y, player.radius));
});
