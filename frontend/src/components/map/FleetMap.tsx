import { useEffect, useRef } from 'react';
import type { LatLng, Site } from '@/domain/types';
import { runtimeConfig } from '@/config/runtimeConfig';
import { useGoogleMaps } from './useGoogleMaps';
import { SchematicMap } from './SchematicMap';
import { FENCE_COLORS, type MapMarker, type MapPath } from './types';
import { Legend } from './Legend';

interface Props {
  site: Site;
  markers: MapMarker[];
  paths?: MapPath[];
  showRoutes?: boolean;
  onMarkerClick?: (id: string) => void;
  height?: number | string;
  legend?: boolean;
  /** Fit the view to these points (e.g. a replayed trip) instead of the site default. */
  fitTo?: LatLng[];
}

/** Google map when a key is configured, otherwise a clearly-labelled schematic site plan. */
export function FleetMap(props: Props) {
  const { ready, error } = useGoogleMaps();
  if (!ready) {
    return <SchematicMap {...props} note={error === 'missing-key' ? 'Schematic view · add VITE_GOOGLE_MAPS_API_KEY for Google Maps' : error ? 'Schematic view · Google Maps unavailable' : 'Loading map…'} />;
  }
  return <GoogleFleetMap {...props} />;
}

/** Minimal HTML overlay so labels and vehicle pins can use real CSS (Marker labels cannot). */
interface HtmlPin { setPosition(p: google.maps.LatLngLiteral): void; setContent(html: string, z?: number): void; remove(): void; el: HTMLDivElement }
function createPin(map: google.maps.Map, pos: google.maps.LatLngLiteral, html: string, z = 1): HtmlPin {
  class Pin extends google.maps.OverlayView {
    el = document.createElement('div');
    pos = pos;
    constructor() { super(); this.el.className = 'ev-gm-pin'; this.el.innerHTML = html; this.el.style.zIndex = String(z); this.setMap(map); }
    onAdd() { this.getPanes()!.overlayMouseTarget.appendChild(this.el); }
    draw() {
      const pt = this.getProjection()?.fromLatLngToDivPixel(new google.maps.LatLng(this.pos));
      if (pt) { this.el.style.left = `${pt.x}px`; this.el.style.top = `${pt.y}px`; }
    }
    onRemove() { this.el.remove(); }
  }
  const p = new Pin();
  return {
    el: p.el,
    setPosition(np) { p.pos = np; p.draw(); },
    setContent(h, nz) { if (p.el.innerHTML !== h) p.el.innerHTML = h; if (nz !== undefined) p.el.style.zIndex = String(nz); },
    remove() { p.setMap(null); },
  };
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const vehicleHtml = (m: MapMarker) =>
  `<div class="ev-gm-veh${m.ring ? ' ev-gm-veh--focus' : ''}${m.dim ? ' ev-gm-veh--dim' : ''}" style="--c:${m.color}"><span class="ev-gm-veh-dot"></span>${esc(m.label)}</div>`;
const fenceHtml = (name: string, color: string) => `<div class="ev-gm-fence" style="--c:${color}"><i></i>${esc(name)}</div>`;

function GoogleFleetMap({ site, markers, paths = [], showRoutes = true, onMarkerClick, height = '100%', legend = true, fitTo }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<google.maps.Map | null>(null);
  const overlays = useRef<(google.maps.Polygon | google.maps.Polyline)[]>([]);
  const labels = useRef<HtmlPin[]>([]);
  const pins = useRef(new Map<string, HtmlPin>());
  const pathLines = useRef<(google.maps.Polyline | HtmlPin)[]>([]);
  const clickRef = useRef(onMarkerClick);
  clickRef.current = onMarkerClick;

  // map + static site layers (zones, haul roads)
  useEffect(() => {
    if (!el.current) return;
    if (!map.current) {
      map.current = new google.maps.Map(el.current, {
        center: site.center, zoom: site.zoom, mapTypeId: 'satellite', tilt: 0,
        streetViewControl: false, fullscreenControl: true, clickableIcons: false, rotateControl: false,
        mapTypeControlOptions: { position: google.maps.ControlPosition.TOP_RIGHT, mapTypeIds: ['satellite', 'hybrid', 'roadmap'] },
        ...(runtimeConfig.googleMapsMapId ? { mapId: runtimeConfig.googleMapsMapId } : {}),
      });
    }
    if (!fitTo) {
      // Frame the whole site layout (zones + haul roads) rather than a fixed zoom.
      const b = new google.maps.LatLngBounds();
      site.geofences.forEach((f) => f.polygon.forEach((p) => b.extend(p)));
      site.routes.forEach((r) => r.points.forEach((p) => b.extend(p)));
      map.current.fitBounds(b, 36);
    }
    overlays.current.forEach((o) => o.setMap(null));
    labels.current.forEach((l) => l.remove());
    overlays.current = [];
    labels.current = [];
    if (showRoutes) {
      for (const r of site.routes) {
        overlays.current.push(new google.maps.Polyline({ map: map.current, path: r.points, strokeColor: '#1F2937', strokeOpacity: 0.55, strokeWeight: 7, clickable: false, zIndex: 1 }));
        overlays.current.push(new google.maps.Polyline({ map: map.current, path: r.points, strokeColor: '#F5E6B8', strokeOpacity: 0.8, strokeWeight: 3, clickable: false, zIndex: 2 }));
      }
    }
    for (const f of site.geofences) {
      const c = FENCE_COLORS[f.kind];
      overlays.current.push(new google.maps.Polygon({ map: map.current, paths: f.polygon, strokeColor: c, strokeOpacity: 0.95, strokeWeight: 2, fillColor: c, fillOpacity: 0.22, clickable: false, zIndex: 3 }));
      const top = f.polygon.reduce((a, p) => (p.lat > a ? p.lat : a), -90);
      labels.current.push(createPin(map.current, { lat: top, lng: f.center.lng }, fenceHtml(f.name, c), 2));
    }
  }, [site, showRoutes]); // eslint-disable-line react-hooks/exhaustive-deps

  // live vehicle pins
  useEffect(() => {
    if (!map.current) return;
    const seen = new Set<string>();
    for (const m of markers) {
      seen.add(m.id);
      let g = pins.current.get(m.id);
      if (!g) {
        g = createPin(map.current, m.pos, vehicleHtml(m), 10);
        const id = m.id;
        g.el.addEventListener('click', () => clickRef.current?.(id));
        if (onMarkerClick) g.el.style.cursor = 'pointer';
        pins.current.set(m.id, g);
      }
      g.setPosition(m.pos);
      g.setContent(vehicleHtml(m), m.ring ? 30 : 10);
    }
    for (const [id, g] of pins.current) if (!seen.has(id)) { g.remove(); pins.current.delete(id); }
  }, [markers]); // eslint-disable-line react-hooks/exhaustive-deps

  // replay / trail paths
  useEffect(() => {
    if (!map.current) return;
    pathLines.current.forEach((p) => ('remove' in p ? p.remove() : p.setMap(null)));
    pathLines.current = [];
    for (const p of paths) {
      if (p.points.length < 2) continue;
      if (p.dashed) {
        pathLines.current.push(new google.maps.Polyline({
          map: map.current, path: p.points, strokeOpacity: 0, zIndex: 5,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, strokeColor: p.color, scale: 2.5 }, offset: '0', repeat: '10px' }],
        }));
      } else {
        pathLines.current.push(new google.maps.Polyline({ map: map.current, path: p.points, strokeColor: '#0B1020', strokeOpacity: 0.6, strokeWeight: (p.weight ?? 4) + 4, zIndex: 6 }));
        pathLines.current.push(new google.maps.Polyline({
          map: map.current, path: p.points, strokeColor: p.color, strokeOpacity: 1, strokeWeight: p.weight ?? 4, zIndex: 7,
          icons: [{ icon: { path: google.maps.SymbolPath.FORWARD_OPEN_ARROW, scale: 2, strokeColor: '#FFFFFF', strokeWeight: 1.5 }, offset: '40px', repeat: '120px' }],
        }));
      }
      if (p.endpoints) {
        pathLines.current.push(createPin(map.current, p.points[0], '<div class="ev-gm-end ev-gm-end--start" title="Start"></div>', 8));
        pathLines.current.push(createPin(map.current, p.points[p.points.length - 1], '<div class="ev-gm-end ev-gm-end--finish" title="End"></div>', 8));
      }
    }
  }, [paths]);

  // fit the view to a trip / window when asked
  const fitKey = fitTo && fitTo.length ? `${fitTo.length}:${fitTo[0].lat}:${fitTo[fitTo.length - 1].lng}` : '';
  useEffect(() => {
    if (!map.current || !fitTo || fitTo.length < 2) return;
    const b = new google.maps.LatLngBounds();
    fitTo.forEach((p) => b.extend(p));
    map.current.fitBounds(b, 28);
    const once = map.current.addListener('idle', () => { if (map.current!.getZoom()! > 17) map.current!.setZoom(17); once.remove(); });
  }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { pins.current.forEach((g) => g.remove()); pins.current.clear(); labels.current.forEach((l) => l.remove()); }, []);

  return (
    <div className="ev-map" style={{ height }}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} />
      {legend && <Legend />}
    </div>
  );
}

export { Legend };
