// Standard SAE J1979 Mode 01 PIDs used by the dashboard.
// Values are decoded to metric; the UI converts to imperial when chosen.

export const PIDS = {
  '0C': { key: 'rpm', label: 'Engine RPM', kind: 'rpm', decode: (b) => (b[0] * 256 + b[1]) / 4 },
  '0D': { key: 'speed', label: 'Speed', kind: 'speed', decode: (b) => b[0] },
  '05': { key: 'coolant', label: 'Coolant temp', kind: 'temp', decode: (b) => b[0] - 40 },
  '11': { key: 'throttle', label: 'Throttle', kind: 'pct', decode: (b) => (b[0] * 100) / 255 },
  '04': { key: 'load', label: 'Engine load', kind: 'pct', decode: (b) => (b[0] * 100) / 255 },
  '0F': { key: 'intake', label: 'Intake air temp', kind: 'temp', decode: (b) => b[0] - 40 },
  '5C': { key: 'oil', label: 'Oil temp', kind: 'temp', decode: (b) => b[0] - 40 },
  '46': { key: 'ambient', label: 'Outside air temp', kind: 'temp', decode: (b) => b[0] - 40 },
  '2F': { key: 'fuel', label: 'Fuel level', kind: 'pct', decode: (b) => (b[0] * 100) / 255 },
  '10': { key: 'maf', label: 'Air flow (MAF)', kind: 'maf', decode: (b) => (b[0] * 256 + b[1]) / 100 },
  '0B': { key: 'map', label: 'Intake pressure', kind: 'kpa', decode: (b) => b[0] },
  '0E': { key: 'timing', label: 'Timing advance', kind: 'deg', decode: (b) => b[0] / 2 - 64 },
  '42': { key: 'ecuVolt', label: 'ECU voltage', kind: 'volt', decode: (b) => (b[0] * 256 + b[1]) / 1000 },
  '1F': { key: 'runtime', label: 'Run time since start', kind: 'sec', decode: (b) => b[0] * 256 + b[1] },
};

// Polled every cycle (fast-changing).
export const FAST_PIDS = ['0C', '0D', '11', '04'];
// Polled every few cycles.
export const SLOW_PIDS = ['05', '0F', '5C', '46', '2F', '10', '0B', '0E', '1F'];

export function formatValue(kind, metric, imperial) {
  if (metric == null || Number.isNaN(metric)) return { value: '–', unit: unitFor(kind, imperial) };
  switch (kind) {
    case 'rpm': return { value: Math.round(metric).toLocaleString(), unit: 'rpm' };
    case 'speed': return imperial
      ? { value: Math.round(metric * 0.621371), unit: 'mph' }
      : { value: Math.round(metric), unit: 'km/h' };
    case 'temp': return imperial
      ? { value: Math.round(metric * 9 / 5 + 32), unit: '°F' }
      : { value: Math.round(metric), unit: '°C' };
    case 'pct': return { value: Math.round(metric), unit: '%' };
    case 'maf': return { value: metric.toFixed(1), unit: 'g/s' };
    case 'kpa': return imperial
      ? { value: (metric * 0.145038).toFixed(1), unit: 'psi' }
      : { value: Math.round(metric), unit: 'kPa' };
    case 'deg': return { value: metric.toFixed(1), unit: '°' };
    case 'volt': return { value: metric.toFixed(1), unit: 'V' };
    case 'sec': {
      const m = Math.floor(metric / 60), s = Math.round(metric % 60);
      return { value: `${m}:${String(s).padStart(2, '0')}`, unit: 'min' };
    }
    default: return { value: String(metric), unit: '' };
  }
}

function unitFor(kind, imperial) {
  return {
    rpm: 'rpm', speed: imperial ? 'mph' : 'km/h', temp: imperial ? '°F' : '°C', pct: '%',
    maf: 'g/s', kpa: imperial ? 'psi' : 'kPa', deg: '°', volt: 'V', sec: 'min',
  }[kind] || '';
}

// Convert a metric value to the display number used by gauges and charts.
export function toDisplay(kind, metric, imperial) {
  if (metric == null) return null;
  if (!imperial) return metric;
  if (kind === 'speed') return metric * 0.621371;
  if (kind === 'temp') return metric * 9 / 5 + 32;
  if (kind === 'kpa') return metric * 0.145038;
  return metric;
}
