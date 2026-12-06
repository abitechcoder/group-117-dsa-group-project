// Self-contained QR Code encoder (ISO/IEC 18004, Byte mode, ECC Level M, Versions 1-10).
// No external dependencies.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecCount) {
  let poly = [1];
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i += 1) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// Version 1..10, ECC Level M: [totalDataCodewords, ecPerBlock, [[count, dataPerBlock], ...]]
const VERSION_TABLE_M = {
  1: [16, 10, [[1, 16]]],
  2: [28, 16, [[1, 28]]],
  3: [44, 26, [[1, 44]]],
  4: [64, 18, [[2, 32]]],
  5: [86, 24, [[2, 43]]],
  6: [108, 16, [[4, 27]]],
  7: [124, 18, [[4, 31]]],
  8: [154, 22, [[2, 38], [2, 39]]],
  9: [182, 22, [[3, 36], [2, 37]]],
  10: [216, 26, [[4, 43], [1, 44]]],
};

const ALIGNMENT_POSITIONS = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50],
};

function selectVersion(byteLength) {
  for (let v = 1; v <= 10; v += 1) {
    const [totalData] = VERSION_TABLE_M[v];
    const countBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + countBits + byteLength * 8;
    if (neededBits <= totalData * 8) return v;
  }
  throw new Error('Data is too long for QR code versions 1-10.');
}

function encodeDataCodewords(bytes, version) {
  const [totalData] = VERSION_TABLE_M[version];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalData * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < totalData) {
    codewords.push(pads[padIdx % 2]);
    padIdx += 1;
  }
  return Uint8Array.from(codewords);
}

