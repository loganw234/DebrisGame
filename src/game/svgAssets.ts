import { PANEL_MATERIALS } from './config';
import { CatalogEntry, PanelMaterialId } from './types';

// Clean technical schematic SVG generator for all craft parts & cataloged debris.
// All SVGs use a normalized viewBox centered around (0, 0) in [-50..50] or [0..100]
// with crisp cyan/slate/amber aerospace linework.

const PART_SVG_INNER: Record<string, string> = {
  pod_starter: `
    <polygon points="50,8 82,36 86,88 14,88 18,36" fill="#132538" stroke="#38d9f5" stroke-width="3.2" stroke-linejoin="round"/>
    <line x1="20" y1="42" x2="80" y2="42" stroke="#38d9f5" stroke-width="1.6" stroke-opacity="0.6"/>
    <circle cx="50" cy="58" r="11" fill="#091522" stroke="#7ee8ff" stroke-width="2.4"/>
    <circle cx="50" cy="58" r="4" fill="#38d9f5" fill-opacity="0.5"/>
    <line x1="50" y1="8" x2="50" y2="2" stroke="#38d9f5" stroke-width="2.4"/>
    <rect x="28" y="76" width="44" height="6" fill="#38d9f5" fill-opacity="0.25"/>
  `,
  pod_auto: `
    <polygon points="50,6 88,28 88,88 12,88 12,28" fill="#18223d" stroke="#b191ff" stroke-width="3.2" stroke-linejoin="round"/>
    <rect x="24" y="34" width="52" height="18" rx="3" fill="#0b1326" stroke="#b191ff" stroke-width="2"/>
    <circle cx="38" cy="43" r="4.5" fill="#3ce396"/>
    <circle cx="50" cy="43" r="4.5" fill="#38d9f5"/>
    <circle cx="62" cy="43" r="4.5" fill="#b191ff"/>
    <path d="M26,70 L74,70 M34,62 L34,78 M50,62 L50,78 M66,62 L66,78" stroke="#b191ff" stroke-width="1.8" stroke-opacity="0.7"/>
  `,
  tank_small: `
    <rect x="16" y="8" width="68" height="84" rx="7" fill="#112233" stroke="#9ec5e6" stroke-width="3"/>
    <line x1="16" y1="26" x2="84" y2="26" stroke="#38d9f5" stroke-width="1.6" stroke-opacity="0.55"/>
    <line x1="16" y1="74" x2="84" y2="74" stroke="#38d9f5" stroke-width="1.6" stroke-opacity="0.55"/>
    <line x1="50" y1="26" x2="50" y2="74" stroke="#9ec5e6" stroke-width="1.5" stroke-dasharray="5,4" stroke-opacity="0.55"/>
    <rect x="34" y="42" width="32" height="16" rx="2" fill="#09131f" stroke="#38d9f5" stroke-width="1.6"/>
    <line x1="39" y1="50" x2="61" y2="50" stroke="#38d9f5" stroke-width="2"/>
  `,
  tank_large: `
    <rect x="14" y="5" width="72" height="90" rx="8" fill="#112233" stroke="#38d9f5" stroke-width="3"/>
    <line x1="14" y1="24" x2="86" y2="24" stroke="#38d9f5" stroke-width="1.8" stroke-opacity="0.6"/>
    <line x1="14" y1="50" x2="86" y2="50" stroke="#9ec5e6" stroke-width="1.4" stroke-dasharray="6,4" stroke-opacity="0.55"/>
    <line x1="14" y1="76" x2="86" y2="76" stroke="#38d9f5" stroke-width="1.8" stroke-opacity="0.6"/>
    <polygon points="36,34 64,34 64,66 36,66" fill="#0a1624" stroke="#f5b942" stroke-width="1.8"/>
    <line x1="36" y1="50" x2="64" y2="50" stroke="#f5b942" stroke-width="1.6"/>
  `,
  engine_starter: `
    <rect x="24" y="8" width="52" height="22" rx="3" fill="#182a3d" stroke="#9ec5e6" stroke-width="2.8"/>
    <polygon points="32,30 68,30 84,88 16,88" fill="#131f2e" stroke="#f5b942" stroke-width="3" stroke-linejoin="round"/>
    <line x1="27" y1="52" x2="73" y2="52" stroke="#f5b942" stroke-width="1.6" stroke-opacity="0.7"/>
    <line x1="22" y1="70" x2="78" y2="70" stroke="#f5b942" stroke-width="1.6" stroke-opacity="0.7"/>
    <line x1="50" y1="30" x2="50" y2="88" stroke="#f5b942" stroke-width="1.4" stroke-opacity="0.45"/>
  `,
  engine_orbital: `
    <rect x="22" y="6" width="56" height="20" rx="3" fill="#1a283d" stroke="#38d9f5" stroke-width="2.8"/>
    <path d="M30,26 Q22,60 12,92 L88,92 Q78,60 70,26 Z" fill="#132234" stroke="#38d9f5" stroke-width="3"/>
    <path d="M22,58 L78,58 M17,76 L83,76" stroke="#38d9f5" stroke-width="1.7" stroke-opacity="0.65"/>
    <circle cx="50" cy="16" r="5" fill="#f5b942"/>
  `,
  rcs_block: `
    <rect x="28" y="28" width="44" height="44" rx="5" fill="#15283b" stroke="#38d9f5" stroke-width="3"/>
    <polygon points="28,42 10,36 10,64 28,58" fill="#1b344d" stroke="#7ee8ff" stroke-width="2.2"/>
    <polygon points="72,42 90,36 90,64 72,58" fill="#1b344d" stroke="#7ee8ff" stroke-width="2.2"/>
    <circle cx="50" cy="50" r="8" fill="#091522" stroke="#38d9f5" stroke-width="2"/>
  `,
  chute_basic: `
    <path d="M16,66 Q50,6 84,66 Z" fill="#1a2e2a" stroke="#3ce396" stroke-width="3"/>
    <rect x="20" y="66" width="60" height="22" rx="4" fill="#132538" stroke="#3ce396" stroke-width="2.8"/>
    <line x1="50" y1="18" x2="50" y2="66" stroke="#3ce396" stroke-width="1.6" stroke-opacity="0.7"/>
    <line x1="34" y1="30" x2="36" y2="66" stroke="#3ce396" stroke-width="1.4" stroke-opacity="0.5"/>
    <line x1="66" y1="30" x2="64" y2="66" stroke="#3ce396" stroke-width="1.4" stroke-opacity="0.5"/>
  `,
  decoupler_inline: `
    <rect x="10" y="24" width="80" height="52" rx="3" fill="#232028" stroke="#ff9b6a" stroke-width="3"/>
    <line x1="10" y1="50" x2="90" y2="50" stroke="#ff5c6c" stroke-width="3" stroke-dasharray="8,5"/>
    <polygon points="44,32 56,32 50,44" fill="#ff9b6a"/>
  `,
  cork_bumper: `
    <rect x="6" y="18" width="88" height="64" rx="10" fill="#463119" stroke="#e3a857" stroke-width="3.4"/>
    <rect x="12" y="25" width="76" height="50" rx="6" fill="none" stroke="#e3a857" stroke-width="1.5" stroke-dasharray="4,4" stroke-opacity="0.7"/>
    <g fill="#e3a857" fill-opacity="0.75">
      <circle cx="24" cy="40" r="3"/><circle cx="42" cy="36" r="2.5"/><circle cx="62" cy="42" r="3.2"/><circle cx="78" cy="37" r="2.5"/>
      <circle cx="30" cy="60" r="2.8"/><circle cx="51" cy="58" r="3.2"/><circle cx="70" cy="62" r="2.6"/><circle cx="20" cy="56" r="2"/>
    </g>
  `,
  aerogel_block: `
    <rect x="6" y="14" width="88" height="72" rx="8" fill="#103647" fill-opacity="0.85" stroke="#6ce8ff" stroke-width="3.2"/>
    <path d="M22,14 L22,86 M40,14 L40,86 M60,14 L60,86 M78,14 L78,86 M6,38 L94,38 M6,62 L94,62" stroke="#6ce8ff" stroke-width="1.2" stroke-opacity="0.45"/>
    <rect x="14" y="22" width="72" height="56" rx="4" fill="#6ce8ff" fill-opacity="0.14"/>
  `,
  kinetic_gun: `
    <rect x="26" y="54" width="48" height="34" rx="5" fill="#1a293a" stroke="#f5b942" stroke-width="3"/>
    <circle cx="50" cy="54" r="16" fill="#101e2c" stroke="#f5b942" stroke-width="2.8"/>
    <rect x="44" y="8" width="12" height="44" rx="2" fill="#23374d" stroke="#f5b942" stroke-width="2.8"/>
    <line x1="40" y1="18" x2="60" y2="18" stroke="#f5b942" stroke-width="2.2"/>
    <circle cx="50" cy="54" r="5" fill="#ff5c6c"/>
  `,
  magnet_coil: `
    <rect x="16" y="48" width="68" height="38" rx="4" fill="#1c223b" stroke="#b191ff" stroke-width="3"/>
    <path d="M24,48 L24,22 Q24,10 36,10 L64,10 Q76,10 76,22 L76,48" fill="none" stroke="#b191ff" stroke-width="7" stroke-linecap="round"/>
    <path d="M34,30 Q50,18 66,30" fill="none" stroke="#38d9f5" stroke-width="2.2" stroke-dasharray="4,3"/>
    <circle cx="30" cy="67" r="4" fill="#38d9f5"/>
    <circle cx="70" cy="67" r="4" fill="#ff5c6c"/>
  `,
  sealed_bay: `
    <rect x="12" y="12" width="76" height="76" rx="8" fill="#132a36" stroke="#3ce396" stroke-width="3.2"/>
    <rect x="22" y="22" width="56" height="56" rx="4" fill="#0b1a24" stroke="#3ce396" stroke-width="1.8" stroke-dasharray="5,3"/>
    <path d="M36,50 L64,50 M50,36 L50,64" stroke="#3ce396" stroke-width="3"/>
    <circle cx="50" cy="50" r="14" fill="none" stroke="#38d9f5" stroke-width="2"/>
  `,
  tank_radial: `
    <rect x="22" y="8" width="56" height="84" rx="10" fill="#112233" stroke="#9ec5e6" stroke-width="3"/>
    <line x1="22" y1="28" x2="78" y2="28" stroke="#38d9f5" stroke-width="1.6"/>
    <line x1="22" y1="72" x2="78" y2="72" stroke="#38d9f5" stroke-width="1.6"/>
    <rect x="38" y="42" width="24" height="16" rx="2" fill="#09131f" stroke="#f5b942" stroke-width="1.8"/>
  `,
  tank_jumbo: `
    <rect x="10" y="4" width="80" height="92" rx="9" fill="#102236" stroke="#38d9f5" stroke-width="3.2"/>
    <line x1="10" y1="22" x2="90" y2="22" stroke="#38d9f5" stroke-width="2"/>
    <line x1="10" y1="50" x2="90" y2="50" stroke="#f5b942" stroke-width="1.8" stroke-dasharray="6,4"/>
    <line x1="10" y1="78" x2="90" y2="78" stroke="#38d9f5" stroke-width="2"/>
    <rect x="26" y="30" width="48" height="40" rx="4" fill="#0a1624" stroke="#38d9f5" stroke-width="1.8"/>
    <line x1="34" y1="50" x2="66" y2="50" stroke="#3ce396" stroke-width="2.5"/>
  `,
  engine_heavy: `
    <rect x="16" y="6" width="68" height="22" rx="3" fill="#1a2636" stroke="#f5b942" stroke-width="3"/>
    <path d="M22,28 L8,92 L46,92 L46,28 Z" fill="#131f2e" stroke="#f5b942" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M54,28 L54,92 L92,92 L78,28 Z" fill="#131f2e" stroke="#f5b942" stroke-width="2.8" stroke-linejoin="round"/>
    <line x1="16" y1="62" x2="46" y2="62" stroke="#38d9f5" stroke-width="1.8"/>
    <line x1="54" y1="62" x2="84" y2="62" stroke="#38d9f5" stroke-width="1.8"/>
  `,
  gyro_heavy: `
    <rect x="10" y="20" width="80" height="60" rx="6" fill="#142336" stroke="#b191ff" stroke-width="3.2"/>
    <circle cx="50" cy="50" r="22" fill="#0b1524" stroke="#38d9f5" stroke-width="2.6"/>
    <circle cx="50" cy="50" r="10" fill="none" stroke="#b191ff" stroke-width="2.2" stroke-dasharray="6,4"/>
    <circle cx="50" cy="50" r="3.5" fill="#38d9f5"/>
  `,
  chute_heavy: `
    <path d="M8,64 Q28,10 44,64 Z" fill="#17322a" stroke="#3ce396" stroke-width="2.6"/>
    <path d="M32,64 Q50,4 68,64 Z" fill="#1a3c32" stroke="#3ce396" stroke-width="3"/>
    <path d="M56,64 Q72,10 92,64 Z" fill="#17322a" stroke="#3ce396" stroke-width="2.6"/>
    <rect x="14" y="64" width="72" height="24" rx="4" fill="#132538" stroke="#3ce396" stroke-width="3"/>
  `,
  pd_rotary: `
    <rect x="20" y="56" width="60" height="34" rx="5" fill="#1b2636" stroke="#ff9b6a" stroke-width="3"/>
    <circle cx="50" cy="54" r="18" fill="#101b29" stroke="#ff5c6c" stroke-width="2.8"/>
    <rect x="37" y="6" width="8" height="44" rx="2" fill="#23374d" stroke="#f5b942" stroke-width="2.4"/>
    <rect x="55" y="6" width="8" height="44" rx="2" fill="#23374d" stroke="#f5b942" stroke-width="2.4"/>
    <line x1="33" y1="22" x2="67" y2="22" stroke="#ff5c6c" stroke-width="2.4"/>
    <circle cx="50" cy="54" r="6" fill="#ff5c6c"/>
  `,
  mag_clamp: `
    <rect x="14" y="56" width="72" height="32" rx="4" fill="#16283c" stroke="#38d9f5" stroke-width="3.2"/>
    <path d="M22,56 L14,22 L30,12 L36,24 L28,44 L72,44 L64,24 L70,12 L86,22 L78,56 Z" fill="#1c2742" stroke="#b191ff" stroke-width="3" stroke-linejoin="round"/>
    <line x1="34" y1="28" x2="66" y2="28" stroke="#38d9f5" stroke-width="2.4" stroke-dasharray="5,3"/>
    <circle cx="50" cy="72" r="5" fill="#3ce396"/>
  `,
  mag_rack_dual: `
    <rect x="6" y="56" width="88" height="32" rx="4" fill="#16283c" stroke="#38d9f5" stroke-width="3.2"/>
    <path d="M12,56 L10,20 L24,14 L24,44 L44,44 L44,14 L48,20 L48,56 Z" fill="#1d2642" stroke="#b191ff" stroke-width="2.6"/>
    <path d="M52,56 L52,20 L56,14 L56,44 L76,44 L76,14 L90,20 L88,56 Z" fill="#1d2642" stroke="#b191ff" stroke-width="2.6"/>
    <line x1="20" y1="28" x2="40" y2="28" stroke="#38d9f5" stroke-width="2" stroke-dasharray="4,3"/>
    <line x1="60" y1="28" x2="80" y2="28" stroke="#38d9f5" stroke-width="2" stroke-dasharray="4,3"/>
    <circle cx="30" cy="72" r="4" fill="#3ce396"/>
    <circle cx="70" cy="72" r="4" fill="#3ce396"/>
  `,
  dragsail_launcher: `
    <rect x="22" y="50" width="56" height="40" rx="5" fill="#292119" stroke="#ff9b6a" stroke-width="3"/>
    <polygon points="50,6 86,36 50,48 14,36" fill="rgba(255,155,106,0.28)" stroke="#ff9b6a" stroke-width="2.8" stroke-linejoin="round"/>
    <line x1="50" y1="6" x2="50" y2="50" stroke="#f5b942" stroke-width="2"/>
    <circle cx="50" cy="70" r="6" fill="#ff9b6a"/>
  `,
  girder_2x1: `
    <rect x="6" y="24" width="88" height="52" rx="3" fill="#101e2e" stroke="#9ec5e6" stroke-width="3"/>
    <path d="M6,24 L30,76 L50,24 L70,76 L94,24" fill="none" stroke="#38d9f5" stroke-width="2.4"/>
    <circle cx="12" cy="50" r="3.5" fill="#38d9f5"/>
    <circle cx="50" cy="50" r="3.5" fill="#38d9f5"/>
    <circle cx="88" cy="50" r="3.5" fill="#38d9f5"/>
  `,
  bulkhead_2x1: `
    <rect x="6" y="18" width="88" height="64" rx="4" fill="#1e2a38" stroke="#b5cce0" stroke-width="3.6"/>
    <rect x="14" y="26" width="72" height="48" rx="2" fill="#121c27" stroke="#ff9b6a" stroke-width="2"/>
    <path d="M14,26 L86,74 M86,26 L14,74" stroke="#7e9cb5" stroke-width="2" stroke-opacity="0.7"/>
    <circle cx="22" cy="34" r="3" fill="#ff9b6a"/><circle cx="78" cy="34" r="3" fill="#ff9b6a"/>
    <circle cx="22" cy="66" r="3" fill="#ff9b6a"/><circle cx="78" cy="66" r="3" fill="#ff9b6a"/>
  `,
  connector_cube: `
    <rect x="10" y="10" width="80" height="80" rx="5" fill="#142638" stroke="#9ec5e6" stroke-width="3.2"/>
    <line x1="10" y1="10" x2="90" y2="90" stroke="#38d9f5" stroke-width="1.6" stroke-opacity="0.45"/>
    <line x1="90" y1="10" x2="10" y2="90" stroke="#38d9f5" stroke-width="1.6" stroke-opacity="0.45"/>
    <rect x="30" y="30" width="40" height="40" rx="3" fill="#0c1a28" stroke="#38d9f5" stroke-width="2.2"/>
    <circle cx="50" cy="14" r="3.5" fill="#38d9f5"/>
    <circle cx="50" cy="86" r="3.5" fill="#38d9f5"/>
    <circle cx="14" cy="50" r="3.5" fill="#38d9f5"/>
    <circle cx="86" cy="50" r="3.5" fill="#38d9f5"/>
  `,
  hardpoint_boom: `
    <polygon points="50,10 90,50 50,90 10,50" fill="#17283a" stroke="#9ec5e6" stroke-width="3.2"/>
    <circle cx="50" cy="50" r="11" fill="#0b1622" stroke="#38d9f5" stroke-width="2.8"/>
    <circle cx="50" cy="50" r="3.5" fill="#38d9f5"/>
  `,
  grapple_winch: `
    <rect x="20" y="54" width="60" height="36" rx="5" fill="#182a3c" stroke="#9ec5e6" stroke-width="3.2"/>
    <rect x="30" y="60" width="40" height="24" rx="3" fill="#0f1d2b" stroke="#f5b942" stroke-width="2.2"/>
    <line x1="34" y1="67" x2="66" y2="67" stroke="#f5b942" stroke-width="1.8" stroke-dasharray="4,2"/>
    <line x1="34" y1="75" x2="66" y2="75" stroke="#f5b942" stroke-width="1.8" stroke-dasharray="4,2"/>
    <line x1="50" y1="54" x2="50" y2="30" stroke="#cde2f5" stroke-width="3"/>
    <path d="M50,30 L28,16 L36,8 M50,30 L72,16 L64,8 M50,30 L50,10" fill="none" stroke="#f5b942" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="50" cy="30" r="5" fill="#38d9f5"/>
  `,
  laser_nudger: `
    <rect x="22" y="48" width="56" height="42" rx="5" fill="#152438" stroke="#38d9f5" stroke-width="3"/>
    <path d="M32,48 L38,20 L62,20 L68,48 Z" fill="#1b1838" stroke="#b191ff" stroke-width="3"/>
    <line x1="35" y1="34" x2="65" y2="34" stroke="#38d9f5" stroke-width="2.4"/>
    <ellipse cx="50" cy="20" rx="11" ry="4.5" fill="#38d9f5" stroke="#ffffff" stroke-width="2"/>
    <circle cx="50" cy="68" r="9" fill="#0c1724" stroke="#b191ff" stroke-width="2.4"/>
    <circle cx="50" cy="68" r="4" fill="#38d9f5"/>
  `,
  net_launcher: `
    <rect x="14" y="40" width="72" height="50" rx="6" fill="#172838" stroke="#3ce396" stroke-width="3.2"/>
    <polygon points="50,12 80,38 50,64 20,38" fill="rgba(60,227,150,0.18)" stroke="#3ce396" stroke-width="2.4" stroke-dasharray="5,3"/>
    <path d="M35,25 L65,51 M65,25 L35,51" stroke="#3ce396" stroke-width="1.5" stroke-opacity="0.75"/>
    <circle cx="50" cy="12" r="5" fill="#f5b942" stroke="#102030" stroke-width="1.5"/>
    <circle cx="80" cy="38" r="5" fill="#f5b942" stroke="#102030" stroke-width="1.5"/>
    <circle cx="20" cy="38" r="5" fill="#f5b942" stroke="#102030" stroke-width="1.5"/>
    <circle cx="50" cy="76" r="4.5" fill="#38d9f5"/>
  `,
  heat_shield: `
    <path d="M6,58 Q50,16 94,58 L88,78 Q50,52 12,78 Z" fill="#3b2517" stroke="#ff9b6a" stroke-width="3.6" stroke-linejoin="round"/>
    <path d="M16,60 Q50,28 84,60" fill="none" stroke="#f5b942" stroke-width="2.4" stroke-dasharray="8,5"/>
    <rect x="30" y="64" width="40" height="16" rx="3" fill="#182738" stroke="#9ec5e6" stroke-width="2.4"/>
    <line x1="50" y1="36" x2="50" y2="62" stroke="#ff9b6a" stroke-width="2" stroke-opacity="0.7"/>
  `,
  engine_ion: `
    <rect x="24" y="10" width="52" height="32" rx="4" fill="#16233a" stroke="#b191ff" stroke-width="3"/>
    <path d="M22,42 L78,42 L84,74 L16,74 Z" fill="#121830" stroke="#38d9f5" stroke-width="3"/>
    <ellipse cx="50" cy="76" rx="30" ry="9" fill="rgba(56,217,245,0.28)" stroke="#b191ff" stroke-width="2.8"/>
    <line x1="28" y1="54" x2="72" y2="54" stroke="#38d9f5" stroke-width="2" stroke-dasharray="4,3"/>
    <line x1="24" y1="64" x2="76" y2="64" stroke="#b191ff" stroke-width="2" stroke-dasharray="4,3"/>
    <circle cx="50" cy="26" r="6" fill="#38d9f5"/>
  `,
};

