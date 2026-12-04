import { create } from 'zustand';
import { getEngine } from '@/sim/engine';

/** React bridge: the engine is a plain object; components subscribe to its version counter. */
interface EngineState { version: number; now: number; bump: () => void }

export const useEngineStore = create<EngineState>((set) => ({
  version: 0,
  now: Date.now(),
  bump: () => set((s) => ({ version: s.version + 1, now: getEngine().simTime })),
}));

let timer: number | null = null;
export function startEngineLoop() {
  if (timer !== null) return;
  const e = getEngine();
  useEngineStore.setState({ now: e.simTime });
  timer = window.setInterval(() => {
    if (e.tick(Date.now())) useEngineStore.getState().bump();
  }, 1000);
}

/** Re-render once per second (live tick) and return engine + sim time. */
export function useEngine() {
  useEngineStore((s) => s.version);
  const now = useEngineStore((s) => s.now);
  return { engine: getEngine(), now };
}

/** Same as useEngine but only re-renders every `minutes` minutes – for heavy historical views. */
export function useEngineSlow(seconds = 30) {
  useEngineStore((s) => Math.floor(s.now / (seconds * 1000)));
  const now = useEngineStore.getState().now;
  return { engine: getEngine(), now };
}
