import { BleTransport } from './ble-transport.js';
import { DemoTransport } from './demo-transport.js';
import { ELM327 } from './elm327.js';
import { PIDS, FAST_PIDS, SLOW_PIDS, formatValue, toDisplay } from './pids.js';
import { describeDtc } from './dtc-codes.js';
import { decodeVin, lookupVinOnline } from './vin-decoder.js';
import { guidanceFor, fixSearchUrl, URGENCY } from './dtc-guidance.js';
import { sound } from './sound.js';

const $ = (id) => document.getElementById(id);

// ---------- State ----------
const state = {
  transport: null,
  elm: null,
  polling: false,
  values: {},            // latest metric values by key
  history: [],           // [{t, rpm, speed, ...}] for this session
  imperial: localStorage.getItem('obd.imperial') !== '0',
  wakeLock: null,
};

const HISTORY_MAX = 36000; // ~1 hour at 10 samples/s
const CHART_WINDOW_MS = 60_000;

// Main gauges: key, label, kind, display ranges (metric / imperial).
const GAUGES = [
  { key: 'rpm', pid: '0C', label: 'Engine RPM', kind: 'rpm', range: [0, 8000], rangeImp: [0, 8000] },
  { key: 'speed', pid: '0D', label: 'Speed', kind: 'speed', range: [0, 260], rangeImp: [0, 160] },
  { key: 'coolant', pid: '05', label: 'Coolant temp', kind: 'temp', range: [40, 130], rangeImp: [100, 270] },
  { key: 'throttle', pid: '11', label: 'Throttle', kind: 'pct', range: [0, 100], rangeImp: [0, 100] },
  { key: 'load', pid: '04', label: 'Engine load', kind: 'pct', range: [0, 100], rangeImp: [0, 100] },
  { key: 'battery', pid: null, label: 'Battery', kind: 'volt', range: [8, 16], rangeImp: [8, 16] },
];

const TILES = ['0F', '5C', '46', '2F', '10', '0B', '0E', '1F'];

const CHART_METRICS = [
  ...GAUGES.map((g) => ({ key: g.key, label: g.label, kind: g.kind })),
  ...TILES.filter((p) => PIDS[p].kind !== 'sec').map((p) => ({ key: PIDS[p].key, label: PIDS[p].label, kind: PIDS[p].kind })),
];

// ---------- Logging ----------
const logLines = [];
function log(dir, text) {
  const ts = new Date().toLocaleTimeString([], { hour12: false });
  logLines.push(`${ts} ${dir} ${text}`);
  if (logLines.length > 600) logLines.splice(0, logLines.length - 600);
  scheduleLogRender();
}
let logPending = false;
function scheduleLogRender() {
  if (logPending) return;
  logPending = true;
  requestAnimationFrame(() => {
    logPending = false;
    const el = $('log');
    el.textContent = logLines.join('\n');
    el.scrollTop = el.scrollHeight;
  });
}

// ---------- Status / errors ----------
function setStatus(text, s) {
  $('status').textContent = text;
  $('status').dataset.state = s;
}
function showError(msg) {
  const el = $('error');
  if (!msg) { el.hidden = true; return; }
  el.textContent = msg;
  el.hidden = false;
}

// ---------- Vehicle info ----------
const vehicle = { vin: null, decoded: null, odometerKm: null, odometerSupported: false, showVin: true };

function savedVehicles() {
  try { return JSON.parse(localStorage.getItem('obd.vehicles') || '{}'); } catch (_) { return {}; }
}
function saveVehicle(patch) {
  const key = vehicle.vin || 'unknown';
  const all = savedVehicles();
  all[key] = { ...(all[key] || {}), ...patch };
  localStorage.setItem('obd.vehicles', JSON.stringify(all));
}
function savedFor() { return savedVehicles()[vehicle.vin || 'unknown'] || {}; }

async function readVehicle(elm) {
  $('vehicle').hidden = false;
  $('veh-title').textContent = 'Reading vehicle info…';
  vehicle.vin = null;
  vehicle.decoded = null;
  vehicle.odometerKm = null;
  try {
    vehicle.vin = await elm.readVin();
  } catch (e) {
    log('!', `VIN read failed: ${e.message}`);
  }
  vehicle.decoded = decodeVin(vehicle.vin);
  await readOdometer(elm);
  $('veh-color').value = savedFor().color || '';
  renderVehicle();
}