const DEBRIS_SVG_INNER: Record<CatalogEntry['shape'], string> = {
  booster: `
    <rect x="22" y="14" width="56" height="62" rx="4" fill="#1b2633" stroke="#f5b942" stroke-width="3.2"/>
    <polygon points="32,76 68,76 76,92 24,92" fill="#121a24" stroke="#f5b942" stroke-width="2.8"/>
    <line x1="22" y1="36" x2="78" y2="36" stroke="#f5b942" stroke-width="1.8" stroke-opacity="0.7"/>
    <line x1="22" y1="56" x2="78" y2="56" stroke="#f5b942" stroke-width="1.8" stroke-opacity="0.7"/>
  `,
  satellite: `
    <rect x="32" y="28" width="36" height="44" rx="4" fill="#2c2414" stroke="#f5b942" stroke-width="3"/>
    <rect x="4" y="38" width="26" height="24" fill="#122742" stroke="#38d9f5" stroke-width="2.4"/>
    <rect x="70" y="38" width="26" height="24" fill="#122742" stroke="#38d9f5" stroke-width="2.4"/>
    <line x1="50" y1="28" x2="50" y2="10" stroke="#f5b942" stroke-width="2.6"/>
    <circle cx="50" cy="10" r="4" fill="#ff5c6c"/>
  `,
  fairing: `
    <path d="M22,86 C20,38 38,14 78,12 L74,86 Z" fill="#1c2734" stroke="#9ec5e6" stroke-width="3.2"/>
    <path d="M36,78 C36,46 48,28 70,24" fill="none" stroke="#9ec5e6" stroke-width="1.8" stroke-dasharray="5,4"/>
  `,
  panel: `
    <rect x="10" y="28" width="80" height="44" rx="2" fill="#122844" stroke="#38d9f5" stroke-width="3"/>
    <path d="M30,28 L30,72 M50,28 L50,72 M70,28 L70,72 M10,50 L90,50" stroke="#38d9f5" stroke-width="1.6" stroke-opacity="0.7"/>
  `,
  probe: `
    <circle cx="50" cy="50" r="24" fill="#261f38" stroke="#b191ff" stroke-width="3.2"/>
    <line x1="50" y1="26" x2="50" y2="6" stroke="#b191ff" stroke-width="2.6"/>
    <line x1="74" y1="50" x2="94" y2="50" stroke="#b191ff" stroke-width="2.6"/>
    <line x1="26" y1="50" x2="6" y2="50" stroke="#b191ff" stroke-width="2.6"/>
    <line x1="50" y1="74" x2="50" y2="94" stroke="#b191ff" stroke-width="2.6"/>
    <circle cx="50" cy="50" r="8" fill="#38d9f5" fill-opacity="0.5"/>
  `,
  toolbag: `
    <rect x="18" y="30" width="64" height="46" rx="8" fill="#28313a" stroke="#e4f0fb" stroke-width="3"/>
    <path d="M36,30 L36,18 L64,18 L64,30" fill="none" stroke="#e4f0fb" stroke-width="3"/>
    <line x1="18" y1="48" x2="82" y2="48" stroke="#f5b942" stroke-width="2.4"/>
  `,
  wreck: `
    <polygon points="18,22 68,14 88,52 62,86 20,76 10,48" fill="#2b1720" stroke="#ff5c6c" stroke-width="3.2"/>
    <line x1="26" y1="30" x2="72" y2="70" stroke="#ff5c6c" stroke-width="2.2" stroke-dasharray="6,4"/>
    <line x1="66" y1="28" x2="28" y2="68" stroke="#f5b942" stroke-width="2"/>
  `,
  glove: `
    <path d="M32,84 L32,48 L22,42 Q18,36 24,33 L34,39 L34,20 Q34,14 40,14 Q45,14 45,20 L45,35 L48,16 Q48,10 54,10 Q59,10 59,16 L59,36 L63,19 Q64,13 70,14 Q74,16 73,22 L69,43 L76,28 Q79,23 84,26 Q87,29 84,35 L72,62 L70,84 Z" fill="#1e2d3d" stroke="#e4f0fb" stroke-width="2.8" stroke-linejoin="round"/>
    <rect x="30" y="74" width="42" height="10" rx="2" fill="#122233" stroke="#38d9f5" stroke-width="2.4"/>
    <line x1="36" y1="58" x2="66" y2="58" stroke="#f5b942" stroke-width="1.8" stroke-dasharray="4,3"/>
  `,
  spatula: `
    <rect x="28" y="10" width="44" height="36" rx="4" fill="#223344" stroke="#9ec5e6" stroke-width="3"/>
    <line x1="39" y1="17" x2="39" y2="39" stroke="#38d9f5" stroke-width="2.2"/>
    <line x1="50" y1="17" x2="50" y2="39" stroke="#38d9f5" stroke-width="2.2"/>
    <line x1="61" y1="17" x2="61" y2="39" stroke="#38d9f5" stroke-width="2.2"/>
    <path d="M46,46 L54,46 L53,88 Q50,92 47,88 Z" fill="#1a2634" stroke="#f5b942" stroke-width="2.8"/>
    <circle cx="50" cy="80" r="2.4" fill="#38d9f5"/>
  `,
  camera: `
    <rect x="18" y="28" width="52" height="48" rx="5" fill="#182636" stroke="#d8e8f8" stroke-width="3"/>
    <rect x="70" y="38" width="16" height="28" rx="2" fill="#223447" stroke="#9ec5e6" stroke-width="2.6"/>
    <circle cx="44" cy="52" r="14" fill="#0b1522" stroke="#38d9f5" stroke-width="2.8"/>
    <circle cx="44" cy="52" r="6" fill="#38d9f5" fill-opacity="0.45"/>
    <rect x="26" y="18" width="22" height="10" rx="2" fill="#132232" stroke="#f5b942" stroke-width="2.2"/>
    <circle cx="60" cy="36" r="3" fill="#ff5c6c"/>
  `,
  roadster: `
    <path d="M12,62 L22,42 L44,36 L68,38 L88,48 L90,62 Z" fill="#3a1622" stroke="#ff5c6c" stroke-width="3" stroke-linejoin="round"/>
    <path d="M36,42 L48,32 L64,34 L62,42 Z" fill="#12273a" stroke="#38d9f5" stroke-width="2"/>
    <circle cx="28" cy="64" r="10" fill="#0d1824" stroke="#e4f0fb" stroke-width="2.8"/>
    <circle cx="72" cy="64" r="10" fill="#0d1824" stroke="#e4f0fb" stroke-width="2.8"/>
    <circle cx="28" cy="64" r="3.5" fill="#f5b942"/>
    <circle cx="72" cy="64" r="3.5" fill="#f5b942"/>
  `,
  toaster: `
    <rect x="16" y="38" width="68" height="44" rx="10" fill="#243344" stroke="#d6e6f5" stroke-width="3.2"/>
    <rect x="28" y="20" width="18" height="18" rx="3" fill="#463119" stroke="#f5b942" stroke-width="2.4"/>
    <rect x="54" y="16" width="18" height="22" rx="3" fill="#463119" stroke="#f5b942" stroke-width="2.4"/>
    <line x1="26" y1="54" x2="74" y2="54" stroke="#38d9f5" stroke-width="1.6" stroke-opacity="0.6"/>
    <rect x="84" y="52" width="8" height="10" rx="2" fill="#ff5c6c"/>
  `,
  flamingo: `
    <ellipse cx="52" cy="54" rx="24" ry="15" fill="#421d36" stroke="#ff7ec3" stroke-width="3"/>
    <path d="M68,46 C82,36 80,14 66,14 C56,14 56,24 62,26" fill="none" stroke="#ff7ec3" stroke-width="4.2" stroke-linecap="round"/>
    <polygon points="56,25 48,30 58,31" fill="#f5b942"/>
    <circle cx="64" cy="21" r="2.2" fill="#e4f0fb"/>
    <path d="M48,68 L48,90 M56,68 L62,80 L54,84" fill="none" stroke="#9ec5e6" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
  `,
  jar: `
    <rect x="34" y="10" width="32" height="14" rx="3" fill="#5e4022" stroke="#e3a857" stroke-width="2.6"/>
    <path d="M26,28 Q26,24 32,24 L68,24 Q74,24 74,28 L76,82 Q76,90 66,90 L34,90 Q24,90 24,82 Z" fill="rgba(56,217,245,0.14)" stroke="#b6d9f2" stroke-width="3"/>
    <path d="M27,66 Q44,58 56,64 Q66,68 73,63 L74,82 Q74,87 66,87 L34,87 Q26,87 26,82 Z" fill="#6b7485" stroke="#c5d0e0" stroke-width="1.8"/>
    <rect x="33" y="40" width="34" height="18" rx="2" fill="#2b261d" stroke="#f5b942" stroke-width="1.6"/>
    <line x1="38" y1="47" x2="62" y2="47" stroke="#f5d073" stroke-width="1.6"/>
    <line x1="42" y1="53" x2="58" y2="53" stroke="#9ec5e6" stroke-width="1.2"/>
  `,
};

