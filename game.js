const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const ui = document.getElementById('ui');
const statusEl = document.getElementById('status');
const scoreEl = document.getElementById('score');

// Grid configuration
const GRID_WIDTH = 64;
const GRID_HEIGHT = 48;
let cellSize;

// Terrain types
const TERRAIN = {
  AIR: 0,
  DIRT: 1,
  STONE: 2,
  WATER: 3,
  SOURCE: 4,
  OBJECT: 5,
  MUD: 6,
  SAND: 7
};

// Colors
const COLORS = {
  [TERRAIN.AIR]: '#1a1a1a',
  [TERRAIN.DIRT]: '#5d4e37',
  [TERRAIN.STONE]: '#888',
  [TERRAIN.WATER]: '#4a90e2',
  [TERRAIN.SOURCE]: '#6aa7f0',
  [TERRAIN.OBJECT]: '#ffd700',
  [TERRAIN.MUD]: '#3d3020',
  [TERRAIN.SAND]: '#c2b280'
};

// Stability values (how resistant to erosion)
const STABILITY = {
  [TERRAIN.DIRT]: 3,
  [TERRAIN.STONE]: 8,
  [TERRAIN.MUD]: 1,
  [TERRAIN.SAND]: 0
};

// Game state
let grid = [];
let waterLevel = []; // Water amount per cell (0-1)
let waterFlow = []; // Flow velocity per cell
let waterParticles = [];
let sourcePos = null;
let objectPos = null;
let currentTool = 'dig';
let objectsCollected = 0;
let totalObjects = 0;
let isMouseDown = false;

const MAX_WATER = 1.0;
const FLOW_RATE = 0.3;
const MIN_FLOW = 0.001;
const COMPRESSION = 0.5;
const GRAVITY_FLOW = 0.5;

// Initialize
function init() {
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
  
  generateWorld();
  setupInput();
  gameLoop();
}

function resizeCanvas() {
  const containerWidth = canvas.parentElement.clientWidth;
  const containerHeight = canvas.parentElement.clientHeight - ui.offsetHeight;
  
  const scaleX = containerWidth / GRID_WIDTH;
  const scaleY = containerHeight / GRID_HEIGHT;
  cellSize = Math.floor(Math.min(scaleX, scaleY));
  
  canvas.width = GRID_WIDTH * cellSize;
  canvas.height = GRID_HEIGHT * cellSize;
}

function generateWorld() {
  grid = Array(GRID_HEIGHT).fill(0).map(() => Array(GRID_WIDTH).fill(0));
  waterLevel = Array(GRID_HEIGHT).fill(0).map(() => Array(GRID_WIDTH).fill(0));
  waterFlow = Array(GRID_HEIGHT).fill(0).map(() => Array(GRID_WIDTH).fill({ x: 0, y: 0 }));
  waterParticles = [];
  objectsCollected = 0;
  totalObjects = 3 + Math.floor(Math.random() * 3);
  
  // Fill with terrain
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (y < 5) {
        grid[y][x] = TERRAIN.AIR;
      } else if (y < 15 + Math.random() * 10) {
        grid[y][x] = Math.random() < 0.7 ? TERRAIN.DIRT : TERRAIN.STONE;
      } else if (y < 30 + Math.random() * 5) {
        grid[y][x] = Math.random() < 0.5 ? TERRAIN.DIRT : TERRAIN.STONE;
      } else {
        grid[y][x] = TERRAIN.STONE;
      }
    }
  }
  
  // Place source (top area)
  sourcePos = {
    x: Math.floor(10 + Math.random() * (GRID_WIDTH - 20)),
    y: Math.floor(3 + Math.random() * 3)
  };
  grid[sourcePos.y][sourcePos.x] = TERRAIN.SOURCE;
  
  // Carve initial hole below source
  for (let dy = 1; dy <= 3; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = sourcePos.x + dx;
      const ny = sourcePos.y + dy;
      if (isValid(nx, ny)) {
        grid[ny][nx] = TERRAIN.AIR;
      }
    }
  }
  
  // Place collectible objects randomly
  for (let i = 0; i < totalObjects; i++) {
    let placed = false;
    let attempts = 0;
    while (!placed && attempts < 100) {
      const ox = Math.floor(10 + Math.random() * (GRID_WIDTH - 20));
      const oy = Math.floor(15 + Math.random() * (GRID_HEIGHT - 25));
      
      if (grid[oy][ox] === TERRAIN.AIR || grid[oy][ox] === TERRAIN.DIRT) {
        grid[oy][ox] = TERRAIN.OBJECT;
        placed = true;
      }
      attempts++;
    }
  }
}