async function readOdometer(elm) {
  vehicle.odometerSupported = elm.supported.has('A6');
  if (!vehicle.odometerSupported) return;
  try {
    const b = await elm.readPid('A6');
    if (b && b.length >= 4) vehicle.odometerKm = ((b[0] * 2 ** 24) + (b[1] << 16) + (b[2] << 8) + b[3]) / 10;
  } catch (_) { /* keep last value */ }
}

function currentCar() {
  const saved = savedFor();
  const manual = saved.manual || {};
  const online = saved.online || {};
  const d = vehicle.decoded || {};
  return {
    year: manual.year || online.year || d.year || '',
    make: manual.make || online.make || d.make || '',
    model: manual.model || online.model || '',
  };
}

function toggleVehicleEdit(open) {
  const form = $('veh-edit');
  form.hidden = !open;
  $('veh-edit-btn').hidden = open;
  if (open) {
    const car = currentCar();
    $('veh-in-year').value = car.year || '';
    $('veh-in-make').value = car.make || '';
    $('veh-in-model').value = car.model || '';
    $('veh-in-year').focus();
  }
}

function saveVehicleEdit(e) {
  e.preventDefault();
  const year = parseInt($('veh-in-year').value, 10);
  saveVehicle({
    manual: {
      year: year >= 1980 && year <= 2100 ? year : '',
      make: $('veh-in-make').value.trim(),
      model: $('veh-in-model').value.trim(),
    },
  });
  toggleVehicleEdit(false);
  renderVehicle();
  renderCodes();
}

function renderVehicle() {
  if ($('vehicle').hidden) return;
  const d = vehicle.decoded;
  const online = savedFor().online;
  const { make, model, year } = currentCar();

  $('veh-title').textContent = [year, make, model].filter(Boolean).join(' ') || 'Vehicle';
  $('veh-sub').textContent = online
    ? [online.trim, online.engine, online.drive].filter(Boolean).join(' · ')
    : '';

  const vinEl = $('veh-vin');
  if (vehicle.vin) {
    vinEl.textContent = vehicle.showVin ? vehicle.vin : `${vehicle.vin.slice(0, 3)}••••••••••${vehicle.vin.slice(-4)}`;
  } else {
    vinEl.textContent = 'Not reported by this car';
  }
  $('veh-vin-toggle').hidden = !vehicle.vin;
  $('veh-vin-copy').hidden = !vehicle.vin;
  $('veh-vin-toggle').textContent = vehicle.showVin ? 'Hide' : 'Show';
  $('veh-vin-toggle').setAttribute('aria-pressed', String(!vehicle.showVin));

  $('veh-make').textContent = make || 'Use “Edit” to add it';
  $('veh-model').textContent = model || (vehicle.vin ? 'Use “Look up model” or “Edit”' : 'Use “Edit” to add it');
  $('veh-year').textContent = year || 'Use “Edit” to add it';
  $('veh-type').textContent = online?.body || online?.type || (vehicle.vin ? 'Use “Look up model”' : '–');
  $('veh-country').textContent = d?.country || '–';

  if (vehicle.odometerKm != null) {
    const v = state.imperial ? vehicle.odometerKm * 0.621371 : vehicle.odometerKm;
    $('veh-miles').textContent = `${Math.round(v).toLocaleString()} ${state.imperial ? 'mi' : 'km'}`;
  } else {
    $('veh-miles').textContent = 'Not reported by this car';
  }

  $('veh-lookup').hidden = !vehicle.vin;
  $('veh-lookup').textContent = online ? 'Look up again…' : 'Look up model…';

  const notes = [];
  if (!vehicle.vin) notes.push('This car didn’t send its VIN over standard OBD-II (common before about 2005). Use “Edit” to enter the year, make and model.');
  if (!vehicle.odometerSupported) notes.push('Mileage is only shared over standard OBD-II by some newer cars (mostly 2019 and later); older cars keep it in the instrument cluster.');
  if (vehicle.vin && !online) notes.push('Make and year are worked out on this device from the VIN.');
  $('veh-note').textContent = notes.join(' ');
}