export function getPartSvgMarkup(defId: string): string {
  const inner = PART_SVG_INNER[defId] ?? PART_SVG_INNER.hardpoint_boom;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inner}</svg>`;
}

export function getDebrisSvgMarkup(shape: CatalogEntry['shape']): string {
  const inner = DEBRIS_SVG_INNER[shape] ?? DEBRIS_SVG_INNER.booster;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inner}</svg>`;
}

const imageCache = new Map<string, HTMLImageElement>();

function getOrLoadSvgImage(key: string, svg: string): HTMLImageElement | null {
  const existing = imageCache.get(key);
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null;
  }
  if (typeof Image === 'undefined') return null;
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  imageCache.set(key, img);
  return null;
}

export function getPartSprite(defId: string): HTMLImageElement | null {
  return getOrLoadSvgImage(`part:${defId}`, getPartSvgMarkup(defId));
}

export function getDebrisSprite(shape: CatalogEntry['shape']): HTMLImageElement | null {
  return getOrLoadSvgImage(`debris:${shape}`, getDebrisSvgMarkup(shape));
}

export function preloadAllSprites(): void {
  for (const id of Object.keys(PART_SVG_INNER)) {
    getPartSprite(id);
  }
  for (const shape of Object.keys(DEBRIS_SVG_INNER) as CatalogEntry['shape'][]) {
    getDebrisSprite(shape);
  }
}

