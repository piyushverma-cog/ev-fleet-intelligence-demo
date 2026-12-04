import { useMemo } from 'react';
import type { LatLng, Site } from '@/domain/types';
import { FENCE_COLORS, type MapMarker, type MapPath } from './types';
import { Legend } from './Legend';

interface Props { site: Site; markers: MapMarker[]; paths?: MapPath[]; showRoutes?: boolean; onMarkerClick?: (id: string) => void; height?: number | string; legend?: boolean; note?: string }

/** Key-less fallback: an SVG site plan projected from the same coordinates. */
export function SchematicMap({ site, markers, paths = [], showRoutes = true, onMarkerClick, height = '100%', legend = true, note }: Props) {
  const W = 1000, H = 640, pad = 50;
  const proj = useMemo(() => {
    const pts: LatLng[] = [...site.geofences.flatMap((f) => f.polygon), ...site.routes.flatMap((r) => r.points)];
    const lats = pts.map((p) => p.lat), lngs = pts.map((p) => p.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const kx = Math.cos((site.center.lat * Math.PI) / 180);
    const sx = (W - 2 * pad) / ((maxLng - minLng) * kx), sy = (H - 2 * pad) / (maxLat - minLat);
    const s = Math.min(sx, sy);
    const ox = (W - (maxLng - minLng) * kx * s) / 2, oy = (H - (maxLat - minLat) * s) / 2;
    return (p: LatLng) => ({ x: ox + (p.lng - minLng) * kx * s, y: H - (oy + (p.lat - minLat) * s) });
  }, [site]);
  const poly = (pts: LatLng[]) => pts.map((p) => { const q = proj(p); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(' ');

  return (
    <div className="ev-map" style={{ height, background: 'linear-gradient(180deg,#EEF2F7,#E6ECF3)' }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <defs>
          <pattern id="evgrid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="#DCE3EC" strokeWidth="1" /></pattern>
        </defs>
        <rect width={W} height={H} fill="url(#evgrid)" />
        {showRoutes && site.routes.map((r) => (
          <g key={r.id}>
            <polyline points={poly(r.points)} fill="none" stroke="#FFFFFF" strokeWidth={11} strokeLinejoin="round" strokeLinecap="round" />
            <polyline points={poly(r.points)} fill="none" stroke="#C9D2DE" strokeWidth={7} strokeLinejoin="round" strokeLinecap="round" />
          </g>
        ))}
        {site.geofences.map((f) => {
          const c = proj(f.center);
          return (
            <g key={f.id}>
              <polygon points={poly(f.polygon)} fill={FENCE_COLORS[f.kind]} fillOpacity={0.13} stroke={FENCE_COLORS[f.kind]} strokeWidth={1.5} strokeDasharray="5 4" />
              <text x={c.x} y={c.y - 2} textAnchor="middle" fontSize={13} fontWeight={600} fill={FENCE_COLORS[f.kind]}>{f.name}</text>
            </g>
          );
        })}
        {paths.map((p) => <polyline key={p.id} points={poly(p.points)} fill="none" stroke={p.color} strokeWidth={p.weight ?? 4} strokeDasharray={p.dashed ? '6 6' : undefined} strokeLinejoin="round" strokeLinecap="round" />)}
        {markers.map((m) => {
          const q = proj(m.pos);
          return (
            <g key={m.id} transform={`translate(${q.x},${q.y})`} style={{ cursor: onMarkerClick ? 'pointer' : undefined, transition: 'transform 0.9s linear' }} onClick={() => onMarkerClick?.(m.id)} opacity={m.dim ? 0.55 : 1}>
              {m.ring && <circle r={20} fill={m.color} fillOpacity={0.18} />}
              <circle r={13} fill={m.color} stroke={m.ring ? '#111827' : '#fff'} strokeWidth={m.ring ? 3 : 2.5} />
              <text y={4} textAnchor="middle" fontSize={10.5} fontWeight={700} fill="#fff">{m.label}</text>
            </g>
          );
        })}
      </svg>
      {note && <div className="ev-map-note">{note}</div>}
      {legend && <Legend />}
    </div>
  );
}