async function lookupModel() {
  if (!vehicle.vin) return;
  const dlg = $('confirm-lookup');
  dlg.returnValue = '';
  dlg.showModal();
  const choice = await new Promise((r) => dlg.addEventListener('close', () => r(dlg.returnValue), { once: true }));
  if (choice !== 'ok') return;
  const btn = $('veh-lookup');
  btn.disabled = true;
  btn.textContent = 'Looking up…';
  try {
    const online = await lookupVinOnline(vehicle.vin);
    saveVehicle({ online });
    log('i', `Looked up model with NHTSA: ${[online.year, online.make, online.model].filter(Boolean).join(' ')}`);
  } catch (e) {
    showError(`Model lookup didn't work: ${e.message}. Make and year from the VIN are still shown.`);
  } finally {
    btn.disabled = false;
    renderVehicle();
  }
}

// ---------- Gauges ----------
const SWEEP = 240;
const R = 70, CX = 90, CY = 88;
function polar(deg) {
  const rad = (deg * Math.PI) / 180;
  return [CX + R * Math.sin(rad), CY - R * Math.cos(rad)];
}
function arcPath(fromDeg, toDeg) {
  const [x1, y1] = polar(fromDeg);
  const [x2, y2] = polar(toDeg);
  const large = toDeg - fromDeg > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}
const ARC_LEN = (2 * Math.PI * R * SWEEP) / 360;

function buildGauges() {
  const wrap = $('gauges');
  wrap.innerHTML = '';
  for (const g of GAUGES) {
    const div = document.createElement('div');
    div.className = 'gauge';
    div.id = `g-${g.key}`;
    const path = arcPath(-SWEEP / 2, SWEEP / 2);
    div.innerHTML = `
      <svg viewBox="0 0 180 146" role="img" aria-label="${g.label}">
        <path class="track" d="${path}" fill="none" stroke-width="12" stroke-linecap="round"/>
        <path class="fill" d="${path}" fill="none" stroke-width="12" stroke-linecap="round"
              stroke-dasharray="0 ${ARC_LEN}"/>
        <text class="value" x="${CX}" y="${CY + 6}" text-anchor="middle">–</text>
        <text class="unit" x="${CX}" y="${CY + 26}" text-anchor="middle"></text>
        <text class="minmax min" x="${polar(-SWEEP / 2)[0]}" y="${CY + 54}" text-anchor="middle"></text>
        <text class="minmax max" x="${polar(SWEEP / 2)[0]}" y="${CY + 54}" text-anchor="middle"></text>
      </svg>
      <div class="label">${g.label}</div>
      <div class="flag" aria-live="polite"></div>`;
    wrap.appendChild(div);
  }
  renderGauges();
}

function gaugeFlag(g, metric) {
  if (metric == null) return null;
  if (g.key === 'rpm' && metric > 6000) return ['serious', 'High RPM'];
  if (g.key === 'coolant') {
    if (metric >= 110) return ['critical', 'Overheating'];
    if (metric >= 104) return ['warning', 'Running hot'];
    if (metric < 60) return ['', 'Warming up'];
    return ['good', 'Normal'];
  }
  if (g.key === 'battery') {
    if (metric > 15.2) return ['serious', 'Overcharging'];
    if (metric >= 13.2) return ['good', 'Charging'];
    if (metric < 11.8) return ['warning', 'Low'];
    return ['', 'Engine off / not charging'];
  }
  return null;
}

function renderGauges() {
  for (const g of GAUGES) {
    const el = $(`g-${g.key}`);
    const metric = state.values[g.key];
    const [lo, hi] = state.imperial ? g.rangeImp : g.range;
    const disp = toDisplay(g.kind, metric, state.imperial);
    const { value, unit } = formatValue(g.kind, metric, state.imperial);
    const frac = disp == null ? 0 : Math.max(0, Math.min(1, (disp - lo) / (hi - lo)));
    el.querySelector('.fill').setAttribute('stroke-dasharray', `${(frac * ARC_LEN).toFixed(1)} ${ARC_LEN}`);
    el.querySelector('.value').textContent = value;
    el.querySelector('.unit').textContent = unit;
    el.querySelector('.min').textContent = lo.toLocaleString();
    el.querySelector('.max').textContent = hi.toLocaleString();
    const unsupported = state.elm && g.pid && state.elm.supported.size && !state.elm.supported.has(g.pid);
    el.classList.toggle('unsupported', !!unsupported);
    const flagEl = el.querySelector('.flag');
    const flag = unsupported ? ['', 'Not available on this car'] : gaugeFlag(g, metric);
    if (flag) {
      flagEl.dataset.level = flag[0];
      flagEl.innerHTML = `${flag[0] ? '<span class="dot" aria-hidden="true">●</span>' : ''}<span>${flag[1]}</span>`;
    } else {
      flagEl.innerHTML = '';
    }
  }
}