/**
 * Crisp inline schematic SVG icons for topbar, HUD pills, and workbench toolbars.
 */
export const UI_ICONS = {
  blueprint: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3" width="14" height="14" rx="2"/><path d="M3 8h14M8 3v14"/></svg>`,
  orbit: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="3.5"/><ellipse cx="10" cy="10" rx="8" ry="4.5" transform="rotate(-24 10 10)"/></svg>`,
  research: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M8 3h4M9 3v5l-4.5 7.5A1.2 1.2 0 0 0 5.5 17h9a1.2 1.2 0 0 0 1-1.5L11 8V3"/><path d="M6.5 13h7"/></svg>`,
  contracts: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="3" width="12" height="14" rx="2"/><path d="M7 7h6M7 10.5h6M7 14h4"/></svg>`,
  museum: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 7.5 10 3l7.5 4.5H2.5Z"/><path d="M4.5 7.5v7.5M8.2 7.5v7.5M11.8 7.5v7.5M15.5 7.5v7.5M2.5 15h15M2 17h16"/></svg>`,
  newspaper: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3" y="3.5" width="14" height="13" rx="1.8"/><path d="M6 7h8M6 10.5h4M6 13.5h4M12 10.5h2v3h-2z"/></svg>`,
  symmetry: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 2.5v15" stroke-dasharray="2.5,2"/><polygon points="8,5.5 3,10 8,14.5"/><polygon points="12,5.5 17,10 12,14.5"/></svg>`,
  target: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="6"/><circle cx="10" cy="10" r="2"/><path d="M10 2v3M10 15v3M2 10h3M15 10h3"/></svg>`,
  settings: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="3"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"/></svg>`,
  launch: `<svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10 2.5c2.8 2 4 5.5 4 9.5l-4-2-4 2c0-4 1.2-7.5 4-9.5Z"/><path d="M8 14.5 10 18l2-3.5"/></svg>`,
  funds: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5v9M12.5 7.8c0-1-1.1-1.6-2.5-1.6s-2.4.6-2.4 1.6 1 1.5 2.4 1.8 2.5.8 2.5 1.9-1.1 1.7-2.5 1.7-2.5-.7-2.5-1.7"/></svg>`,
  kessler: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M10 3 17.5 16.5h-15L10 3Z"/><path d="M10 8v4M10 14.2v.4"/></svg>`,
  cleared: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="10" cy="10" r="7.5"/><path d="m6.5 10.2 2.3 2.4 4.8-5.2"/></svg>`,
  parts: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1"/><rect x="11" y="3.5" width="5.5" height="5.5" rx="1"/><rect x="3.5" y="11" width="13" height="5.5" rx="1"/></svg>`,
  truss: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 6h14M3 14h14M4 6l4 8 4-8 4 8"/></svg>`,
  panel: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 15 15 4l2 2L6 17l-2-2Z"/></svg>`,
  trash: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M4 6h12M8 6V4h4v2M6 6l.8 10h6.4L14 6"/></svg>`,
  rotate: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M15.5 10a5.5 5.5 0 1 1-1.6-3.9"/><path d="M15.5 3.5v3.2h-3.2"/></svg>`,
  autopilot: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="10" cy="10" r="6.5"/><path d="M10 3.5v2.5M10 14v2.5M3.5 10H6M14 10h2.5"/><circle cx="10" cy="10" r="1.8" fill="currentColor"/></svg>`,
  shield: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 2.5 16.5 5v4.5c0 4-2.8 6.8-6.5 8-3.7-1.2-6.5-4-6.5-8V5L10 2.5Z"/></svg>`,
  clamp: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 14V7l3-2M15 14V7l-3-2M4 14h12v2.5H4Z"/></svg>`,
  sail: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><polygon points="10,2.5 17,10 10,17.5 3,10"/><path d="M10 2.5v15M3 10h14"/></svg>`,
  grapple: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M10 17V7M10 7 5.5 3.5M10 7l4.5-3.5M10 7V2.5"/><circle cx="10" cy="15" r="2.2"/></svg>`,
  net: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><polygon points="10,2.5 17.5,10 10,17.5 2.5,10"/><path d="M6.5 6.5 13.5 13.5M13.5 6.5 6.5 13.5"/></svg>`,
  laser: `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 15 11 7"/><circle cx="14.5" cy="5.5" r="2.5"/><path d="M14.5 2v1M18 5.5h-1M14.5 9V8"/></svg>`,
};

