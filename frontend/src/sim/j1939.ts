/**
 * SAE J1939 helpers: 29-bit identifier composition and Intel (little-endian)
 * signal packing, as used on J1939-based EV networks.
 *
 * 29-bit ID = Priority(3) | EDP(1) | DP(1) | PF(8) | PS(8) | SA(8)
 *   PF < 240  → PDU1 (peer-to-peer): PS is the destination address
 *   PF ≥ 240  → PDU2 (broadcast):   PS is the group extension, part of the PGN
 */
export interface J1939Id {
  priority: number;
  edp: number;
  dp: number;
  pf: number;
  ps: number;
  sa: number;
  pgn: number;
  pdu: 'PDU1' | 'PDU2';
  da: number | null;
}

export function buildId(priority: number, pgn: number, sa: number, da = 0xff): number {
  const dp = (pgn >> 16) & 0x3;
  const pf = (pgn >> 8) & 0xff;
  const ps = pf < 240 ? da & 0xff : pgn & 0xff;
  return (((priority & 0x7) << 26) | (dp << 24) | (pf << 16) | (ps << 8) | (sa & 0xff)) >>> 0;
}

export function parseId(id: number): J1939Id {
  const priority = (id >>> 26) & 0x7;
  const edp = (id >>> 25) & 0x1;
  const dp = (id >>> 24) & 0x1;
  const pf = (id >>> 16) & 0xff;
  const ps = (id >>> 8) & 0xff;
  const sa = id & 0xff;
  const pdu1 = pf < 240;
  const pgn = ((edp << 17) | (dp << 16) | (pf << 8) | (pdu1 ? 0 : ps)) >>> 0;
  return { priority, edp, dp, pf, ps, sa, pgn, pdu: pdu1 ? 'PDU1' : 'PDU2', da: pdu1 ? ps : null };
}

export const hex = (n: number, w = 2) => n.toString(16).toUpperCase().padStart(w, '0');

export interface SignalLayout {
  startBit: number;
  length: number;
  factor: number;
  offset: number;
  signed?: boolean;
}

/** Physical → raw → bits (Intel byte order). Out-of-range values are clamped to the raw range. */
export function packSignal(data: Uint8Array, s: SignalLayout, physical: number): number {
  let raw = Math.round((physical - s.offset) / s.factor);
  const maxU = 2 ** s.length - 1;
  if (s.signed) {
    const lo = -(2 ** (s.length - 1));
    const hi = 2 ** (s.length - 1) - 1;
    raw = Math.max(lo, Math.min(hi, raw));
    if (raw < 0) raw += 2 ** s.length;
  } else {
    raw = Math.max(0, Math.min(maxU, raw));
  }
  for (let i = 0; i < s.length; i++) {
    const bit = s.startBit + i;
    const byte = bit >> 3;
    const mask = 1 << (bit & 7);
    if (Math.floor(raw / 2 ** i) % 2) data[byte] |= mask;
    else data[byte] &= ~mask;
  }
  return raw;
}

export function unpackRaw(data: Uint8Array, s: SignalLayout): number {
  let raw = 0;
  for (let i = 0; i < s.length; i++) {
    const bit = s.startBit + i;
    if (data[bit >> 3] & (1 << (bit & 7))) raw += 2 ** i;
  }
  if (s.signed && raw >= 2 ** (s.length - 1)) raw -= 2 ** s.length;
  return raw;
}

export function unpackSignal(data: Uint8Array, s: SignalLayout): number {
  return unpackRaw(data, s) * s.factor + s.offset;
}

/** J1939 DM1 DTC: SPN(19) + FMI(5) + CM(1) + OC(7), packed into 4 bytes. */
export function encodeDtc(spn: number, fmi: number, oc: number): number[] {
  return [spn & 0xff, (spn >> 8) & 0xff, (((spn >> 16) & 0x7) << 5) | (fmi & 0x1f), oc & 0x7f];
}

export function decodeDtc(b: number[]): { spn: number; fmi: number; oc: number } {
  return { spn: b[0] | (b[1] << 8) | (((b[2] >> 5) & 0x7) << 16), fmi: b[2] & 0x1f, oc: b[3] & 0x7f };
}

/** Bits on the wire for an extended 8-byte frame, incl. worst-case stuffing (≈ 160 bits). */
export const EXT_FRAME_BITS = 160;
