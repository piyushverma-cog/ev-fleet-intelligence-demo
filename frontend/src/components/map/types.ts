import type { LatLng } from '@/domain/types';

export interface MapMarker { id: string; pos: LatLng; color: string; label: string; heading?: number; ring?: boolean; dim?: boolean }
export interface MapPath { id: string; points: LatLng[]; color: string; weight?: number; dashed?: boolean; endpoints?: boolean }

export const FENCE_COLORS: Record<string, string> = {
  charging: '#4F7FF0', loading: '#43A566', dump: '#E77A2D', workshop: '#9A62E8', parking: '#64748B', gate: '#43988E', stop: '#43988E',
};