// ---------- Tiles ----------
function buildTiles() {
  const wrap = $('tiles');
  wrap.innerHTML = '';
  for (const pid of TILES) {
    const p = PIDS[pid];
    const div = document.createElement('div');
    div.className = 'tile';
    div.id = `t-${p.key}`;
    div.innerHTML = `<div class="t-label">${p.label}</div><div><span class="t-value">–</span><span class="t-unit"></span></div>`;
    wrap.appendChild(div);
  }
  renderTiles();
}
function renderTiles() {
  for (const pid of TILES) {
    const p = PIDS[pid];
    const el = $(`t-${p.key}`);
    const supported = !state.elm || !state.elm.supported.size || state.elm.supported.has(pid);
    el.hidden = !supported;
    const { value, unit } = formatValue(p.kind, state.values[p.key], state.imperial);
    el.querySelector('.t-value').textContent = value;
    el.querySelector('.t-unit').textContent = unit;
  }
}

// ---------- Chart ----------
const canvas = $('chart');
const ctx = canvas.getContext('2d');
let hoverX = null;

function chartMetric() {
  return CHART_METRICS.find((m) => m.key === $('chart-metric').value) || CHART_METRICS[0];
}

function drawChart() {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, h = 220;
  if (canvas.width !== Math.round(w * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const m = chartMetric();
  const now = Date.now();
  const pts = state.history
    .filter((s) => s.t >= now - CHART_WINDOW_MS && s[m.key] != null)
    .map((s) => ({ t: s.t, v: toDisplay(m.kind, s[m.key], state.imperial) }));

  const padL = 48, padR = 12, padT = 10, padB = 24;
  const pw = w - padL - padR, ph = h - padT - padB;

  let lo = 0, hi = 1;
  if (pts.length) {
    lo = Math.min(...pts.map((p) => p.v));
    hi = Math.max(...pts.map((p) => p.v));
  }
  if (m.kind === 'pct') { lo = 0; hi = 100; }
  if (m.key === 'rpm') { lo = 0; hi = Math.max(1000, Math.ceil(hi / 1000) * 1000); }
  if (m.key === 'speed') { lo = 0; hi = Math.max(20, Math.ceil(hi / 20) * 20); }
  if (hi - lo < 1) { hi = lo + 1; }
  const span = hi - lo;
  if (m.kind !== 'pct' && m.key !== 'rpm' && m.key !== 'speed') { lo -= span * 0.1; hi += span * 0.1; }

  const x = (t) => padL + ((t - (now - CHART_WINDOW_MS)) / CHART_WINDOW_MS) * pw;
  const y = (v) => padT + ph - ((v - lo) / (hi - lo)) * ph;

  const styles = getComputedStyle(document.documentElement);
  const grid = '#2a2a2a';
  const textSecondary = styles.getPropertyValue('--text-secondary').trim();
  const series = styles.getPropertyValue('--series-1').trim();

  // Grid + y labels
  ctx.font = '11px system-ui, sans-serif';
  ctx.fillStyle = textSecondary;
  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((hi - lo) * i) / 4;
    const yy = Math.round(y(v)) + 0.5;
    ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(w - padR, yy); ctx.stroke();
    ctx.fillText(formatAxis(v), padL - 8, yy);
  }
  // x labels
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const s of [60, 45, 30, 15, 0]) {
    ctx.fillText(s === 0 ? 'now' : `-${s}s`, x(now - s * 1000), h - padB + 6);
  }

  if (!pts.length) {
    ctx.fillText(state.polling ? 'Waiting for data…' : 'Connect to see live data', padL + pw / 2, padT + ph / 2 - 6);
    $('chart-tip').hidden = true;
    return;
  }

  ctx.strokeStyle = series;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(x(p.t), y(p.v)) : ctx.moveTo(x(p.t), y(p.v))));
  ctx.stroke();

  // Hover crosshair + tooltip
  const tip = $('chart-tip');
  if (hoverX != null && hoverX >= padL && hoverX <= w - padR) {
    let best = pts[0];
    for (const p of pts) if (Math.abs(x(p.t) - hoverX) < Math.abs(x(best.t) - hoverX)) best = p;
    const bx = x(best.t), by = y(best.v);
    ctx.strokeStyle = '#555';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(bx + 0.5, padT); ctx.lineTo(bx + 0.5, padT + ph); ctx.stroke();
    ctx.fillStyle = series;
    ctx.strokeStyle = styles.getPropertyValue('--surface-1').trim();
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(bx, by, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const metricVal = state.history.find((s) => s.t === best.t)?.[m.key];
    const { value, unit } = formatValue(m.kind, metricVal, state.imperial);
    tip.textContent = `${value} ${unit} · ${((now - best.t) / 1000).toFixed(0)}s ago`;
    tip.style.left = `${bx}px`;
    tip.style.top = `${by}px`;
    tip.hidden = false;
  } else {
    tip.hidden = true;
  }
}

