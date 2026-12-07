import {
  getCircularSpeed,
  getPropulsionScale,
  getSurfaceZoneAtAngle,
  normalizeAngle,
  PANEL_MATERIALS,
} from './config';
import { getUnlockedPassives, PARTS } from './parts';
import {
  AnchorRef,
  CraftBlueprint,
  CraftStats,
  FlightPlan,
  FlightPlanEstimate,
  ScaleConfig,
} from './types';

export function rotatePoint(x: number, y: number, angle: number): { x: number; y: number } {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return { x: x * c - y * s, y: x * s + y * c };
}

export interface PartConnectionSeam {
  uidA: string;
  uidB: string;
  x: number; // midpoint in craft-local meters
  y: number;
  angle: number; // seam tangent angle in radians (collar runs along this line!)
  spanWidth: number; // collar width along the seam
  kind: 'fuel_collar' | 'mount_collar';
}

/**
 * Finds flush hardpoint-to-hardpoint joints between placed rocket/collector block parts
 * (explicitly ignoring trusses and freeform panels) so we can render cohesive interstage collars.
 */
export function computePartConnections(
  parts: { uid: string; defId: string; x: number; y: number; rotation: number }[]
): PartConnectionSeam[] {
  const seams: PartConnectionSeam[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < parts.length; i++) {
    const pa = parts[i];
    const defA = PARTS[pa.defId];
    if (!defA) continue;
    for (let j = i + 1; j < parts.length; j++) {
      const pb = parts[j];
      const defB = PARTS[pb.defId];
      if (!defB) continue;

      const pairKey = `${pa.uid}|${pb.uid}`;
      if (seenPairs.has(pairKey)) continue;

      let bestDist = 0.24;
      let bestMid: { x: number; y: number; nx: number; ny: number } | null = null;
      let matchedSpanA = Math.min(defA.width, defA.height);
      let matchedSpanB = Math.min(defB.width, defB.height);

      for (const hpA of defA.hardpoints) {
        const ra = rotatePoint(hpA.x, hpA.y, pa.rotation);
        const ax = pa.x + ra.x;
        const ay = pa.y + ra.y;
        for (const hpB of defB.hardpoints) {
          const rb = rotatePoint(hpB.x, hpB.y, pb.rotation);
          const bx = pb.x + rb.x;
          const by = pb.y + rb.y;
          const d = Math.hypot(ax - bx, ay - by);
          if (d < bestDist) {
            bestDist = d;
            // Derive seam face normal directly from the mating hardpoint's outward face on part A
            // so side-mounted blocks on upper/lower tank hardpoints stay crisp & flush (never tilted!)
            const normXRatio = defA.width > 0 ? Math.abs(hpA.x) / (defA.width * 0.5) : 0;
            const normYRatio = defA.height > 0 ? Math.abs(hpA.y) / (defA.height * 0.5) : 0;
            let localNx = 0;
            let localNy = 1;
            if (normXRatio >= normYRatio && Math.abs(hpA.x) > 0.01) {
              localNx = Math.sign(hpA.x);
              localNy = 0;
            } else if (Math.abs(hpA.y) > 0.01) {
              localNx = 0;
              localNy = Math.sign(hpA.y);
            }
            const rotN = rotatePoint(localNx, localNy, pa.rotation);
            bestMid = { x: (ax + bx) * 0.5, y: (ay + by) * 0.5, nx: rotN.x, ny: rotN.y };
            // Estimate mating face width from which local side the hardpoint sits on
            matchedSpanA = Math.abs(localNy) > 0.5 ? defA.width : defA.height;
            const normBX = defB.width > 0 ? Math.abs(hpB.x) / (defB.width * 0.5) : 0;
            const normBY = defB.height > 0 ? Math.abs(hpB.y) / (defB.height * 0.5) : 0;
            matchedSpanB = normBY >= normBX ? defB.width : defB.height;
          }
        }
      }

      if (bestMid) {
        seenPairs.add(pairKey);
        const seamAngle = Math.atan2(bestMid.ny, bestMid.nx) + Math.PI * 0.5;
        const spanWidth = Math.max(0.42, Math.min(matchedSpanA, matchedSpanB) * 0.86);
        const isCoreStage =
          (defA.category === 'pod' || defA.category === 'tank' || defA.category === 'engine' || defA.category === 'decoupler' || defA.category === 'rcs') &&
          (defB.category === 'pod' || defB.category === 'tank' || defB.category === 'engine' || defB.category === 'decoupler' || defB.category === 'rcs');
        seams.push({
          uidA: pa.uid,
          uidB: pb.uid,
          x: bestMid.x,
          y: bestMid.y,
          angle: seamAngle,
          spanWidth,
          kind: isCoreStage ? 'fuel_collar' : 'mount_collar',
        });
      }
    }
  }

  return seams;
}