function isValid(x, y) {
  return x >= 0 && x < GRID_WIDTH && y >= 0 && y < GRID_HEIGHT;
}

function setupInput() {
  // Tool selection
  document.querySelectorAll('.tool-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tool-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentTool = btn.dataset.tool;
    });
  });
  
  // Canvas interaction
  canvas.addEventListener('mousedown', handleStart);
  canvas.addEventListener('mousemove', handleMove);
  canvas.addEventListener('mouseup', handleEnd);
  canvas.addEventListener('mouseleave', handleEnd);
  
  canvas.addEventListener('touchstart', handleStart);
  canvas.addEventListener('touchmove', handleMove);
  canvas.addEventListener('touchend', handleEnd);
}

function handleStart(e) {
  e.preventDefault();
  isMouseDown = true;
  
  const rect = canvas.getBoundingClientRect();
  let clientX, clientY;
  
  if (e.touches) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }
  
  const canvasX = clientX - rect.left;
  const canvasY = clientY - rect.top;
  
  const x = Math.floor(canvasX / cellSize);
  const y = Math.floor(canvasY / cellSize);
  
  if (isValid(x, y)) {
    applyTool(x, y);
  }
}

function handleMove(e) {
  if (!isMouseDown && e.type !== 'touchstart' && e.type !== 'mousedown') return;
  e.preventDefault();
  
  const rect = canvas.getBoundingClientRect();
  let clientX, clientY;
  
  if (e.touches) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }
  
  // Calculate position relative to canvas, accounting for actual canvas dimensions
  const canvasX = clientX - rect.left;
  const canvasY = clientY - rect.top;
  
  const x = Math.floor(canvasX / cellSize);
  const y = Math.floor(canvasY / cellSize);
  
  if (isValid(x, y)) {
    applyTool(x, y);
  }
}

function handleEnd(e) {
  e.preventDefault();
  isMouseDown = false;
}

function applyTool(x, y) {
  const cell = grid[y][x];
  
  if (cell === TERRAIN.SOURCE) return;
  
  if (currentTool === 'dig') {
    if (cell === TERRAIN.STONE) {
      grid[y][x] = TERRAIN.SAND;
    } else if (cell !== TERRAIN.AIR && cell !== TERRAIN.WATER) {
      grid[y][x] = TERRAIN.AIR;
    }
  } else if (currentTool === 'build') {
    if (cell === TERRAIN.AIR) {
      grid[y][x] = TERRAIN.DIRT;
    }
  }
}

function spawnWater() {
  // Add water directly to cells below source with rate limiting
  const belowY = sourcePos.y + 1;
  if (isValid(sourcePos.x, belowY)) {
    if (grid[belowY][sourcePos.x] === TERRAIN.AIR || grid[belowY][sourcePos.x] === TERRAIN.WATER) {
      const spawnAmount = 0.05;
      waterLevel[belowY][sourcePos.x] = Math.min(waterLevel[belowY][sourcePos.x] + spawnAmount, MAX_WATER);
      if (waterLevel[belowY][sourcePos.x] > 0) {
        grid[belowY][sourcePos.x] = TERRAIN.WATER;
      }
    }
  }
}

