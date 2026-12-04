# EV Fleet Intelligence: CAN telematics demo prototype

A frontend-only demo. Every value comes from a deterministic, in-browser simulated J1939 CAN feed and is labelled **DEMO DATA**. Nothing in the demo connects to a vehicle, and nothing in it sends CAN commands.

## Run

```bash
npm install
npm run dev        # http://localhost:5180
npm run build      # production bundle in dist/
npm test           # vitest
```

### Configuration (`.env`)

```
VITE_GOOGLE_MAPS_API_KEY=   # optional; without it, maps fall back to schematic site plans
VITE_GOOGLE_MAPS_MAP_ID=    # optional
VITE_DATA_MODE=demo
```

The client logo is served from `public/clients/rljain.png`. If that file is missing, a text mark is shown instead.

### Demo logins

| User | Password | Role |
|---|---|---|
| admin | admin | Administrator: every screen |
| ops | ops | Operations: no Settings or Signal Register |
| maint | maint | Maintenance: no Settings, Reports or Fleet Analytics |

## Demo scenarios (12 vehicles, 2 sites, 14 days of history plus a live 1 Hz feed)

| Vehicle | What it shows |
|---|---|
| EV-02 | Higher energy use than same-model peers over the last 3 days (Fleet Analytics anomaly) |
| EV-03 | Pack temperature imbalance: BMS DTC with freeze-frame |
| EV-04 | Inverter over-temperature with power derate: MCU DTC and live alert |
| EV-05 | Delayed telemetry (data-freshness handling) |
| EV-07 | DTC that is not OEM-mapped, shown as "Pending OEM description / Unclassified" |
| EV-08 | In the workshop (maintenance) |
| EV-10 | Device offline / stale data alert |
| EV-09…12 (shuttles) | Reduced signal set: SOH, torque and energy counters show "Not available from vehicle"; range is N/A |

## Vehicle Mileage screen (Fleet → Vehicle Mileage)

Mileage per vehicle and per vehicle class, as Σ distance ÷ Σ battery energy (km/kWh or kWh/km), with an estimated ₹/km at an editable tariff. Loaders are compared on kWh per operating hour, because they work mostly in place. Each vehicle row shows its rank in class, the gap to the class median and a daily trend. Selecting a vehicle explains what drives its mileage (driving vs stationary energy, regen, speed) and gives a plain-language finding. Exports to CSV.

## Structure

- `src/sim/`: J1939 codec, the demo DBC (3 subnets: PT 500k, BODY 250k, CHG 250k), physics, fleet engine, frame generator
- `src/domain/`: calculations (energy, range, efficiency, freshness), planner, rule backtest
- `src/modules/`: one folder per screen
- `src/components/`: layout, common UI, maps