export function getBlueprintAnchors(bp: CraftBlueprint, ignoreUids?: Set<string>): {
  x: number;
  y: number;
  source: 'hardpoint' | 'panel' | 'truss';
  accepts: ('rocket' | 'collector' | 'structure')[];
}[] {
  const out: {
    x: number;
    y: number;
    source: 'hardpoint' | 'panel' | 'truss';
    accepts: ('rocket' | 'collector' | 'structure')[];
  }[] = [];

  const pushUnique = (
    x: number,
    y: number,
    source: 'hardpoint' | 'panel' | 'truss',
    accepts: ('rocket' | 'collector' | 'structure')[]
  ) => {
    const existing = out.find((a) => Math.hypot(a.x - x, a.y - y) < 0.16);
    if (!existing) {
      out.push({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), source, accepts });
    }
  };

  for (const part of bp.parts) {
    if (ignoreUids?.has(part.uid)) continue;
    const def = PARTS[part.defId];
    if (!def) continue;
    for (const hp of def.hardpoints) {
      const r = rotatePoint(hp.x, hp.y, part.rotation);
      pushUnique(part.x + r.x, part.y + r.y, 'hardpoint', hp.accepts);
    }
  }

  for (const p of bp.panels) {
    if (ignoreUids?.has(p.uid)) continue;
    pushUnique(p.a.x, p.a.y, 'panel', ['structure', 'collector']);
    pushUnique(p.b.x, p.b.y, 'panel', ['structure', 'collector']);
  }

  for (const t of bp.trusses) {
    if (ignoreUids?.has(t.uid)) continue;
    pushUnique(t.a.x, t.a.y, 'truss', ['structure', 'collector']);
    pushUnique(t.b.x, t.b.y, 'truss', ['structure', 'collector']);
  }

  return out;
}

export function getPanelMassAndCost(
  a: AnchorRef,
  b: AnchorRef,
  materialId: keyof typeof PANEL_MATERIALS,
  thickness: number
): { length: number; mass: number; cost: number; maxHp: number } {
  const mat = PANEL_MATERIALS[materialId];
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const thickUnits = thickness / 0.1;
  const mass = Math.max(4, length * mat.densityPerMeter * thickUnits);
  const cost = Math.round(length * mat.costPerMeter * (0.65 + 0.35 * thickUnits));
  const maxHp = Math.round(mat.hpPerThickness * (0.6 + thickness * 2.5));
  return { length, mass, cost, maxHp };
}

export function getTrussMassAndCost(a: AnchorRef, b: AnchorRef): { length: number; mass: number; cost: number } {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  return {
    length,
    mass: Math.max(2, length * 4.5),
    cost: Math.max(8, Math.round(length * 10)),
  };
}

export interface StructuralNode {
  uid: string;
  isRoot: boolean;
  kind: 'part' | 'panel' | 'truss';
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
  a?: { x: number; y: number };
  b?: { x: number; y: number };
}

function pointDistToBox(
  px: number,
  py: number,
  box: { cx: number; cy: number; w: number; h: number; rotation: number }
): number {
  const dx = px - box.cx;
  const dy = py - box.cy;
  const c = Math.cos(-box.rotation);
  const s = Math.sin(-box.rotation);
  const lx = dx * c - dy * s;
  const ly = dx * s + dy * c;
  const hw = box.w * 0.5;
  const hh = box.h * 0.5;
  const cx = Math.max(-hw, Math.min(hw, lx));
  const cy = Math.max(-hh, Math.min(hh, ly));
  return Math.hypot(lx - cx, ly - cy);
}

function pointDistToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-8) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const ccw = (p1x: number, p1y: number, p2x: number, p2y: number, p3x: number, p3y: number) =>
    (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
  return (
    ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy) &&
    ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy)
  );
}

function segmentsMinDist(
  a1: { x: number; y: number },
  b1: { x: number; y: number },
  a2: { x: number; y: number },
  b2: { x: number; y: number }
): number {
  if (segmentsIntersect(a1.x, a1.y, b1.x, b1.y, a2.x, a2.y, b2.x, b2.y)) return 0;
  return Math.min(
    pointDistToSegment(a1.x, a1.y, a2.x, a2.y, b2.x, b2.y),
    pointDistToSegment(b1.x, b1.y, a2.x, a2.y, b2.x, b2.y),
    pointDistToSegment(a2.x, a2.y, a1.x, a1.y, b1.x, b1.y),
    pointDistToSegment(b2.x, b2.y, a1.x, a1.y, b1.x, b1.y)
  );
}

function boxSamplePoints(box: StructuralNode): { x: number; y: number }[] {
  const hw = box.w * 0.5;
  const hh = box.h * 0.5;
  const pts = [
    { x: 0, y: 0 },
    { x: -hw, y: -hh },
    { x: hw, y: -hh },
    { x: hw, y: hh },
    { x: -hw, y: hh },
    { x: 0, y: -hh },
    { x: 0, y: hh },
    { x: -hw, y: 0 },
    { x: hw, y: 0 },
  ];
  return pts.map((p) => {
    const r = rotatePoint(p.x, p.y, box.rotation);
    return { x: box.cx + r.x, y: box.cy + r.y };
  });
}