function updateWater() {
  const newWaterLevel = waterLevel.map(row => [...row]);
  const processed = Array(GRID_HEIGHT).fill(0).map(() => Array(GRID_WIDTH).fill(false));
  
  // Process each water cell from bottom to top
  for (let y = GRID_HEIGHT - 1; y >= 0; y--) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (processed[y][x]) continue;
      if (grid[y][x] !== TERRAIN.WATER || waterLevel[y][x] <= MIN_FLOW) {
        if (grid[y][x] === TERRAIN.WATER && waterLevel[y][x] <= MIN_FLOW) {
          grid[y][x] = TERRAIN.AIR;
          newWaterLevel[y][x] = 0;
        }
        continue;
      }
      
      let amount = waterLevel[y][x];
      processed[y][x] = true;
      
      // Check for collectible objects
      if (grid[y][x] === TERRAIN.OBJECT) {
        grid[y][x] = TERRAIN.WATER;
        objectsCollected++;
      }
      
      // 1. Flow down with gravity (highest priority)
      if (isValid(x, y + 1)) {
        const below = grid[y + 1][x];
        
        if (below === TERRAIN.OBJECT) {
          grid[y + 1][x] = TERRAIN.AIR;
          objectsCollected++;
        }
        
        if (below === TERRAIN.AIR || below === TERRAIN.WATER) {
          const belowAmount = newWaterLevel[y + 1][x];
          const availableSpace = MAX_WATER - belowAmount;
          
          if (availableSpace > MIN_FLOW) {
            // Strong gravity flow
            const flowAmount = Math.min(amount * GRAVITY_FLOW, availableSpace);
            
            if (flowAmount > MIN_FLOW) {
              amount -= flowAmount;
              newWaterLevel[y + 1][x] = belowAmount + flowAmount;
              if (grid[y + 1][x] === TERRAIN.AIR) {
                grid[y + 1][x] = TERRAIN.WATER;
              }
              
              // Erosion from falling water
              const pressure = getWaterDepth(x, y);
              if (pressure > 2 && Math.random() < 0.015) {
                erode(x, y + 1);
              }
            }
          }
        } else {
          // Blocked below - erosion from pressure
          const pressure = getWaterDepth(x, y);
          if (pressure > 4 && Math.random() < 0.008 * Math.min(pressure, 10)) {
            erode(x, y + 1);
          }
        }
      }
      
      // 2. Horizontal spreading - only if blocked below or nearly full
      const below = isValid(x, y + 1) ? grid[y + 1][x] : TERRAIN.STONE;
      const blockedBelow = below !== TERRAIN.AIR && below !== TERRAIN.WATER;
      const belowFull = isValid(x, y + 1) && below === TERRAIN.WATER && newWaterLevel[y + 1][x] >= MAX_WATER * 0.9;
      
      if ((blockedBelow || belowFull) && amount > MIN_FLOW * 2) {
        const neighbors = [];
        
        // Check left
        if (isValid(x - 1, y)) {
          const left = grid[y][x - 1];
          if (left === TERRAIN.AIR || left === TERRAIN.WATER) {
            const leftBelow = isValid(x - 1, y + 1) ? grid[y + 1][x - 1] : TERRAIN.STONE;
            const canSpread = leftBelow !== TERRAIN.AIR && leftBelow !== TERRAIN.WATER;
            if (canSpread || (leftBelow === TERRAIN.WATER && newWaterLevel[y + 1][x - 1] >= MAX_WATER * 0.5)) {
              neighbors.push({
                x: x - 1,
                y: y,
                level: newWaterLevel[y][x - 1]
              });
            }
          }
        }
        
        // Check right
        if (isValid(x + 1, y)) {
          const right = grid[y][x + 1];
          if (right === TERRAIN.AIR || right === TERRAIN.WATER) {
            const rightBelow = isValid(x + 1, y + 1) ? grid[y + 1][x + 1] : TERRAIN.STONE;
            const canSpread = rightBelow !== TERRAIN.AIR && rightBelow !== TERRAIN.WATER;
            if (canSpread || (rightBelow === TERRAIN.WATER && newWaterLevel[y + 1][x + 1] >= MAX_WATER * 0.5)) {
              neighbors.push({
                x: x + 1,
                y: y,
                level: newWaterLevel[y][x + 1]
              });
            }
          }
        }
        
        if (neighbors.length > 0) {
          // Equalize levels with neighbors
          const totalLevel = neighbors.reduce((sum, n) => sum + n.level, amount);
          const avgLevel = totalLevel / (neighbors.length + 1);
          
          if (amount > avgLevel) {
            neighbors.forEach(n => {
              const diff = amount - n.level;
              if (diff > MIN_FLOW) {
                const flowAmount = Math.min(diff * 0.5, FLOW_RATE, amount - avgLevel);
                const space = MAX_WATER - n.level;
                const actualFlow = Math.min(flowAmount, space);
                
                if (actualFlow > MIN_FLOW) {
                  amount -= actualFlow;
                  newWaterLevel[n.y][n.x] = n.level + actualFlow;
                  if (grid[n.y][n.x] === TERRAIN.AIR) {
                    grid[n.y][n.x] = TERRAIN.WATER;
                  }
                }
              }
            });
          }
        }
      }
      
      // Update current cell with remaining water
      newWaterLevel[y][x] = Math.max(0, amount);
      
      // Remove water cell if empty
      if (newWaterLevel[y][x] < MIN_FLOW) {
        newWaterLevel[y][x] = 0;
        grid[y][x] = TERRAIN.AIR;
      }
    }
  }
  
  waterLevel = newWaterLevel;
}

