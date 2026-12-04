import type { LatLng } from '@/domain/types';

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

export function haversineM(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearingDeg(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** Offset a centre point by metres east (x) and north (y). */
export function offsetM(c: LatLng, x: number, y: number): LatLng {
  return { lat: c.lat + y / 111320, lng: c.lng + x / (111320 * Math.cos(rad(c.lat))) };
}

export function squareAround(c: LatLng, halfM: number): LatLng[] {
  return [offsetM(c, -halfM, -halfM), offsetM(c, halfM, -halfM), offsetM(c, halfM, halfM), offsetM(c, -halfM, halfM)];
}

export function pointInPolygon(p: LatLng, poly: LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.lat > p.lat !== b.lat > p.lat && p.lng < ((b.lng - a.lng) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lng) inside = !inside;
  }
  return inside;
}

export interface Polyline { points: LatLng[]; cum: number[]; length: number }

export function buildPolyline(points: LatLng[]): Polyline {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + haversineM(points[i - 1], points[i]));
  return { points, cum, length: cum[cum.length - 1] };
}

export function pointAt(pl: Polyline, s: number): { p: LatLng; heading: number } {
  const d = ((s % pl.length) + pl.length) % pl.length;
  let i = 1;
  while (i < pl.cum.length - 1 && pl.cum[i] < d) i++;
  const a = pl.points[i - 1], b = pl.points[i];
  const seg = pl.cum[i] - pl.cum[i - 1] || 1;
  const f = (d - pl.cum[i - 1]) / seg;
  return { p: { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f }, heading: bearingDeg(a, b) };
}