export function areStructuralNodesConnected(a: StructuralNode, b: StructuralNode, tol = 0.34): boolean {
  const aSeg = a.a && a.b;
  const bSeg = b.a && b.b;

  if (aSeg && bSeg) {
    return segmentsMinDist(a.a!, a.b!, b.a!, b.b!) <= tol;
  }

  if (aSeg && !bSeg) {
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const px = a.a!.x + (a.b!.x - a.a!.x) * t;
      const py = a.a!.y + (a.b!.y - a.a!.y) * t;
      if (pointDistToBox(px, py, b) <= tol) return true;
    }
    return false;
  }

  if (!aSeg && bSeg) {
    return areStructuralNodesConnected(b, a, tol);
  }

  // Box vs Box
  for (const pt of boxSamplePoints(a)) {
    if (pointDistToBox(pt.x, pt.y, b) <= tol) return true;
  }
  for (const pt of boxSamplePoints(b)) {
    if (pointDistToBox(pt.x, pt.y, a) <= tol) return true;
  }
  return false;
}

/**
 * BFS structural connectivity from intact Command Pod root(s).
 * Returns the set of UIDs that remain structurally attached to the core craft.
 */
export function findStructurallyConnectedUids(nodes: StructuralNode[]): Set<string> {
  const connected = new Set<string>();
  const queue: StructuralNode[] = [];

  for (const n of nodes) {
    if (n.isRoot) {
      connected.add(n.uid);
      queue.push(n);
    }
  }
  if (queue.length === 0 && nodes.length > 0) {
    connected.add(nodes[0].uid);
    queue.push(nodes[0]);
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const cand of nodes) {
      if (connected.has(cand.uid)) continue;
      if (areStructuralNodesConnected(cur, cand)) {
        connected.add(cand.uid);
        queue.push(cand);
      }
    }
  }

  return connected;
}

export function getBlueprintStructuralNodes(bp: CraftBlueprint): StructuralNode[] {
  const nodes: StructuralNode[] = [];
  for (const p of bp.parts) {
    const def = PARTS[p.defId];
    if (!def) continue;
    nodes.push({
      uid: p.uid,
      isRoot: def.category === 'pod',
      kind: 'part',
      cx: p.x,
      cy: p.y,
      w: def.width,
      h: def.height,
      rotation: p.rotation,
    });
  }
  for (const t of bp.trusses) {
    const len = Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y);
    nodes.push({
      uid: t.uid,
      isRoot: false,
      kind: 'truss',
      cx: (t.a.x + t.b.x) * 0.5,
      cy: (t.a.y + t.b.y) * 0.5,
      w: len,
      h: 0.18,
      rotation: Math.atan2(t.b.y - t.a.y, t.b.x - t.a.x),
      a: t.a,
      b: t.b,
    });
  }
  for (const pan of bp.panels) {
    const len = Math.hypot(pan.b.x - pan.a.x, pan.b.y - pan.a.y);
    nodes.push({
      uid: pan.uid,
      isRoot: false,
      kind: 'panel',
      cx: (pan.a.x + pan.b.x) * 0.5,
      cy: (pan.a.y + pan.b.y) * 0.5,
      w: len,
      h: pan.thickness,
      rotation: Math.atan2(pan.b.y - pan.a.y, pan.b.x - pan.a.x),
      a: pan.a,
      b: pan.b,
    });
  }
  return nodes;
}

interface Obb2D {
  cx: number;
  cy: number;
  hw: number;
  hh: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
}

function makeObb(cx: number, cy: number, w: number, h: number, rotation: number, shrink = 0.08): Obb2D {
  const c = Math.cos(rotation);
  const s = Math.sin(rotation);
  return {
    cx,
    cy,
    hw: Math.max(0.06, w * 0.5 - shrink),
    hh: Math.max(0.06, h * 0.5 - shrink),
    ux: c,
    uy: s,
    vx: -s,
    vy: c,
  };
}

function obbsOverlap(a: Obb2D, b: Obb2D): boolean {
  const dx = b.cx - a.cx;
  const dy = b.cy - a.cy;
  const axes: [number, number][] = [
    [a.ux, a.uy],
    [a.vx, a.vy],
    [b.ux, b.uy],
    [b.vx, b.vy],
  ];
  for (const [ax, ay] of axes) {
    const dist = Math.abs(dx * ax + dy * ay);
    const ra = a.hw * Math.abs(a.ux * ax + a.uy * ay) + a.hh * Math.abs(a.vx * ax + a.vy * ay);
    const rb = b.hw * Math.abs(b.ux * ax + b.uy * ay) + b.hh * Math.abs(b.vx * ax + b.vy * ay);
    if (dist >= ra + rb) return false;
  }
  return true;
}

/**
 * Returns the UIDs of `rootPartUid` plus all downstream parts, trusses, and panels
 * attached to it (KSP-style VAB subtree selection).
 * If `rootPartUid` is the Command Pod (or if removing it leaves nothing rooted),
 * selects the entire connected craft so you can reposition the whole ship.
 */