function interleaveBlocks(data, version) {
  const [, ecPerBlock, groups] = VERSION_TABLE_M[version];
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;

  for (const [count, size] of groups) {
    for (let i = 0; i < count; i += 1) {
      const slice = data.slice(offset, offset + size);
      offset += size;
      dataBlocks.push(slice);
      ecBlocks.push(rsRemainder(slice, ecPerBlock));
    }
  }

  const out = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i += 1) {
    for (const b of dataBlocks) {
      if (i < b.length) out.push(b[i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (const b of ecBlocks) {
      out.push(b[i]);
    }
  }
  return out;
}

function createMatrix(size) {
  return {
    size,
    modules: Array.from({ length: size }, () => new Uint8Array(size)),
    reserved: Array.from({ length: size }, () => new Uint8Array(size)),
  };
}

function setModule(m, r, c, dark, isReserved = true) {
  m.modules[r][c] = dark ? 1 : 0;
  if (isReserved) m.reserved[r][c] = 1;
}

function drawFinder(m, top, left) {
  for (let dr = -1; dr <= 7; dr += 1) {
    for (let dc = -1; dc <= 7; dc += 1) {
      const r = top + dr;
      const c = left + dc;
      if (r < 0 || r >= m.size || c < 0 || c >= m.size) continue;
      const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
      const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
      const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
      setModule(m, r, c, inOuter && (onBorder || inCenter), true);
    }
  }
}

function drawAlignment(m, centerR, centerC) {
  for (let dr = -2; dr <= 2; dr += 1) {
    for (let dc = -2; dc <= 2; dc += 1) {
      const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
      setModule(m, centerR + dr, centerC + dc, dark, true);
    }
  }
}

function bchFormatInfo(maskPattern) {
  // ECC Level M = 00
  const data = (0b00 << 3) | maskPattern;
  let rem = data << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersionInfo(version) {
  let rem = version << 12;
  const poly = 0x1f25;
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function setupFunctionPatterns(m, version) {
  const s = m.size;
  drawFinder(m, 0, 0);
  drawFinder(m, 0, s - 7);
  drawFinder(m, s - 7, 0);

  for (let i = 8; i < s - 8; i += 1) {
    const dark = i % 2 === 0;
    setModule(m, 6, i, dark, true);
    setModule(m, i, 6, dark, true);
  }

  const aligns = ALIGNMENT_POSITIONS[version];
  for (const r of aligns) {
    for (const c of aligns) {
      if (m.reserved[r][c]) continue;
      drawAlignment(m, r, c);
    }
  }

  setModule(m, 4 * version + 9, 8, true, true);

  // Reserve format info areas
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      m.reserved[8][i] = 1;
      m.reserved[i][8] = 1;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    m.reserved[8][s - 1 - i] = 1;
    m.reserved[s - 1 - i][8] = 1;
  }

  if (version >= 7) {
    const vBits = bchVersionInfo(version);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((vBits >>> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = s - 11 + (i % 3);
      setModule(m, r, c, dark, true);
      setModule(m, c, r, dark, true);
    }
  }
}

function placeDataBits(m, codewords) {
  const s = m.size;
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let col = s - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < s; step += 1) {
      const r = upward ? s - 1 - step : step;
      for (const c of [col, col - 1]) {
        if (m.reserved[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const byte = codewords[bitIdx >>> 3];
          dark = ((byte >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx += 1;
        }
        m.modules[r][c] = dark ? 1 : 0;
      }
    }
    upward = !upward;
  }
}

function maskCondition(pattern, r, c) {
  switch (pattern) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function applyMaskAndFormat(m, pattern) {
  const s = m.size;
  for (let r = 0; r < s; r += 1) {
    for (let c = 0; c < s; c += 1) {
      if (!m.reserved[r][c] && maskCondition(pattern, r, c)) {
        m.modules[r][c] ^= 1;
      }
    }
  }

  const fmt = bchFormatInfo(pattern);
  for (let i = 0; i <= 5; i += 1) setModule(m, 8, i, ((fmt >>> i) & 1) === 1, true);
  setModule(m, 8, 7, ((fmt >>> 6) & 1) === 1, true);
  setModule(m, 8, 8, ((fmt >>> 7) & 1) === 1, true);
  setModule(m, 7, 8, ((fmt >>> 8) & 1) === 1, true);
  for (let i = 9; i < 15; i += 1) setModule(m, 14 - i, 8, ((fmt >>> i) & 1) === 1, true);

  for (let i = 0; i < 8; i += 1) setModule(m, s - 1 - i, 8, ((fmt >>> i) & 1) === 1, true);
  for (let i = 8; i < 15; i += 1) setModule(m, 8, s - 15 + i, ((fmt >>> i) & 1) === 1, true);
}

function penaltyScore(modules) {
  const s = modules.length;
  let score = 0;

  // Rule 1: 5+ consecutive same-color modules in row/col
  for (let r = 0; r < s; r += 1) {
    let runR = 1;
    let runC = 1;
    for (let c = 1; c < s; c += 1) {
      if (modules[r][c] === modules[r][c - 1]) {
        runR += 1;
        if (runR === 5) score += 3;
        else if (runR > 5) score += 1;
      } else runR = 1;

      if (modules[c][r] === modules[c - 1][r]) {
        runC += 1;
        if (runC === 5) score += 3;
        else if (runC > 5) score += 1;
      } else runC = 1;
    }
  }

  // Rule 2: 2x2 blocks
  for (let r = 0; r < s - 1; r += 1) {
    for (let c = 0; c < s - 1; c += 1) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Rule 4: dark ratio
  let darkCount = 0;
  for (let r = 0; r < s; r += 1) {
    for (let c = 0; c < s; c += 1) darkCount += modules[r][c];
  }
  const pct = (darkCount * 100) / (s * s);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;
  return score;
}

export function encodeQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text));
  const version = selectVersion(bytes.length);
  const data = encodeDataCodewords(bytes, version);
  const codewords = interleaveBlocks(data, version);
  const size = 17 + version * 4;

  let bestModules = null;
  let bestScore = Infinity;

  for (let pattern = 0; pattern < 8; pattern += 1) {
    const m = createMatrix(size);
    setupFunctionPatterns(m, version);
    placeDataBits(m, codewords);
    applyMaskAndFormat(m, pattern);
    const score = penaltyScore(m.modules);
    if (score < bestScore) {
      bestScore = score;
      bestModules = m.modules;
    }
  }

  return bestModules;
}

/**
 * Creates an accessible SVG DOM element containing the QR code for `text`.
 * @param {string} text
 * @param {{ size?: number, label?: string }} [options]
 * @returns {SVGSVGElement}
 */
export function createQrSvgElement(text, { size = 152, label = 'Ticket QR code' } = {}) {
  const matrix = encodeQrMatrix(text);
  const quiet = 4;
  const dim = matrix.length + quiet * 2;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${dim} ${dim}`);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.setAttribute('shape-rendering', 'crispEdges');

  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('width', String(dim));
  bg.setAttribute('height', String(dim));
  bg.setAttribute('fill', '#ffffff');
  svg.appendChild(bg);

  let d = '';
  for (let r = 0; r < matrix.length; r += 1) {
    for (let c = 0; c < matrix.length; c += 1) {
      if (matrix[r][c]) {
        d += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#102a43');
  svg.appendChild(path);

  return svg;
}
