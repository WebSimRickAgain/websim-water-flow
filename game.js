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
let pressure = []; // Water pressure grid
let waterParticles = [];
let sourcePos = null;
let objectPos = null;
let currentTool = 'dig';
let objectsCollected = 0;
let totalObjects = 0;
let isMouseDown = false;
let selectedCell = null; // For moving terrain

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
  pressure = Array(GRID_HEIGHT).fill(0).map(() => Array(GRID_WIDTH).fill(0));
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
      selectedCell = null;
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
    if (!selectedCell) {
      // First click - select cell to move
      if (cell !== TERRAIN.AIR && cell !== TERRAIN.WATER) {
        selectedCell = { x, y, type: cell };
        grid[y][x] = TERRAIN.AIR;
      }
    } else {
      // Second click - place selected cell
      if (cell === TERRAIN.AIR) {
        grid[y][x] = selectedCell.type;
        selectedCell = null;
      }
    }
    
    // Convert stone to sand when dug
    if (cell === TERRAIN.STONE && !selectedCell) {
      grid[y][x] = TERRAIN.SAND;
    }
  } else if (currentTool === 'build') {
    if (cell === TERRAIN.AIR) {
      grid[y][x] = TERRAIN.DIRT;
    }
  }
}

function spawnWater() {
  // Spawn water from source periodically
  if (Math.random() < 0.3) {
    waterParticles.push({
      x: sourcePos.x + Math.random() - 0.5,
      y: sourcePos.y + 0.5,
      vx: (Math.random() - 0.5) * 0.5,
      vy: 0
    });
  }
}

function updateWater() {
  const newParticles = [];
  
  for (let particle of waterParticles) {
    // Apply gravity
    particle.vy += 0.3;
    
    // Apply velocity
    particle.x += particle.vx;
    particle.y += particle.vy;
    
    // Clamp velocity
    particle.vy = Math.min(particle.vy, 2);
    
    const gridX = Math.floor(particle.x);
    const gridY = Math.floor(particle.y);
    
    // Out of bounds - remove
    if (!isValid(gridX, gridY)) {
      continue;
    }
    
    const cell = grid[gridY][gridX];
    
    // Collect objects
    if (cell === TERRAIN.OBJECT) {
      grid[gridY][gridX] = TERRAIN.AIR;
      objectsCollected++;
    }
    
    // Hit solid terrain
    if (cell === TERRAIN.DIRT || cell === TERRAIN.STONE || cell === TERRAIN.MUD || 
        cell === TERRAIN.SAND) {
      // Settle into water if velocity is low
      if (Math.abs(particle.vy) < 0.5 && Math.abs(particle.vx) < 0.3) {
        // Find air cell above to place water
        let placeY = gridY;
        while (placeY > 0 && (grid[placeY][gridX] === TERRAIN.DIRT || 
               grid[placeY][gridX] === TERRAIN.STONE || grid[placeY][gridX] === TERRAIN.MUD ||
               grid[placeY][gridX] === TERRAIN.SAND)) {
          placeY--;
        }
        if (isValid(gridX, placeY) && grid[placeY][gridX] === TERRAIN.AIR) {
          grid[placeY][gridX] = TERRAIN.WATER;
        }
        continue;
      }
      
      // Bounce
      particle.vy *= -0.3;
      particle.vx *= 0.8;
      
      // Try to flow sideways
      const left = isValid(gridX - 1, gridY) && 
                   (grid[gridY][gridX - 1] === TERRAIN.AIR || grid[gridY][gridX - 1] === TERRAIN.WATER);
      const right = isValid(gridX + 1, gridY) && 
                    (grid[gridY][gridX + 1] === TERRAIN.AIR || grid[gridY][gridX + 1] === TERRAIN.WATER);
      
      if (left && !right) particle.vx -= 0.5;
      else if (right && !left) particle.vx += 0.5;
      else if (left && right) particle.vx += (Math.random() - 0.5);
      
      // Erode terrain based on velocity
      if (particle.vy > 0.5 && Math.random() < 0.03) {
        erode(gridX, gridY);
      }
      
      particle.y = gridY - 0.1;
    }
    // Hit water - settle into it
    else if (cell === TERRAIN.WATER) {
      if (Math.abs(particle.vy) < 0.4) {
        // Just remove particle, water is already there
        continue;
      }
      // Otherwise keep moving through
    }
    // In air - keep falling
    else if (cell === TERRAIN.AIR) {
      // Check if should settle
      if (Math.abs(particle.vy) < 0.2 && Math.abs(particle.vx) < 0.2) {
        grid[gridY][gridX] = TERRAIN.WATER;
        continue;
      }
    }
    
    newParticles.push(particle);
  }
  
  waterParticles = newParticles;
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

function calculatePressure() {
  // Reset pressure
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      pressure[y][x] = 0;
    }
  }
  
  // Calculate water pressure from above
  for (let y = GRID_HEIGHT - 1; y >= 0; y--) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (grid[y][x] === TERRAIN.WATER) {
        pressure[y][x] = 1;
        if (isValid(x, y - 1) && grid[y - 1][x] === TERRAIN.WATER) {
          pressure[y][x] += pressure[y - 1][x];
        }
      }
    }
  }
}