function formatAxis(v) {
  if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k`;
  if (Math.abs(v) >= 10) return Math.round(v).toString();
  return v.toFixed(1);
}

canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  hoverX = e.clientX - r.left;
  drawChart();
});
canvas.addEventListener('pointerleave', () => { hoverX = null; drawChart(); });
window.addEventListener('resize', drawChart);

// ---------- Rendering loop ----------
let renderQueued = false;
function render() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    renderGauges();
    renderTiles();
    drawChart();
  });
}

// ---------- Connection ----------
async function connect(useDemo) {
  showError(null);
  if (state.elm) await disconnect();
  const transport = useDemo ? new DemoTransport() : new BleTransport();
  state.transport = transport;
  transport.onDisconnect = () => {
    if (state.transport !== transport) return;
    stopPolling();
    setConnectedUi(false);
    setStatus('Disconnected', 'idle');
    log('!', 'Adapter disconnected');
  };

  sound.unlock(); // must happen during the click, before any await
  setStatus('Connecting…', 'connecting');
  $('connect').disabled = true;
  $('demo').disabled = true;
  try {
    const desc = await transport.connect({ showAllDevices: $('showall').checked });
    log('i', `Connected to ${desc}`);
    const elm = new ELM327(transport, { onLog: log });
    state.elm = elm;
    const info = await elm.init((step) => setStatus(step + '…', 'connecting'));
    $('info').hidden = false;
    $('info-adapter').textContent = desc;
    $('info-version').textContent = info.version;
    $('info-protocol').textContent = info.protocol || `Protocol ${info.protocolNum}`;
    $('info-supported').textContent = `${elm.supported.size} standard readings`;
    setStatus(useDemo ? 'Demo running' : 'Connected', 'connected');
    sound.connected();
    setConnectedUi(true);
    state.history = [];
    state.values = {};
    state.codes = [];
    renderCodeAlert([]);
    buildTiles();
    render();
    requestWakeLock();
    setStatus('Reading vehicle info…', 'connecting');
    await readVehicle(elm);
    setStatus(useDemo ? 'Demo running' : 'Connected', 'connected');
    startPolling();
    readCodes();
  } catch (e) {
    console.error(e);
    const cancelled = e && (e.name === 'NotFoundError' || /cancel/i.test(e.message));
    if (!cancelled) {
      showError(friendlyError(e));
      setStatus('Connection failed', 'error');
    } else {
      setStatus('Not connected', 'idle');
    }
    try { await transport.disconnect(); } catch (_) { /* ignore */ }
    state.elm = null;
    state.transport = null;
    setConnectedUi(false);
  } finally {
    $('demo').disabled = false;
    $('connect').disabled = false;
  }
}

function friendlyError(e) {
  const msg = e?.message || String(e);
  if (e?.name === 'SecurityError') return 'Bluetooth is blocked. Open the page over https:// (or localhost) and allow Bluetooth for this site.';
  if (e?.name === 'NetworkError') return `Couldn't connect to the adapter (${msg}). Unplug and replug it, make sure no other app (like Car Scanner) is connected to it, then try again.`;
  return msg;
}

