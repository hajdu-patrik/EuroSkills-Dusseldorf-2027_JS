// Wind direction labels and vectors. (dx, dy) points towards the side the wind comes from (y grows downwards)
export const WIND_DIRECTIONS = {
  North: { dx: 0, dy: -1, label: 'North (N)', arrow: '↓' }, // Up to down wind
  South: { dx: 0, dy: 1, label: 'South (S)', arrow: '↑' },  // Down to up wind
  East:  { dx: 1, dy: 0, label: 'East (E)', arrow: '←' },   // Right to left wind
  West:  { dx: -1, dy: 0, label: 'West (W)', arrow: '→' }   // Left to right wind
};

// Coordinate -> cell lookup, indexed once per distinct `cells` array reference instead of doing a
// linear scan on every lookup. calculateWindSpeed calls this up to 10x per cell (400 cells x 10 = up
// to 4000 lookups per full recompute), so an O(n) `.find()` here made a full recompute effectively
// O(400 x 10 x 400) instead of the intended O(400 x 5). WeakMap keys on the array object itself, so
// the cached index is naturally dropped once that cells array is replaced (no manual invalidation).
const cellIndexCache = new WeakMap();
const getCellIndex = (cells) => {
  let index = cellIndexCache.get(cells);
  if (!index) {
    index = new Map();
    for (const c of cells) index.set(c.x + ',' + c.y, c);
    cellIndexCache.set(cells, index);
  }
  return index;
};

// Exported so callers with their own neighbor-lookup logic (e.g. MapEditor's turbine-placement
// validity check) can reuse the same cached index instead of scanning the cells array themselves.
export const indexCellsByCoord = getCellIndex;

// Helper function to get a cell by coordinates
const getCellAt = (cells, x, y) => {
  if (x < 0 || x >= 20 || y < 0 || y >= 20) {
    return { type: 'Grass', hasTurbine: false };
  }
  return getCellIndex(cells).get(x + ',' + y);
};

// Wind speed calculation for each cell
export const calculateWindSpeed = (cell, allCells, baseSpeed, directionKey) => {
  const dir = WIND_DIRECTIONS[directionKey];
  let modifier = 0;
  let reasons = [];
  
  // 1. Rule: Lake effect (+20% if a lake is within 2 cells upwind)
  for (let i = 1; i <= 2; i++) {
    const neighbor = getCellAt(allCells, cell.x + (dir.dx * i), cell.y + (dir.dy * i));
    if (neighbor.type === 'Lake') {
      modifier += 0.2;
      reasons.push('Lake effect (+20%)');
      break; 
    }
  }

  // 2. Rule: Mountain effect (-30% if a mountain is within 5 cells upwind)
  for (let i = 1; i <= 5; i++) {
    const neighbor = getCellAt(allCells, cell.x + (dir.dx * i), cell.y + (dir.dy * i));
    if (neighbor.type === 'Mountain') {
      modifier -= 0.3;
      reasons.push('Mountain shadow (-30%)');
      break;
    }
  }

  // 3. Rule: Wake zone (-15% if another turbine is within 3 cells upwind)
  for (let i = 1; i <= 3; i++) {
    const neighbor = getCellAt(allCells, cell.x + (dir.dx * i), cell.y + (dir.dy * i));
    if (neighbor.hasTurbine && neighbor !== cell) {
      modifier -= 0.15;
      reasons.push('Turbine wake zone (-15%)');
      break;
    }
  }

  // Resulting speed
  const finalSpeed = baseSpeed * (1 + modifier);
  
  return {
    speed: Math.max(0, finalSpeed),
    modifier: modifier,
    reasons: reasons
  };
};

// Power calculation
export const calculatePower = (windSpeed) => {
  const v = windSpeed;
  const v_cut_in = 3;
  const v_rated = 12;
  const v_cut_out = 25;
  const p_rated = 1500;

  if (v < v_cut_in) return 0;
  if (v >= v_cut_out) return 0;
  if (v >= v_rated && v < v_cut_out) return p_rated;

  const term = (v - v_cut_in) / (v_rated - v_cut_in);
  return p_rated * Math.pow(term, 3);
};