function updateStaticWater() {
  calculatePressure();
  
  // Make static water flow based on pressure
  for (let y = GRID_HEIGHT - 2; y >= 0; y--) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (grid[y][x] === TERRAIN.WATER) {
        const currentPressure = pressure[y][x];
        
        // Try to flow down
        if (isValid(x, y + 1) && grid[y + 1][x] === TERRAIN.AIR) {
          grid[y][x] = TERRAIN.AIR;
          grid[y + 1][x] = TERRAIN.WATER;
        }
        // Try to flow sideways based on pressure difference
        else {
          const leftPressure = isValid(x - 1, y) ? pressure[y][x - 1] : 999;
          const rightPressure = isValid(x + 1, y) ? pressure[y][x + 1] : 999;
          
          // Flow to lower pressure side
          if (grid[y][x - 1] === TERRAIN.AIR && leftPressure < currentPressure - 1) {
            grid[y][x] = TERRAIN.AIR;
            grid[y][x - 1] = TERRAIN.WATER;
          } else if (grid[y][x + 1] === TERRAIN.AIR && rightPressure < currentPressure - 1) {
            grid[y][x] = TERRAIN.AIR;
            grid[y][x + 1] = TERRAIN.WATER;
          }
          // Equal pressure - random flow
          else if (Math.random() < 0.2) {
            const dir = Math.random() < 0.5 ? -1 : 1;
            if (isValid(x + dir, y) && grid[y][x + dir] === TERRAIN.AIR) {
              grid[y][x] = TERRAIN.AIR;
              grid[y][x + dir] = TERRAIN.WATER;
            }
          }
        }
        
        // High pressure erodes terrain below
        if (currentPressure > 5 && Math.random() < 0.01) {
          if (isValid(x, y + 1)) {
            erode(x, y + 1);
          }
        }
      }
    }
  }
  
  // Sand falls
  for (let y = GRID_HEIGHT - 2; y >= 0; y--) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (grid[y][x] === TERRAIN.SAND) {
        if (isValid(x, y + 1) && grid[y + 1][x] === TERRAIN.AIR) {
          grid[y][x] = TERRAIN.AIR;
          grid[y + 1][x] = TERRAIN.SAND;
        } else if (isValid(x, y + 1) && grid[y + 1][x] === TERRAIN.WATER) {
          // Sand displaces water
          grid[y][x] = TERRAIN.WATER;
          grid[y + 1][x] = TERRAIN.SAND;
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
      
      ctx.fillStyle = COLORS[cell];
      ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
    }
  }
  
  // Draw water particles
  ctx.fillStyle = COLORS[TERRAIN.WATER];
  for (let particle of waterParticles) {
    ctx.fillRect(
      Math.floor(particle.x * cellSize),
      Math.floor(particle.y * cellSize),
      cellSize,
      cellSize
    );
  }
  
  // Draw selected cell indicator
  if (selectedCell) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.strokeRect(
      selectedCell.x * cellSize,
      selectedCell.y * cellSize,
      cellSize,
      cellSize
    );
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
  
  if (Math.random() < 0.3) {
    updateStaticWater();
  }
  
  render();
  requestAnimationFrame(gameLoop);
}

init();