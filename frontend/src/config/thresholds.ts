import { create } from 'zustand';

/**
 * Administrator-configurable alert thresholds (brief §10).
 * These are DEMO DEFAULTS only – production limits must come from the OEM /
 * customer because safe limits depend on chemistry, pack design and calibration.
 */
export interface Thresholds {
  lowSoc: number;
  lowSocClear: number;
  battTempHigh: number;
  battTempClear: number;
  motorTempHigh: number;
  motorTempClear: number;
  inverterTempHigh: number;
  inverterTempClear: number;
  offlineMinutes: number;
  delayedMinutes: number;
  energyAnomalyPct: number;
  movingSpeedKmh: number;
  rangeWindowHours: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  lowSoc: 20,
  lowSocClear: 25,
  battTempHigh: 45,
  battTempClear: 42,
  motorTempHigh: 110,
  motorTempClear: 100,
  inverterTempHigh: 85,
  inverterTempClear: 80,
  offlineMinutes: 15,
  delayedMinutes: 2,
  energyAnomalyPct: 15,
  movingSpeedKmh: 1,
  rangeWindowHours: 2,
};

const KEY = 'ev-fleet-thresholds';

function load(): Thresholds {
  try {
    const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(KEY) : null;
    return raw ? { ...DEFAULT_THRESHOLDS, ...JSON.parse(raw) } : DEFAULT_THRESHOLDS;
  } catch {
    return DEFAULT_THRESHOLDS;
  }
}

interface ThresholdStore {
  thresholds: Thresholds;
  update: (patch: Partial<Thresholds>) => void;
  reset: () => void;
}

export const useThresholds = create<ThresholdStore>((set) => ({
  thresholds: load(),
  update: (patch) =>
    set((s) => {
      const thresholds = { ...s.thresholds, ...patch };
      try { sessionStorage.setItem(KEY, JSON.stringify(thresholds)); } catch { /* ignore */ }
      return { thresholds };
    }),
  reset: () => {
    try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
    set({ thresholds: DEFAULT_THRESHOLDS });
  },
}));

/** Non-React accessor used by the simulator's rule engine. */
export const getThresholds = () => useThresholds.getState().thresholds;