/**
 * Renders a machined aerospace interstage collar / mounting flange seamlessly bridging two
 * attached rocket or collector block parts (not trusses or freeform panels).
 */
export function drawPartConnectionSeam(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  spanWidth: number,
  kind: 'fuel_collar' | 'mount_collar',
  highlight = false
): void {
  const halfW = spanWidth * 0.5;
  const collarH = kind === 'fuel_collar' ? 0.24 : 0.2;
  const halfH = collarH * 0.5;

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Machined sleeve bridging the seam
  ctx.fillStyle = highlight ? 'rgba(60, 227, 150, 0.35)' : '#102234';
  ctx.strokeStyle = highlight ? '#3ce396' : kind === 'fuel_collar' ? '#5cb8e6' : '#85a9c7';
  ctx.lineWidth = 0.045;
  ctx.beginPath();
  ctx.rect(-halfW, -halfH, spanWidth, collarH);
  ctx.fill();
  ctx.stroke();

  // Center gasket hairline
  ctx.strokeStyle = highlight ? '#3ce396' : '#08111b';
  ctx.lineWidth = 0.04;
  ctx.beginPath();
  ctx.moveTo(-halfW + 0.04, 0);
  ctx.lineTo(halfW - 0.04, 0);
  ctx.stroke();

  if (kind === 'fuel_collar') {
    // Twin umbilical fuel/power feedlines crossing the interstage seam
    const pipeX = halfW * 0.52;
    ctx.fillStyle = '#1b354d';
    ctx.strokeStyle = '#38d9f5';
    ctx.lineWidth = 0.032;
    for (const sx of [-pipeX, pipeX]) {
      ctx.beginPath();
      ctx.rect(sx - 0.065, -halfH - 0.08, 0.13, collarH + 0.16);
      ctx.fill();
      ctx.stroke();
    }
    // Center structural clamp lock
    ctx.fillStyle = '#f5b942';
    ctx.fillRect(-0.08, -0.045, 0.16, 0.09);
  } else {
    // Corner gusset brackets & alignment flange bolts
    const gusW = Math.min(0.18, spanWidth * 0.22);
    ctx.fillStyle = '#203b54';
    ctx.strokeStyle = '#9ec5e6';
    ctx.lineWidth = 0.03;
    ctx.fillRect(-halfW - 0.04, -halfH - 0.05, gusW, collarH + 0.1);
    ctx.strokeRect(-halfW - 0.04, -halfH - 0.05, gusW, collarH + 0.1);
    ctx.fillRect(halfW - gusW + 0.04, -halfH - 0.05, gusW, collarH + 0.1);
    ctx.strokeRect(halfW - gusW + 0.04, -halfH - 0.05, gusW, collarH + 0.1);
  }

  // Machined flange rivets along the seam
  const bolts = Math.max(2, Math.min(6, Math.round(spanWidth / 0.34)));
  ctx.fillStyle = highlight ? '#3ce396' : '#7ee8ff';
  for (let i = 0; i < bolts; i++) {
    const bx = bolts === 1 ? 0 : -halfW * 0.78 + (i / (bolts - 1)) * (spanWidth * 0.78);
    ctx.beginPath();
    ctx.arc(bx, 0, 0.03, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Draw a schematic material-coded custom panel between (ax, ay) and (bx, by)
 * in the current canvas coordinate transform (meters, +y up or +y down).
 */
export function drawSchematicPanel(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  thickness: number,
  materialId: PanelMaterialId,
  damageRatio = 0 // 0 healthy .. 1 broken
): void {
  const mat = PANEL_MATERIALS[materialId];
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return;
  const angle = Math.atan2(dy, dx);

  ctx.save();
  ctx.translate((ax + bx) * 0.5, (ay + by) * 0.5);
  ctx.rotate(angle);

  const halfL = len * 0.5;
  const halfT = thickness * 0.5;

  ctx.fillStyle = mat.fill;
  ctx.strokeStyle = damageRatio > 0.5 ? '#ff5c6c' : mat.stroke;
  ctx.lineWidth = Math.max(0.05, Math.min(0.11, thickness * 0.28));

  ctx.beginPath();
  ctx.rect(-halfL, -halfT, len, thickness);
  ctx.fill();
  ctx.stroke();

  // Procedural material schematic hatching
  ctx.save();
  ctx.beginPath();
  ctx.rect(-halfL, -halfT, len, thickness);
  ctx.clip();

  ctx.strokeStyle = mat.stroke;
  ctx.fillStyle = mat.stroke;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = Math.max(0.03, thickness * 0.12);

  if (mat.hatch === 'dots') {
    const step = 0.24;
    for (let x = -halfL + 0.12; x < halfL; x += step) {
      ctx.beginPath();
      ctx.arc(x, -halfT * 0.32, 0.035, 0, Math.PI * 2);
      ctx.arc(x + step * 0.5, halfT * 0.32, 0.035, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mat.hatch === 'diag') {
    const step = 0.34;
    ctx.beginPath();
    for (let x = -halfL - thickness; x < halfL + thickness; x += step) {
      ctx.moveTo(x, -halfT);
      ctx.lineTo(x + thickness, halfT);
    }
    ctx.stroke();
  } else if (mat.hatch === 'cross') {
    const step = 0.36;
    ctx.beginPath();
    for (let x = -halfL - thickness; x < halfL + thickness; x += step) {
      ctx.moveTo(x, -halfT);
      ctx.lineTo(x + thickness, halfT);
      ctx.moveTo(x + thickness, -halfT);
      ctx.lineTo(x, halfT);
    }
    ctx.stroke();
  } else if (mat.hatch === 'foam') {
    const step = 0.26;
    ctx.beginPath();
    for (let x = -halfL + 0.14; x < halfL; x += step) {
      ctx.moveTo(x, -halfT);
      ctx.lineTo(x, halfT);
    }
    ctx.moveTo(-halfL, 0);
    ctx.lineTo(halfL, 0);
    ctx.stroke();
  } else if (mat.hatch === 'double') {
    ctx.beginPath();
    ctx.moveTo(-halfL, 0);
    ctx.lineTo(halfL, 0);
    const step = 0.42;
    for (let x = -halfL + 0.2; x < halfL; x += step) {
      ctx.moveTo(x, -halfT);
      ctx.lineTo(x, halfT);
    }
    ctx.stroke();
  }

  ctx.restore();
  ctx.restore();
}

/**
 * Draw a schematic point-to-point structural truss girder between (ax, ay) and (bx, by).
 */
export function drawSchematicTruss(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  color = '#6a94b8'
): void {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len < 0.05) return;
  const angle = Math.atan2(dy, dx);
  const w = 0.16;

  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(angle);

  ctx.strokeStyle = color;
  ctx.lineWidth = 0.055;
  ctx.beginPath();
  ctx.moveTo(0, -w * 0.5);
  ctx.lineTo(len, -w * 0.5);
  ctx.moveTo(0, w * 0.5);
  ctx.lineTo(len, w * 0.5);

  const bays = Math.max(2, Math.round(len / 0.45));
  const step = len / bays;
  for (let i = 0; i < bays; i++) {
    const x0 = i * step;
    const x1 = (i + 1) * step;
    if (i % 2 === 0) {
      ctx.moveTo(x0, -w * 0.5);
      ctx.lineTo(x1, w * 0.5);
    } else {
      ctx.moveTo(x0, w * 0.5);
      ctx.lineTo(x1, -w * 0.5);
    }
  }
  ctx.stroke();

  // End rivets
  ctx.fillStyle = '#38d9f5';
  ctx.beginPath();
  ctx.arc(0, 0, 0.07, 0, Math.PI * 2);
  ctx.arc(len, 0, 0.07, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