function getWaterDepth(x, y) {
  let depth = 0;
  let checkY = y;
  while (checkY >= 0 && grid[checkY][x] === TERRAIN.WATER) {
    depth++;
    checkY--;
  }
  return depth;
}

function erode(x, y) {
  const cell = grid[y][x];
  
  if (cell === TERRAIN.DIRT) {
    // Dirt erodes to mud
    grid[y][x] = TERRAIN.MUD;
    checkStability(x, y);
  } else if (cell === TERRAIN.MUD) {
    // Mud dissolves into water/air
    if (Math.random() < 0.5) {
      grid[y][x] = TERRAIN.AIR;
    }
  } else if (cell === TERRAIN.STONE && Math.random() < 0.05) {
    grid[y][x] = TERRAIN.DIRT;
  } else if (cell === TERRAIN.SAND) {
    // Sand is easily eroded
    grid[y][x] = TERRAIN.AIR;
  }
}

function checkStability(x, y) {
  // Check surrounding cells for unsupported terrain
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      
      const nx = x + dx;
      const ny = y + dy;
      
      if (!isValid(nx, ny)) continue;
      
      const cell = grid[ny][nx];
      
      // Check if terrain should collapse
      if (cell === TERRAIN.DIRT || cell === TERRAIN.MUD || cell === TERRAIN.SAND) {
        const below = isValid(nx, ny + 1) ? grid[ny + 1][nx] : TERRAIN.STONE;
        const hasSupport = below === TERRAIN.DIRT || below === TERRAIN.STONE || 
                          below === TERRAIN.MUD || below === TERRAIN.SAND;
        
        if (!hasSupport && Math.random() < 0.4) {
          grid[ny][nx] = TERRAIN.AIR;
          
          // Material flow down
          if (cell === TERRAIN.MUD && Math.random() < 0.7) {
            if (isValid(nx, ny + 1) && grid[ny + 1][nx] === TERRAIN.AIR) {
              grid[ny + 1][nx] = TERRAIN.MUD;
            }
          } else if (cell === TERRAIN.SAND && Math.random() < 0.9) {
            if (isValid(nx, ny + 1) && grid[ny + 1][nx] === TERRAIN.AIR) {
              grid[ny + 1][nx] = TERRAIN.SAND;
            }
          }
        }
      }
    }
  }
}