export function getAttachedSubtreeUids(bp: CraftBlueprint, rootPartUid: string): Set<string> {
  const pickedPart = bp.parts.find((p) => p.uid === rootPartUid);
  if (!pickedPart) return new Set();
  const pickedDef = PARTS[pickedPart.defId];
  const allNodes = getBlueprintStructuralNodes(bp);

  // Clicking the Command Pod moves the whole craft together
  if (pickedDef?.category === 'pod') {
    return new Set(allNodes.map((n) => n.uid));
  }

  // Run BFS from the Command Pod(s) WITH the clicked part temporarily removed.
  // Any node still reachable from the Pod stays put; everything orphaned moves with the clicked part!
  const remainingNodes = allNodes.filter((n) => n.uid !== rootPartUid);
  const hasPod = remainingNodes.some((n) => n.isRoot);
  if (!hasPod) {
    return new Set(allNodes.map((n) => n.uid));
  }

  const stillAnchored = findStructurallyConnectedUids(remainingNodes);
  const moving = new Set<string>([rootPartUid]);

  for (const n of remainingNodes) {
    if (!stillAnchored.has(n.uid)) {
      moving.add(n.uid);
    }
  }

  return moving;
}

/**
 * Checks whether placing a part at (x, y, rotation) overlaps inside any existing placed part.
 * Uses a 0.09m inset clearance so adjacent flush-snapped parts are always permitted.
 * Optionally ignores a set of part UIDs (used when moving an existing subtree!).
 */
export function doesPartOverlapBlueprint(
  bp: CraftBlueprint,
  defId: string,
  x: number,
  y: number,
  rotation: number,
  ignoreUids?: Set<string>
): boolean {
  const def = PARTS[defId];
  if (!def) return false;
  const cand = makeObb(x, y, def.width, def.height, rotation, 0.09);

  for (const existing of bp.parts) {
    if (ignoreUids?.has(existing.uid)) continue;
    const edef = PARTS[existing.defId];
    if (!edef) continue;
    const other = makeObb(existing.x, existing.y, edef.width, edef.height, existing.rotation, 0.09);
    if (obbsOverlap(cand, other)) return true;
  }
  return false;
}

/**
 * Prevents stacking duplicate panels or trusses directly on top of the same endpoints.
 */
export function isDuplicateSpan(
  list: { a: AnchorRef; b: AnchorRef }[],
  a: AnchorRef,
  b: AnchorRef
): boolean {
  for (const item of list) {
    const sameOrder = Math.hypot(item.a.x - a.x, item.a.y - a.y) < 0.22 && Math.hypot(item.b.x - b.x, item.b.y - b.y) < 0.22;
    const revOrder = Math.hypot(item.a.x - b.x, item.a.y - b.y) < 0.22 && Math.hypot(item.b.x - a.x, item.b.y - a.y) < 0.22;
    if (sameOrder || revOrder) return true;
  }
  return false;
}

export interface JointStressEntry {
  id: string;
  uid: string; // outer/supported fixture UID that would shear first under overload
  x: number;
  y: number;
  loadRatio: number; // 0..1.5+ (<0.55 safe, 0.55..0.95 strained, >0.95 critical!)
  severity: 'safe' | 'strained' | 'critical';
  kind: 'seam' | 'panel_root';
  braceCount: number;
}

export interface CraftStressReport {
  joints: JointStressEntry[];
  maxLoadRatio: number;
  overloadedUids: string[];
  launchG: number;
  archetypeLabel: string;
}

/**
 * Evaluates launch structural stress across every part seam and cantilevered wing panel!
 * Bending load scales directly with launch acceleration (thrust-to-weight) and outboard lever arm,
 * while structural trusses dramatically relieve bending moments — giving players clear feedback
 * before the pad and rewarding two distinct archetypes:
 *   - Gentle-engine wide-wing sweepers
 *   - High-TWR compact/truss-braced interceptors
 */
