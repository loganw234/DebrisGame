import { PANEL_MATERIALS } from './config';
import { PARTS } from './parts';
import { CraftBlueprint, PanelMaterialId } from './types';

interface CompactBlueprintPayload {
  v: 1;
  n: string;
  a: boolean;
  p: [string, number, number, number, number][]; // [defId, x, y, rot, stage]
  t: [number, number, number, number][]; // [ax, ay, bx, by]
  f: [number, number, number, number, PanelMaterialId, number][]; // [ax, ay, bx, by, mat, thick]
}

const MAX_CODE_CHARS = 32_768;
const MAX_ELEMENTS_PER_KIND = 80;
const MAX_COORD_ABS = 32;

const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);

export function escapeHtml(raw: string): string {
  return String(raw)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeBlueprintName(raw: unknown, fallback = 'Imported Rig'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>"'`&]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  return cleaned || fallback;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function isFiniteCoord(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= MAX_COORD_ABS;
}

/**
 * Encodes a CraftBlueprint into a compact copy-pasteable share code (`DG1:...`).
 */
export function encodeBlueprintCode(bp: CraftBlueprint): string {
  const payload: CompactBlueprintPayload = {
    v: 1,
    n: sanitizeBlueprintName(bp.name, 'Shared Rig'),
    a: Boolean(bp.advancedStaging),
    p: bp.parts.map((pt) => [pt.defId, r2(pt.x), r2(pt.y), r2(pt.rotation), pt.stage ?? 1]),
    t: bp.trusses.map((tr) => [r2(tr.a.x), r2(tr.a.y), r2(tr.b.x), r2(tr.b.y)]),
    f: bp.panels.map((pn) => [r2(pn.a.x), r2(pn.a.y), r2(pn.b.x), r2(pn.b.y), pn.material, r2(pn.thickness)]),
  };
  return `DG1:${toBase64Url(JSON.stringify(payload))}`;
}

export interface DecodeBlueprintResult {
  blueprint?: CraftBlueprint;
  lockedParts?: string[];
  error?: string;
}

/**
 * Decodes and strictly validates a `DG1:...` blueprint code.
 * Rejects prototype-chain keys, unknown part/material IDs, non-finite/out-of-bounds coordinates,
 * strips HTML/script characters from craft names, and reports any un-researched tech parts.
 */
export function decodeBlueprintCode(
  rawCode: string,
  unlockedTechIds?: string[]
): DecodeBlueprintResult {
  if (typeof rawCode !== 'string') {
    return { error: 'Invalid blueprint code.' };
  }
  const trimmed = rawCode.trim();
  if (!trimmed.startsWith('DG1:')) {
    return { error: 'Invalid blueprint code — codes must start with "DG1:".' };
  }
  if (trimmed.length > MAX_CODE_CHARS) {
    return { error: 'Blueprint code is too large to import.' };
  }
  try {
    const json = fromBase64Url(trimmed.slice(4));
    const parsed = JSON.parse(json) as Partial<CompactBlueprintPayload>;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1 || !Array.isArray(parsed.p) || parsed.p.length === 0) {
      return { error: 'Blueprint payload is missing parts or uses an unsupported version.' };
    }
    if (parsed.p.length > MAX_ELEMENTS_PER_KIND) {
      return { error: `Blueprint exceeds maximum of ${MAX_ELEMENTS_PER_KIND} parts.` };
    }
    if (parsed.t !== undefined && (!Array.isArray(parsed.t) || parsed.t.length > MAX_ELEMENTS_PER_KIND)) {
      return { error: `Blueprint trusses must be an array of at most ${MAX_ELEMENTS_PER_KIND} items.` };
    }
    if (parsed.f !== undefined && (!Array.isArray(parsed.f) || parsed.f.length > MAX_ELEMENTS_PER_KIND)) {
      return { error: `Blueprint panels must be an array of at most ${MAX_ELEMENTS_PER_KIND} items.` };
    }

    const lockedSet = new Set<string>();
    const unlocked = new Set(unlockedTechIds ?? []);
    const stamp = Date.now().toString(36);
    const parts = [];
    for (let i = 0; i < parsed.p.length; i++) {
      const row = parsed.p[i];
      if (!Array.isArray(row) || row.length < 4) {
        return { error: 'Malformed part entry inside blueprint code.' };
      }
      const [defId, x, y, rot, stage = 1] = row;
      if (typeof defId !== 'string' || !hasOwn(PARTS, defId)) {
        return { error: `Unknown part ID "${sanitizeBlueprintName(String(defId), 'invalid')}" in blueprint code.` };
      }
      if (!isFiniteCoord(x) || !isFiniteCoord(y) || typeof rot !== 'number' || !Number.isFinite(rot)) {
        return { error: 'Invalid part coordinates or rotation in blueprint code.' };
      }
      const def = PARTS[defId];
      if (unlockedTechIds && def.unlockTechId && !unlocked.has(def.unlockTechId)) {
        lockedSet.add(def.name);
      }
      const stageNum = typeof stage === 'number' && Number.isFinite(stage) ? Math.max(0, Math.min(5, Math.round(stage))) : 1;
      parts.push({
        uid: `imp_p_${stamp}_${i}`,
        defId: def.id,
        x: r2(x),
        y: r2(y),
        rotation: r2(rot),
        stage: stageNum,
      });
    }

    const trusses = [];
    for (let i = 0; i < (parsed.t?.length ?? 0); i++) {
      const row = parsed.t![i];
      if (!Array.isArray(row) || row.length < 4 || !isFiniteCoord(row[0]) || !isFiniteCoord(row[1]) || !isFiniteCoord(row[2]) || !isFiniteCoord(row[3])) {
        return { error: 'Malformed truss coordinates inside blueprint code.' };
      }
      trusses.push({
        uid: `imp_t_${stamp}_${i}`,
        a: { x: r2(row[0]), y: r2(row[1]) },
        b: { x: r2(row[2]), y: r2(row[3]) },
      });
    }

    const panels = [];
    for (let i = 0; i < (parsed.f?.length ?? 0); i++) {
      const row = parsed.f![i];
      if (!Array.isArray(row) || row.length < 5 || !isFiniteCoord(row[0]) || !isFiniteCoord(row[1]) || !isFiniteCoord(row[2]) || !isFiniteCoord(row[3])) {
        return { error: 'Malformed panel coordinates inside blueprint code.' };
      }
      const rawMat = row[4];
      if (typeof rawMat !== 'string' || !hasOwn(PANEL_MATERIALS, rawMat)) {
        return { error: `Unknown panel material "${sanitizeBlueprintName(String(rawMat), 'invalid')}" in blueprint code.` };
      }
      const matId = rawMat as PanelMaterialId;
      const mat = PANEL_MATERIALS[matId];
      if (unlockedTechIds && mat.unlockTechId && !unlocked.has(mat.unlockTechId)) {
        lockedSet.add(`${mat.name} Panel`);
      }
      const rawThick = row.length >= 6 ? Number(row[5]) : 0.28;
      if (!Number.isFinite(rawThick)) {
        return { error: 'Invalid panel thickness inside blueprint code.' };
      }
      panels.push({
        uid: `imp_f_${stamp}_${i}`,
        a: { x: r2(row[0]), y: r2(row[1]) },
        b: { x: r2(row[2]), y: r2(row[3]) },
        material: matId,
        thickness: r2(Math.max(0.14, Math.min(0.5, rawThick))),
      });
    }

    const blueprint: CraftBlueprint = {
      id: `bp_imp_${stamp}`,
      name: sanitizeBlueprintName(parsed.n, 'Imported Rig'),
      advancedStaging: Boolean(parsed.a),
      isBootstrap: false,
      parts,
      trusses,
      panels,
    };

    return {
      blueprint,
      lockedParts: [...lockedSet],
    };
  } catch {
    return { error: 'Could not decode blueprint code — check that the entire DG1:... string was pasted.' };
  }
}