function updateFallingMaterials() {
  // Sand and mud fall through water and air
  for (let y = GRID_HEIGHT - 2; y >= 0; y--) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (grid[y][x] === TERRAIN.SAND) {
        if (isValid(x, y + 1) && grid[y + 1][x] === TERRAIN.AIR) {
          grid[y][x] = TERRAIN.AIR;
          grid[y + 1][x] = TERRAIN.SAND;
        } else if (isValid(x, y + 1) && grid[y + 1][x] === TERRAIN.WATER) {
          // Sand displaces water
          const waterAmt = waterLevel[y + 1][x];
          grid[y][x] = TERRAIN.WATER;
          waterLevel[y][x] = waterAmt;
          grid[y + 1][x] = TERRAIN.SAND;
          waterLevel[y + 1][x] = 0;
        } else {
          // Sand slides diagonally if blocked
          const leftClear = isValid(x - 1, y + 1) && 
            (grid[y + 1][x - 1] === TERRAIN.AIR || grid[y + 1][x - 1] === TERRAIN.WATER) &&
            (grid[y][x - 1] === TERRAIN.AIR || grid[y][x - 1] === TERRAIN.WATER);
          const rightClear = isValid(x + 1, y + 1) && 
            (grid[y + 1][x + 1] === TERRAIN.AIR || grid[y + 1][x + 1] === TERRAIN.WATER) &&
            (grid[y][x + 1] === TERRAIN.AIR || grid[y][x + 1] === TERRAIN.WATER);
          
          if (leftClear && rightClear) {
            const dir = Math.random() < 0.5 ? -1 : 1;
            if (grid[y + 1][x + dir] === TERRAIN.WATER) {
              waterLevel[y][x + dir] = waterLevel[y + 1][x + dir];
              grid[y][x + dir] = TERRAIN.WATER;
            } else {
              grid[y][x + dir] = TERRAIN.AIR;
            }
            grid[y + 1][x + dir] = TERRAIN.SAND;
            grid[y][x] = TERRAIN.AIR;
            waterLevel[y + 1][x + dir] = 0;
          } else if (leftClear) {
            if (grid[y + 1][x - 1] === TERRAIN.WATER) {
              waterLevel[y][x - 1] = waterLevel[y + 1][x - 1];
              grid[y][x - 1] = TERRAIN.WATER;
            } else {
              grid[y][x - 1] = TERRAIN.AIR;
            }
            grid[y + 1][x - 1] = TERRAIN.SAND;
            grid[y][x] = TERRAIN.AIR;
            waterLevel[y + 1][x - 1] = 0;
          } else if (rightClear) {
            if (grid[y + 1][x + 1] === TERRAIN.WATER) {
              waterLevel[y][x + 1] = waterLevel[y + 1][x + 1];
              grid[y][x + 1] = TERRAIN.WATER;
            } else {
              grid[y][x + 1] = TERRAIN.AIR;
            }
            grid[y + 1][x + 1] = TERRAIN.SAND;
            grid[y][x] = TERRAIN.AIR;
            waterLevel[y + 1][x + 1] = 0;
          }
        }
      } else if (grid[y][x] === TERRAIN.MUD && Math.random() < 0.3) {
        // Mud flows slowly
        if (isValid(x, y + 1) && grid[y + 1][x] === TERRAIN.AIR) {
          grid[y][x] = TERRAIN.AIR;
          grid[y + 1][x] = TERRAIN.MUD;
        } else if (isValid(x, y + 1) && grid[y + 1][x] === TERRAIN.WATER && Math.random() < 0.5) {
          const waterAmt = waterLevel[y + 1][x];
          grid[y][x] = TERRAIN.WATER;
          waterLevel[y][x] = waterAmt;
          grid[y + 1][x] = TERRAIN.MUD;
          waterLevel[y + 1][x] = 0;
        }
      }
    }
  }
}

function render() {
  ctx.fillStyle = COLORS[TERRAIN.AIR];
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  
  // Draw grid
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const cell = grid[y][x];
      if (cell === TERRAIN.AIR) continue;
      
      if (cell === TERRAIN.WATER) {
        // Draw water with opacity based on level
        const level = waterLevel[y][x];
        const alpha = Math.min(level, 1);
        ctx.fillStyle = `rgba(74, 144, 226, ${alpha})`;
      } else {
        ctx.fillStyle = COLORS[cell];
      }
      
      ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
    }
  }
  
  // Update UI
  scoreEl.textContent = objectsCollected + '/' + totalObjects;
  
  if (objectsCollected >= totalObjects) {
    statusEl.textContent = 'All objects collected!';
  } else {
    statusEl.textContent = 'Collect golden objects';
  }
}

let lastTime = 0;
function gameLoop(timestamp = 0) {
  const dt = timestamp - lastTime;
  lastTime = timestamp;
  
  spawnWater();
  updateWater();
  updateFallingMaterials();
  
  render();
  requestAnimationFrame(gameLoop);
}

init();