async function disconnect() {
  stopPolling();
  const t = state.transport;
  state.transport = null;
  state.elm = null;
  releaseWakeLock();
  if (t) await t.disconnect().catch(() => {});
  setConnectedUi(false);
  setStatus('Not connected', 'idle');
}

function setConnectedUi(connected) {
  $('connect').textContent = connected ? 'Disconnect' : 'Connect adapter';
  $('connect').classList.toggle('primary', !connected);
  $('read-codes').disabled = !connected;
  $('clear-codes').disabled = !connected;
}

// ---------- Polling ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startPolling() {
  state.polling = true;
  pollLoop();
}
function stopPolling() { state.polling = false; }

async function pollLoop() {
  const elm = state.elm;
  let cycle = 0;
  let failures = 0;
  while (state.polling && state.elm === elm) {
    const has = (p) => !elm.supported.size || elm.supported.has(p);
    const pids = FAST_PIDS.filter(has);
    const slow = cycle % 5 === 0;
    if (slow) pids.push(...SLOW_PIDS.filter(has));

    for (const pid of pids) {
      if (!state.polling || state.elm !== elm) return;
      try {
        const bytes = await elm.readPid(pid);
        if (bytes && bytes.length) state.values[PIDS[pid].key] = PIDS[pid].decode(bytes);
        failures = 0;
      } catch (e) {
        failures++;
      }
    }
    if (cycle % 300 === 299 && vehicle.odometerSupported) {
      await readOdometer(elm);
      renderVehicle();
    }
    if (slow) {
      try {
        const v = await elm.readVoltage();
        if (v != null) state.values.battery = v;
      } catch (_) { failures++; }
    }

    if (failures >= 6) {
      showError('Lost contact with the adapter. Check that it is still plugged in and the ignition is on, then reconnect.');
      await disconnect();
      return;
    }

    const sample = { t: Date.now(), ...state.values };
    state.history.push(sample);
    if (state.history.length > HISTORY_MAX) state.history.splice(0, state.history.length - HISTORY_MAX);
    render();
    cycle++;
    await sleep(30);
  }
}

// ---------- Trouble codes ----------
async function readCodes() {
  const elm = state.elm;
  if (!elm) return;
  $('read-codes').disabled = true;
  $('dtc-lists').innerHTML = '<p class="hint">Reading codes…</p>';
  try {
    // MIL status: PID 01 01, byte A bit 7 = check-engine light, bits 0-6 = stored count.
    let milOn = null, count = null;
    try {
      const b = await elm.readPid('01');
      if (b && b.length) { milOn = !!(b[0] & 0x80); count = b[0] & 0x7f; }
    } catch (_) { /* optional */ }

    const stored = await elm.readDtcs('03');
    const pending = await elm.readDtcs('07').catch(() => []);
    const permanent = await elm.readDtcs('0A').catch(() => []);

    const mil = $('mil');
    if (milOn == null) {
      mil.removeAttribute('data-on');
      mil.innerHTML = '<span>Check-engine light status not reported by this car.</span>';
    } else {
      mil.dataset.on = String(milOn);
      mil.innerHTML = `<span class="dot" aria-hidden="true">●</span><span>Check-engine light is <strong>${milOn ? 'ON' : 'OFF'}</strong>` +
        `${count != null ? ` · the engine computer reports ${count} stored code${count === 1 ? '' : 's'}` : ''}.</span>`;
    }

    state.codes = mergeCodes({ stored, pending, permanent });
    renderCodes();
    if (state.codes.some((c) => c.urgency === 'urgent')) sound.alert();
    else if (state.codes.length) sound.notice();
  } catch (e) {
    $('dtc-lists').innerHTML = '';
    showError(`Couldn't read codes: ${e.message}`);
  } finally {
    $('read-codes').disabled = !state.elm;
  }
}

