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

/**
 * Encodes a CraftBlueprint into a compact copy-pasteable share code (`DG1:...`).
 */
export function encodeBlueprintCode(bp: CraftBlueprint): string {
  const payload: CompactBlueprintPayload = {
    v: 1,
    n: (bp.name || 'Shared Rig').slice(0, 48),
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
 * Decodes and validates a `DG1:...` blueprint code.
 * Checks part & material validity, plus reports any un-researched tech parts!
 */
export function decodeBlueprintCode(
  rawCode: string,
  unlockedTechIds?: string[]
): DecodeBlueprintResult {
  const trimmed = rawCode.trim();
  if (!trimmed.startsWith('DG1:')) {
    return { error: 'Invalid blueprint code — codes must start with "DG1:".' };
  }
  try {
    const json = fromBase64Url(trimmed.slice(4));
    const parsed = JSON.parse(json) as Partial<CompactBlueprintPayload>;
    if (parsed.v !== 1 || !Array.isArray(parsed.p) || parsed.p.length === 0) {
      return { error: 'Blueprint payload is missing parts or uses an unsupported version.' };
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
      const def = PARTS[String(defId)];
      if (!def) {
        return { error: `Unknown part ID "${defId}" in blueprint code.` };
      }
      if (unlockedTechIds && def.unlockTechId && !unlocked.has(def.unlockTechId)) {
        lockedSet.add(def.name);
      }
      parts.push({
        uid: `imp_p_${stamp}_${i}`,
        defId: def.id,
        x: Number(x) || 0,
        y: Number(y) || 0,
        rotation: Number(rot) || 0,
        stage: Number(stage) || 1,
      });
    }

    const trusses = (Array.isArray(parsed.t) ? parsed.t : []).map((row, i) => ({
      uid: `imp_t_${stamp}_${i}`,
      a: { x: Number(row[0]) || 0, y: Number(row[1]) || 0 },
      b: { x: Number(row[2]) || 0, y: Number(row[3]) || 0 },
    }));

    const panels = [];
    for (let i = 0; i < (Array.isArray(parsed.f) ? parsed.f.length : 0); i++) {
      const row = parsed.f![i];
      const matId = (row[4] in PANEL_MATERIALS ? row[4] : 'cork') as PanelMaterialId;
      const mat = PANEL_MATERIALS[matId];
      if (unlockedTechIds && mat.unlockTechId && !unlocked.has(mat.unlockTechId)) {
        lockedSet.add(`${mat.name} Panel`);
      }
      panels.push({
        uid: `imp_f_${stamp}_${i}`,
        a: { x: Number(row[0]) || 0, y: Number(row[1]) || 0 },
        b: { x: Number(row[2]) || 0, y: Number(row[3]) || 0 },
        material: matId,
        thickness: Math.max(0.14, Math.min(0.5, Number(row[5]) || 0.28)),
      });
    }

    const blueprint: CraftBlueprint = {
      id: `bp_imp_${stamp}`,
      name: typeof parsed.n === 'string' && parsed.n.trim() ? parsed.n.trim().slice(0, 48) : 'Imported Rig',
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
