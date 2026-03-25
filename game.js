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
  DRAIN: 5,
  MUD: 6
};

// Colors
const COLORS = {
  [TERRAIN.AIR]: '#1a1a1a',
  [TERRAIN.DIRT]: '#5d4e37',
  [TERRAIN.STONE]: '#888',
  [TERRAIN.WATER]: '#4a90e2',
  [TERRAIN.SOURCE]: '#6aa7f0',
  [TERRAIN.DRAIN]: '#e24a4a',
  [TERRAIN.MUD]: '#3d3020'
};

// Stability values (how resistant to erosion)
const STABILITY = {
  [TERRAIN.DIRT]: 3,
  [TERRAIN.STONE]: 8,
  [TERRAIN.MUD]: 1
};

// Game state
let grid = [];
let waterParticles = [];
let sourcePos = null;
let drainPos = null;
let currentTool = 'dig';
let waterCollected = 0;
let totalWaterSpawned = 0;
let isMouseDown = false;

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
  waterParticles = [];
  waterCollected = 0;
  totalWaterSpawned = 0;
  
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
  
  // Place drain (bottom area)
  drainPos = {
    x: Math.floor(10 + Math.random() * (GRID_WIDTH - 20)),
    y: GRID_HEIGHT - Math.floor(3 + Math.random() * 3)
  };
  grid[drainPos.y][drainPos.x] = TERRAIN.DRAIN;
  
  // Clear area around drain
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = drainPos.x + dx;
      const ny = drainPos.y + dy;
      if (isValid(nx, ny) && !(dx === 0 && dy === 0)) {
        grid[ny][nx] = TERRAIN.AIR;
      }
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
  handleMove(e);
}

function handleMove(e) {
  if (!isMouseDown) return;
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
  
  const x = Math.floor((clientX - rect.left) / cellSize);
  const y = Math.floor((clientY - rect.top) / cellSize);
  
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
  
  if (cell === TERRAIN.SOURCE || cell === TERRAIN.DRAIN) return;
  
  if (currentTool === 'dig') {
    if (cell !== TERRAIN.AIR && cell !== TERRAIN.WATER) {
      grid[y][x] = TERRAIN.AIR;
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
    totalWaterSpawned++;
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
    
    // Check drain
    if (gridX === drainPos.x && gridY === drainPos.y) {
      waterCollected++;
      continue;
    }
    
    // Out of bounds
    if (!isValid(gridX, gridY)) {
      continue;
    }
    
    const cell = grid[gridY][gridX];
    
    // Hit solid terrain
    if (cell === TERRAIN.DIRT || cell === TERRAIN.STONE || cell === TERRAIN.MUD) {
      // Bounce/settle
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
      
      // Erode terrain
      if (Math.random() < 0.02) {
        erode(gridX, gridY);
      }
      
      particle.y = gridY - 0.1;
    }
    
    // Check if settled (place as static water)
    if (Math.abs(particle.vy) < 0.1 && Math.abs(particle.vx) < 0.1) {
      if (isValid(gridX, gridY) && grid[gridY][gridX] === TERRAIN.AIR) {
        grid[gridY][gridX] = TERRAIN.WATER;
      }
      continue;
    }
    
    newParticles.push(particle);
  }
  
  waterParticles = newParticles;
}

function erode(x, y) {
  const cell = grid[y][x];
  
  if (cell === TERRAIN.DIRT) {
    if (Math.random() < 0.3) {
      grid[y][x] = TERRAIN.MUD;
    } else {
      grid[y][x] = TERRAIN.AIR;
    }
    checkStability(x, y);
  } else if (cell === TERRAIN.STONE && Math.random() < 0.05) {
    grid[y][x] = TERRAIN.DIRT;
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
      if (cell === TERRAIN.DIRT || cell === TERRAIN.MUD) {
        const below = isValid(nx, ny + 1) ? grid[ny + 1][nx] : TERRAIN.STONE;
        const hasSupport = below === TERRAIN.DIRT || below === TERRAIN.STONE || below === TERRAIN.MUD;
        
        if (!hasSupport && Math.random() < 0.4) {
          grid[ny][nx] = TERRAIN.AIR;
          
          // Mudslide effect
          if (cell === TERRAIN.MUD && Math.random() < 0.7) {
            if (isValid(nx, ny + 1) && grid[ny + 1][nx] === TERRAIN.AIR) {
              grid[ny + 1][nx] = TERRAIN.MUD;
            }
          }
        }
      }
    }
  }
}

function updateStaticWater() {
  // Make static water flow
  for (let y = GRID_HEIGHT - 2; y >= 0; y--) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      if (grid[y][x] === TERRAIN.WATER) {
        // Try to flow down
        if (isValid(x, y + 1) && grid[y + 1][x] === TERRAIN.AIR) {
          grid[y][x] = TERRAIN.AIR;
          grid[y + 1][x] = TERRAIN.WATER;
        }
        // Try to flow sideways
        else if (Math.random() < 0.3) {
          const dir = Math.random() < 0.5 ? -1 : 1;
          if (isValid(x + dir, y) && grid[y][x + dir] === TERRAIN.AIR) {
            grid[y][x] = TERRAIN.AIR;
            grid[y][x + dir] = TERRAIN.WATER;
          }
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
  
  // Update UI
  const percentage = totalWaterSpawned > 0 
    ? Math.floor((waterCollected / totalWaterSpawned) * 100) 
    : 0;
  scoreEl.textContent = percentage + '%';
  
  if (percentage >= 50) {
    statusEl.textContent = 'Success! Water flowing';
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