export function computeJointStressReport(
  bp: CraftBlueprint,
  scaleCfg: ScaleConfig,
  unlockedTechIds?: string[]
): CraftStressReport {
  const stats = computeCraftStats(bp, scaleCfg, unlockedTechIds);
  const { thrustMul } = getPropulsionScale(scaleCfg);
  const launchG = Math.max(1.0, stats.hasEngine ? stats.twr / Math.max(1, thrustMul) : 1.0);
  const joints: JointStressEntry[] = [];
  const overloadedSet = new Set<string>();

  const countNearbyTrusses = (jx: number, jy: number, outerX: number, outerY: number): number => {
    let count = 0;
    for (const tr of bp.trusses) {
      const midX = (tr.a.x + tr.b.x) * 0.5;
      const midY = (tr.a.y + tr.b.y) * 0.5;
      const nearJoint = Math.hypot(midX - jx, midY - jy) < 2.2;
      const spansOutboard =
        Math.hypot(tr.a.x - outerX, tr.a.y - outerY) < 1.8 ||
        Math.hypot(tr.b.x - outerX, tr.b.y - outerY) < 1.8;
      if (nearJoint || spansOutboard) count += 1;
    }
    return count;
  };

  // 1. Evaluate part-to-part connection seams
  const seams = computePartConnections(bp.parts);
  const partMap = new Map(bp.parts.map((p) => [p.uid, p]));

  for (const seam of seams) {
    const pA = partMap.get(seam.uidA);
    const pB = partMap.get(seam.uidB);
    if (!pA || !pB) continue;
    const dA = PARTS[pA.defId];
    const dB = PARTS[pB.defId];
    if (!dA || !dB) continue;

    // Identify whichever side sits further outboard laterally from rocket centerline
    const outerPart = Math.abs(pA.x) >= Math.abs(pB.x) ? pA : pB;
    const outerDef = PARTS[outerPart.defId]!;
    const sideSign = Math.sign(outerPart.x);
    const seamAbsX = Math.abs(seam.x);

    // Accumulate mass cantilevered outboard of this seam on the same flank
    let outboardMass = 0;
    let momentSum = 0;
    if (seamAbsX >= 0.42) {
      for (const op of bp.parts) {
        if (Math.sign(op.x) !== sideSign) continue;
        if (Math.abs(op.x) + 0.05 < seamAbsX) continue;
        const od = PARTS[op.defId];
        if (!od) continue;
        const m = od.mass + (od.fuelCapacity ?? 0);
        const arm = Math.max(0.35, Math.abs(op.x) - seamAbsX + 0.45);
        outboardMass += m;
        momentSum += m * arm;
      }
      for (const pan of bp.panels) {
        const px = (pan.a.x + pan.b.x) * 0.5;
        if (Math.sign(px) !== sideSign || Math.abs(px) < seamAbsX) continue;
        const { mass } = getPanelMassAndCost(pan.a, pan.b, pan.material, pan.thickness);
        const arm = Math.max(0.45, Math.abs(px) - seamAbsX + 0.6);
        outboardMass += mass;
        momentSum += mass * arm;
      }
    } else {
      // Inline vertical stack joint (compression load under launch thrust — very strong!)
      const m = outerDef.mass + (outerDef.fuelCapacity ?? 0);
      outboardMass = m * 0.35;
      momentSum = outboardMass * 0.42;
    }

    const braceCount = countNearbyTrusses(seam.x, seam.y, outerPart.x, outerPart.y);
    const braceRelief = 1 / (1 + braceCount * 0.9);
    const minHp = Math.min(dA.hp, dB.hp);
    const jointCapacity = Math.max(240, minHp * 2.55 * (seam.kind === 'fuel_collar' ? 1.45 : 1.0));
    const loadRatio = Number(((momentSum * launchG * braceRelief) / jointCapacity).toFixed(2));
    const severity: JointStressEntry['severity'] =
      loadRatio > 0.95 ? 'critical' : loadRatio >= 0.55 ? 'strained' : 'safe';

    if (loadRatio > 0.95) overloadedSet.add(outerPart.uid);
    joints.push({
      id: `seam_${seam.uidA}_${seam.uidB}`,
      uid: outerPart.uid,
      x: seam.x,
      y: seam.y,
      loadRatio,
      severity,
      kind: 'seam',
      braceCount,
    });
  }

  // 2. Evaluate cantilevered freeform scoop panels
  for (const pan of bp.panels) {
    const aDist = Math.abs(pan.a.x);
    const bDist = Math.abs(pan.b.x);
    const rootPt = aDist <= bDist ? pan.a : pan.b;
    const tipPt = aDist <= bDist ? pan.b : pan.a;
    const span = Math.hypot(pan.b.x - pan.a.x, pan.b.y - pan.a.y);
    const { mass, maxHp } = getPanelMassAndCost(pan.a, pan.b, pan.material, pan.thickness);
    const lever = Math.max(0.45, span * 0.5 + Math.max(0, Math.abs(tipPt.x) - Math.abs(rootPt.x)) * 0.35);
    const braceCount = countNearbyTrusses(rootPt.x, rootPt.y, tipPt.x, tipPt.y);
    // Triangulating a panel tip with a structural truss converts cantilever bending into axial compression
    const braceRelief = 1 / (1 + braceCount * 1.35);
    // Panel root capacity scales with actual panel structural HP (calibrated so braced starter scoops pass cleanly
    // while unbraced wide cantilevers under high-TWR boosters exceed 100% and snap on liftoff!)
    const panelCapacity = Math.max(180, maxHp * 3.1);
    const loadRatio = Number(
      (((mass * lever * (1 + span * 0.28) * launchG) * braceRelief) / panelCapacity).toFixed(2)
    );
    const severity: JointStressEntry['severity'] =
      loadRatio > 0.95 ? 'critical' : loadRatio >= 0.55 ? 'strained' : 'safe';

    if (loadRatio > 0.95) overloadedSet.add(pan.uid);
    joints.push({
      id: `panel_${pan.uid}`,
      uid: pan.uid,
      x: rootPt.x,
      y: rootPt.y,
      loadRatio,
      severity,
      kind: 'panel_root',
      braceCount,
    });
  }

  const maxLoadRatio = joints.reduce((m, j) => Math.max(m, j.loadRatio), 0);

  // Estimate overall craft width to suggest natural build archetype
  let maxSpanX = 0;
  for (const p of bp.parts) {
    const d = PARTS[p.defId];
    if (d) maxSpanX = Math.max(maxSpanX, Math.abs(p.x) + d.width * 0.5);
  }
  for (const pan of bp.panels) {
    maxSpanX = Math.max(maxSpanX, Math.abs(pan.a.x), Math.abs(pan.b.x));
  }
  const archetypeLabel =
    maxLoadRatio > 0.95
      ? 'Over-Stressed Frame (Add Trusses or Gentler Engine)'
      : maxSpanX >= 3.2 && launchG <= 2.3
        ? 'Gentle Wide-Wing Sweeper'
        : maxSpanX >= 3.2
          ? 'Braced Heavy Sweeper'
          : launchG >= 2.5
            ? 'High-TWR Orbital Interceptor'
            : 'Balanced Utility Rig';

  return {
    joints,
    maxLoadRatio,
    overloadedUids: [...overloadedSet],
    launchG,
    archetypeLabel,
  };
}

