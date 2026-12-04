import { create } from 'zustand';
import type { Metric } from '@/domain/calc';

interface UiState {
  metric: Metric | null;
  showMath: (m: Metric) => void;
  closeMath: () => void;
}
export const useUi = create<UiState>((set) => ({
  metric: null,
  showMath: (metric) => set({ metric }),
  closeMath: () => set({ metric: null }),
}));
