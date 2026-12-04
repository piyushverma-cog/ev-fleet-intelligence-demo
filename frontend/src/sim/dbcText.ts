/** Minimal DBC text export / import for the Signal Register. */
import { MESSAGES, ECU_BY_SA } from './dbc';
import { buildId } from './j1939';

export function exportDbc(): string {
  const lines = [
    'VERSION "Cognecto EV fleet demo signal map v0.3 (DEMO – pending OEM DBC)"',
    '',
    'NS_ :',
    '',
    'BS_:',
    '',
    `BU_: ${[...new Set(MESSAGES.map((m) => ECU_BY_SA[m.sa]?.short ?? 'ECU'))].join(' ')} TCU`,
    '',
  ];
  for (const m of MESSAGES) {
    const id = (buildId(m.priority, m.pgn, m.sa, m.da) | 0x80000000) >>> 0; // extended-frame flag
    lines.push(`BO_ ${id} ${m.key}: 8 ${ECU_BY_SA[m.sa]?.short ?? 'Vector__XXX'}`);
    for (const s of m.signals) {
      lines.push(` SG_ ${s.name} : ${s.startBit}|${s.length}@1${s.signed ? '-' : '+'} (${s.factor},${s.offset}) [${s.min}|${s.max}] "${s.unit}" TCU`);
    }
    lines.push('');
  }
  for (const m of MESSAGES) {
    const id = (buildId(m.priority, m.pgn, m.sa, m.da) | 0x80000000) >>> 0;
    lines.push(`CM_ BO_ ${id} "${m.name} – ${m.standard}; cycle ${m.cycleMs} ms";`);
    for (const s of m.signals) if (s.enumMap) lines.push(`VAL_ ${id} ${s.name} ${Object.entries(s.enumMap).map(([k, v]) => `${k} "${v}"`).join(' ')} ;`);
  }
  return lines.join('\n');
}

export interface ParsedSignal { name: string; startBit: number; length: number; intel: boolean; signed: boolean; factor: number; offset: number; min: number; max: number; unit: string }
export interface ParsedMessage { id: number; name: string; dlc: number; sender: string; signals: ParsedSignal[] }

export function parseDbc(text: string): ParsedMessage[] {
  const out: ParsedMessage[] = [];
  let cur: ParsedMessage | null = null;
  const bo = /^BO_\s+(\d+)\s+(\w+)\s*:\s*(\d+)\s+(\w+)/;
  const sg = /^\s*SG_\s+(\w+)\s*(?:\w+\s*)?:\s*(\d+)\|(\d+)@([01])([+-])\s*\(([^,]+),([^)]+)\)\s*\[([^|]+)\|([^\]]+)\]\s*"([^"]*)"/;
  for (const line of text.split(/\r?\n/)) {
    const b = line.match(bo);
    if (b) { cur = { id: Number(b[1]) & 0x1fffffff, name: b[2], dlc: Number(b[3]), sender: b[4], signals: [] }; out.push(cur); continue; }
    const s = line.match(sg);
    if (s && cur) cur.signals.push({ name: s[1], startBit: Number(s[2]), length: Number(s[3]), intel: s[4] === '1', signed: s[5] === '-', factor: Number(s[6]), offset: Number(s[7]), min: Number(s[8]), max: Number(s[9]), unit: s[10] });
  }
  return out;
}