export function computeCraftStats(
  bp: CraftBlueprint,
  scaleCfg: ScaleConfig,
  unlockedTechIds?: string[]
): CraftStats {
  const { ispMul, thrustMul } = getPropulsionScale(scaleCfg);
  const passives = getUnlockedPassives(unlockedTechIds ?? []);
  let dryMass = 0;
  let fuelMass = 0;
  let totalThrust = 0;
  let thrustWeightedIsp = 0;
  let totalCost = 0;
  let sumMX = 0;
  let sumMY = 0;
  let sumTX = 0;
  let sumTY = 0;
  let netThrustDirX = 0;
  let netThrustDirY = 0;
  let minSpanX = 0;
  let maxSpanX = 0;
  let bluntPanelSpan = 0;
  let bluntCaptureParts = 0;

  let hasPod = false;
  let hasEngine = false;
  let hasChute = false;
  let hasGun = false;
  let hasMagnet = false;
  let hasSealedBay = false;
  let autopilotCapable = false;

  for (const placed of bp.parts) {
    const def = PARTS[placed.defId];
    if (!def) continue;
    const partWet = def.mass + (def.fuelCapacity ?? 0);
    dryMass += def.mass;
    fuelMass += def.fuelCapacity ?? 0;
    const partCost =
      def.id === 'cork_bumper' ? Math.round(def.cost * passives.corkCostMul) : def.cost;
    totalCost += partCost;
    sumMX += placed.x * partWet;
    sumMY += placed.y * partWet;

    if (def.category === 'pod') hasPod = true;
    if (def.autopilotCapable) autopilotCapable = true;
    if (def.chuteDrag) hasChute = true;
    if (def.toolType === 'gun' || def.toolType === 'laser') hasGun = true;
    if (def.toolType === 'magnet' || def.toolType === 'grapple') hasMagnet = true;
    if (def.sealed) hasSealedBay = true;

    if (def.thrust && def.isp) {
      hasEngine = true;
      const t = def.thrust * thrustMul;
      const isp = def.isp * ispMul * passives.orbitalDvMul;
      totalThrust += t;
      thrustWeightedIsp += t * isp;
      const dir = rotatePoint(0, 1, placed.rotation);
      sumTX += placed.x * t;
      sumTY += placed.y * t;
      netThrustDirX += dir.x * t;
      netThrustDirY += dir.y * t;
    }

    // Track projected frontal horizontal silhouette (stacked inline parts shield behind the nose!)
    const halfSpanX =
      0.5 * (Math.abs(def.width * Math.cos(placed.rotation)) + Math.abs(def.height * Math.sin(placed.rotation)));
    minSpanX = Math.min(minSpanX, placed.x - halfSpanX);
    maxSpanX = Math.max(maxSpanX, placed.x + halfSpanX);
    if (def.category === 'capture' || def.category === 'bay') {
      bluntCaptureParts += halfSpanX * 2 * 0.18;
    }
  }

  for (const t of bp.trusses) {
    const { mass, cost } = getTrussMassAndCost(t.a, t.b);
    dryMass += mass;
    totalCost += cost;
    sumMX += ((t.a.x + t.b.x) * 0.5) * mass;
    sumMY += ((t.a.y + t.b.y) * 0.5) * mass;
    minSpanX = Math.min(minSpanX, t.a.x, t.b.x);
    maxSpanX = Math.max(maxSpanX, t.a.x, t.b.x);
  }

  for (const p of bp.panels) {
    const { mass, cost } = getPanelMassAndCost(p.a, p.b, p.material, p.thickness);
    dryMass += mass;
    totalCost += p.material === 'cork' ? Math.round(cost * passives.corkCostMul) : cost;
    sumMX += ((p.a.x + p.b.x) * 0.5) * mass;
    sumMY += ((p.a.y + p.b.y) * 0.5) * mass;
    minSpanX = Math.min(minSpanX, p.a.x, p.b.x);
    maxSpanX = Math.max(maxSpanX, p.a.x, p.b.x);
    // Flat horizontal wing spans create far more aerodynamic drag than steeply angled swept funnels
    const dx = Math.abs(p.b.x - p.a.x);
    const dy = Math.abs(p.b.y - p.a.y);
    const len = Math.max(0.1, Math.hypot(dx, dy));
    const flatness = dx / len; // 1 = flat barn door, 0 = vertical needle
    bluntPanelSpan += dx * (0.28 + flatness * 0.35);
  }

  if (bp.isBootstrap) {
    totalCost = 0;
  }

  const wetMass = Math.max(1, dryMass + fuelMass);
  const effectiveIsp = totalThrust > 0 ? thrustWeightedIsp / totalThrust : 0;
  const deltaV =
    effectiveIsp > 0 && dryMass > 0 && fuelMass > 0
      ? effectiveIsp * Math.log(wetMass / dryMass)
      : 0;
  const twr = totalThrust / (wetMass * scaleCfg.surfaceGravity);
  const comX = sumMX / wetMass;
  const comY = sumMY / wetMass;

  const cotX = totalThrust > 0 ? sumTX / totalThrust : comX;
  const cotY = totalThrust > 0 ? sumTY / totalThrust : comY;
  const dirLen = Math.hypot(netThrustDirX, netThrustDirY);
  const thrustDirX = dirLen > 1e-4 ? netThrustDirX / dirLen : 0;
  const thrustDirY = dirLen > 1e-4 ? netThrustDirY / dirLen : 1;
  const thrustTorqueOffset = hasEngine
    ? Math.abs((comX - cotX) * thrustDirY - (comY - cotY) * thrustDirX)
    : 0;

  // Projected frontal span + blunt panel exposure normalized so slim darts are Sleek (~0.75),
  // stock Cork-Scoop Mk1 is Moderate (~1.4), wide unbraced wings are High Drag, and giant scoops are Flying Barn!
  const frontalEnvelope = Math.max(1.2, maxSpanX - minSpanX) + bluntPanelSpan + bluntCaptureParts;
  const dragIndex = Number(Math.max(0.3, frontalEnvelope / 4.2).toFixed(2));
  const dragRating: CraftStats['dragRating'] =
    dragIndex < 1.05 ? 'Sleek' : dragIndex < 1.75 ? 'Moderate' : dragIndex < 2.55 ? 'High Drag' : 'Flying Barn';

  const warnings: string[] = [];
  if (!hasPod) warnings.push('Missing Command Pod / Avionics core');
  if (!hasEngine) warnings.push('Missing Main Engine');
  if (fuelMass <= 0) warnings.push('No Propellant Tank attached');
  if (hasEngine && twr < 1.15) warnings.push(`Low TWR (${twr.toFixed(2)}) — may struggle to lift off`);
  if (!hasChute) warnings.push('No Parachute — landing intact will require careful retro-burn');
  if (Math.abs(comX) > 0.65) warnings.push('Center of Mass is off-center — craft will pull sideways under thrust');
  if (hasEngine && thrustTorqueOffset > 0.35) {
    warnings.push(
      `Center of Thrust offset by ${thrustTorqueOffset.toFixed(2)} m from CoM — expect strong pitch torque under burn`
    );
  }
  if (dragRating === 'Flying Barn') {
    warnings.push(`Very high atmospheric drag (${dragIndex.toFixed(2)}×) — ascent will burn extra fuel & heat quickly`);
  }

  const structNodes = getBlueprintStructuralNodes(bp);
  const connected = findStructurallyConnectedUids(structNodes);
  const disconnectedCount = structNodes.length - connected.size;
  if (disconnectedCount > 0) {
    warnings.push(`${disconnectedCount} part/panel(s) not structurally connected to Command Pod (will shear off on launch!)`);
  }

  return {
    dryMass,
    fuelMass,
    wetMass,
    totalThrust,
    effectiveIsp,
    deltaV,
    twr,
    totalCost,
    comX,
    comY,
    cotX,
    cotY,
    thrustDirX,
    thrustDirY,
    thrustTorqueOffset,
    dragIndex,
    dragRating,
    hasPod,
    hasEngine,
    hasChute,
    hasGun,
    hasMagnet,
    hasSealedBay,
    autopilotCapable,
    warnings,
  };
}