const KIND_LABEL = {
  stored: 'Stored: turns on the check-engine light',
  pending: 'Pending: seen once, not confirmed yet',
  permanent: 'Permanent: clears itself after the fix is confirmed by driving',
};

function mergeCodes(groups) {
  const byCode = new Map();
  for (const [kind, codes] of Object.entries(groups)) {
    for (const code of codes) {
      if (!byCode.has(code)) byCode.set(code, { code, kinds: [], ...guidanceFor(code) });
      byCode.get(code).kinds.push(kind);
    }
  }
  // Most urgent first; stored before pending within the same urgency.
  return [...byCode.values()].sort((x, y) =>
    URGENCY[x.urgency].rank - URGENCY[y.urgency].rank ||
    (x.kinds.includes('stored') ? 0 : 1) - (y.kinds.includes('stored') ? 0 : 1) ||
    x.code.localeCompare(y.code));
}

function renderCodes() {
  const wrap = $('dtc-lists');
  wrap.innerHTML = '';
  const codes = state.codes || [];
  renderCodeAlert(codes);
  if (!codes.length) {
    const p = document.createElement('p');
    p.className = 'all-clear';
    p.innerHTML = '<span class="dot" aria-hidden="true">✓</span> No trouble codes found.';
    wrap.appendChild(p);
    return;
  }
  const car = currentCar();
  const carText = [car.year, car.make, car.model].filter(Boolean).join(' ');
  for (const c of codes) {
    const u = URGENCY[c.urgency];
    const card = document.createElement('article');
    card.className = 'code-card';
    card.dataset.urgency = c.urgency;
    const { text, generic } = describeDtc(c.code);
    card.innerHTML = `
      <div class="code-top">
        <span class="sev" data-urgency="${c.urgency}"><span aria-hidden="true">${u.icon}</span> ${u.label}</span>
        <code class="code"></code>
        <span class="kinds"></span>
      </div>
      <p class="code-desc"></p>
      <p class="code-why"></p>
      <div class="code-cols">
        <div><h4>Likely causes</h4><ul class="causes"></ul></div>
        <div><h4>What to do</h4><ol class="fixes"></ol></div>
      </div>
      <div class="code-actions">
        <a class="btn-link search" target="_blank" rel="noopener noreferrer"></a>
        <span class="hint">Opens a web search with the code and your car's year, make and model. Your VIN is not included.</span>
      </div>`;
    card.querySelector('.code').textContent = c.code;
    card.querySelector('.kinds').textContent = c.kinds.map((k) => k[0].toUpperCase() + k.slice(1)).join(' · ');
    card.querySelector('.kinds').title = c.kinds.map((k) => KIND_LABEL[k]).join('\n');
    card.querySelector('.code-desc').textContent = text;
    if (!generic) card.querySelector('.code-desc').classList.add('mfr');
    const why = card.querySelector('.code-why');
    if (c.why) why.textContent = c.why; else why.remove();
    for (const x of c.causes) card.querySelector('.causes').appendChild(Object.assign(document.createElement('li'), { textContent: x }));
    for (const x of c.fixes) card.querySelector('.fixes').appendChild(Object.assign(document.createElement('li'), { textContent: x }));
    const a = card.querySelector('.search');
    a.href = fixSearchUrl(c.code, car);
    a.textContent = carText ? `Search fixes for ${carText}` : 'Search fixes for this code';
    wrap.appendChild(card);
  }
}

function renderCodeAlert(codes) {
  const el = $('code-alert');
  if (!codes.length) { el.hidden = true; return; }
  const n = (u) => codes.filter((c) => c.urgency === u).length;
  const top = codes[0].urgency;
  const parts = [];
  if (n('urgent')) parts.push(`${n('urgent')} need${n('urgent') === 1 ? 's' : ''} fixing immediately`);
  if (n('soon')) parts.push(`${n('soon')} to fix soon`);
  if (n('monitor')) parts.push(`${n('monitor')} not urgent`);
  el.dataset.urgency = top;
  el.innerHTML = `<span class="sev-icon" aria-hidden="true">${URGENCY[top].icon}</span>
    <span><strong>${codes.length} trouble code${codes.length === 1 ? '' : 's'}:</strong> ${parts.join(', ')}.</span>
    <a href="#dtc-h">See details</a>`;
  el.hidden = false;
}

async function clearCodes() {
  const dlg = $('confirm-clear');
  dlg.returnValue = '';
  dlg.showModal();
  const choice = await new Promise((r) => dlg.addEventListener('close', () => r(dlg.returnValue), { once: true }));
  if (choice !== 'clear' || !state.elm) return;
  $('clear-codes').disabled = true;
  try {
    await state.elm.clearDtcs();
    log('i', 'Trouble codes cleared');
    await readCodes();
  } catch (e) {
    showError(e.message);
  } finally {
    $('clear-codes').disabled = !state.elm;
  }
}

// ---------- CSV export ----------
function exportCsv() {
  if (!state.history.length) { showError('No data recorded yet. Connect first.'); return; }
  const keys = ['rpm', 'speed', 'coolant', 'throttle', 'load', 'battery', ...TILES.map((p) => PIDS[p].key)];
  const header = ['time', ...keys.map((k) => {
    const g = GAUGES.find((x) => x.key === k);
    const kind = g ? g.kind : Object.values(PIDS).find((p) => p.key === k)?.kind;
    const unit = formatValue(kind, 0, state.imperial).unit;
    return unit ? `${k} (${unit})` : k;
  })];
  const rows = state.history.map((s) => [
    new Date(s.t).toISOString(),
    ...keys.map((k) => {
      const kind = GAUGES.find((x) => x.key === k)?.kind || Object.values(PIDS).find((p) => p.key === k)?.kind;
      const v = toDisplay(kind, s[k], state.imperial);
      return v == null ? '' : Math.round(v * 100) / 100;
    }),
  ]);
  const csv = [header, ...rows].map((r) => r.join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `obd-session-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- Screen wake lock ----------
async function requestWakeLock() {
  try { state.wakeLock = await navigator.wakeLock?.request('screen'); } catch (_) { /* optional */ }
}
function releaseWakeLock() {
  state.wakeLock?.release().catch(() => {});
  state.wakeLock = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.elm) requestWakeLock();
});

// ---------- Wire up ----------
function init() {
  $('imperial').checked = state.imperial;
  $('imperial').addEventListener('change', (e) => {
    state.imperial = e.target.checked;
    localStorage.setItem('obd.imperial', state.imperial ? '1' : '0');
    render();
    renderVehicle();
  });

  const sel = $('chart-metric');
  for (const m of CHART_METRICS) {
    const o = document.createElement('option');
    o.value = m.key;
    o.textContent = m.label;
    sel.appendChild(o);
  }
  sel.addEventListener('change', drawChart);

  if (!BleTransport.isSupported()) {
    $('unsupported').hidden = false;
    $('connect').disabled = true;
  }

  $('connect').addEventListener('click', () => (state.elm ? disconnect() : connect(false)));
  $('demo').addEventListener('click', () => connect(true));
  $('read-codes').addEventListener('click', readCodes);
  $('veh-lookup').addEventListener('click', lookupModel);
  $('veh-edit-btn').addEventListener('click', () => toggleVehicleEdit(true));
  $('veh-edit-cancel').addEventListener('click', () => toggleVehicleEdit(false));
  $('veh-edit').addEventListener('submit', saveVehicleEdit);
  $('sound').checked = sound.enabled;
  $('sound').addEventListener('change', (e) => {
    sound.setEnabled(e.target.checked);
    if (e.target.checked) { sound.unlock(); sound.connected(); }
  });
  $('veh-vin-toggle').addEventListener('click', () => { vehicle.showVin = !vehicle.showVin; renderVehicle(); });
  $('veh-vin-copy').addEventListener('click', () => vehicle.vin && navigator.clipboard?.writeText(vehicle.vin));
  $('veh-color').addEventListener('input', (e) => saveVehicle({ color: e.target.value.trim() }));
  $('clear-codes').addEventListener('click', clearCodes);
  $('export').addEventListener('click', exportCsv);
  $('copy-log').addEventListener('click', () => navigator.clipboard?.writeText(logLines.join('\n')));

  buildGauges();
  buildTiles();
  drawChart();
  setInterval(() => { if (state.polling) drawChart(); }, 1000);
}

init();