/**
 * Generates an interactive flightplan trajectory + Δv / fuel reserve estimate
 * so the player can tune target ring, orbit loops, and landing zone before launching.
 */
export function estimateFlightPlan(
  bp: CraftBlueprint,
  plan: FlightPlan,
  scaleCfg: ScaleConfig
): FlightPlanEstimate {
  const stats = computeCraftStats(bp, scaleCfg);
  const shell =
    scaleCfg.shells.find((s) => s.id === plan.targetShellId) ?? scaleCfg.shells[0];

  const R = scaleCfg.planetRadius;
  const targetAlt = plan.stayInLowestRing ? scaleCfg.shells[0].targetAlt : shell.targetAlt;
  const targetR = R + targetAlt;
  const vCirc = getCircularSpeed(scaleCfg, targetAlt);

  // Ascent + gravity/drag loss + circularization + de-orbit burn estimate
  const ascentLossFactor = plan.stayInLowestRing ? 1.38 : 1.46;
  const ascentDv = vCirc * ascentLossFactor;
  const deorbitDv = vCirc * 0.28;
  const stationKeepingDv = vCirc * 0.08 * Math.max(0.4, plan.orbitLoops);
  const requiredDeltaV = ascentDv + deorbitDv + stationKeepingDv;

  const availableDeltaV = stats.deltaV;
  const reserveDeltaV = availableDeltaV - requiredDeltaV;
  const fuelUsedRatio = availableDeltaV > 0 ? requiredDeltaV / availableDeltaV : 99;
  const reservePercent =
    availableDeltaV > 0 ? Math.round(((availableDeltaV - requiredDeltaV) / availableDeltaV) * 100) : -100;

  const tol = plan.speedBandTolerance;
  const minSafeSpeed = vCirc * (1 - tol);
  const maxSafeSpeed = vCirc * (1 + tol);

  // Build smooth planet-centered guideline waypoints:
  // Launch from angle 0 (Home Spaceport = +Y north), sweep clockwise (prograde = +angle)
  // around planet to landingAngle across `plan.orbitLoops` arcs.
  const startAngle = 0;
  const targetLanding = normalizeAngle(plan.landingAngle);
  // Ensure total sweep roughly matches plan.orbitLoops turns ending at landingAngle
  const minSweep = Math.max(0.42, plan.orbitLoops) * Math.PI * 2;
  const fullTurns = Math.floor((minSweep - targetLanding) / (Math.PI * 2));
  let totalSweep = Math.max(0, fullTurns) * Math.PI * 2 + targetLanding;
  if (totalSweep < Math.PI * 0.75) {
    totalSweep += Math.PI * 2;
  }

  const ascentArc = Math.min(totalSweep * 0.22, 0.58);
  const descentArc = Math.min(totalSweep * 0.26, 0.92);
  const cruiseStart = ascentArc;
  const cruiseEnd = Math.max(cruiseStart + 0.2, totalSweep - descentArc);

  const steps = 120;
  const waypoints: { x: number; y: number; phase: 'ascent' | 'cruise' | 'descent' }[] = [];

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const theta = startAngle + u * totalSweep;
    let r = targetR;
    let phase: 'ascent' | 'cruise' | 'descent' = 'cruise';

    if (theta < cruiseStart) {
      const t = theta / Math.max(0.01, cruiseStart);
      // Smooth ease-out climb from surface to target shell
      const eased = 1 - Math.pow(1 - t, 2.2);
      r = R + eased * targetAlt;
      phase = 'ascent';
    } else if (theta > cruiseEnd) {
      const t = (theta - cruiseEnd) / Math.max(0.01, totalSweep - cruiseEnd);
      // Smooth ease-in re-entry descent to surface
      const eased = Math.pow(t, 1.85);
      r = R + (1 - eased) * targetAlt;
      phase = 'descent';
    }

    // Angle 0 = North (+Y in physics? Wait: let's define planet-centered coordinates cleanly!)
    // Convention across the ENTIRE game:
    //   Planet center = (0, 0)
    //   Angle 0 = North (+Y = +R, X = 0), increasing CLOCKWISE (+X is East/prograde launch direction!)
    //   x = r * sin(theta), y = r * cos(theta)
    waypoints.push({
      x: r * Math.sin(theta),
      y: r * Math.cos(theta),
      phase,
    });
  }

  const orbitCircumference = 2 * Math.PI * targetR;
  const estimatedDurationSec = Math.round(((totalSweep / (2 * Math.PI)) * orbitCircumference) / Math.max(1, vCirc) + 18);

  const landingZone = getSurfaceZoneAtAngle(plan.landingAngle);
  const feasible =
    stats.hasPod &&
    stats.hasEngine &&
    stats.twr >= 1.05 &&
    reserveDeltaV >= -vCirc * 0.1 &&
    Boolean(landingZone);

  return {
    requiredDeltaV,
    availableDeltaV,
    reserveDeltaV,
    fuelUsedRatio,
    reservePercent,
    targetOrbitalSpeed: vCirc,
    minSafeSpeed,
    maxSafeSpeed,
    estimatedDurationSec,
    totalSweep,
    feasible,
    waypoints,
  };
}
