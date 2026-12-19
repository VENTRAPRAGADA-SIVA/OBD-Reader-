// ELM327 command layer: sends AT/OBD commands one at a time, waits for the
// ">" prompt, and parses standard OBD-II (SAE J1979) responses.

const ERROR_PATTERNS = [
  'NO DATA', 'UNABLE TO CONNECT', 'CAN ERROR', 'BUS BUSY', 'BUS ERROR',
  'DATA ERROR', 'FB ERROR', 'LV RESET', 'STOPPED', 'BUFFER FULL', 'ERR', '?',
];

export class ObdError extends Error {}

export class ELM327 {
  constructor(transport, { onLog = () => {} } = {}) {
    this.transport = transport;
    this.onLog = onLog;
    this._buf = '';
    this._pending = null;
    this._queue = Promise.resolve();
    this.transport.onData = (t) => this._onData(t);
    this.info = { version: '', protocol: '', protocolNum: '', isCan: true };
    this.supported = new Set();
  }

  // Queue a command and resolve with the raw text before the ">" prompt.
  send(cmd, timeoutMs = 4000) {
    const run = () => new Promise((resolve, reject) => {
      this._buf = '';
      const timer = setTimeout(() => {
        this._pending = null;
        this.onLog('!', `${cmd}: no reply after ${timeoutMs} ms`);
        reject(new ObdError(`Adapter did not answer "${cmd}"`));
      }, timeoutMs);
      this._pending = { cmd, resolve, reject, timer };
      this.onLog('>', cmd);
      this.transport.write(cmd + '\r').catch((e) => {
        clearTimeout(timer);
        this._pending = null;
        reject(e);
      });
    });
    const p = this._queue.then(run, run);
    this._queue = p.catch(() => {});
    return p;
  }

  _onData(text) {
    this._buf += text;
    const i = this._buf.indexOf('>');
    if (i < 0 || !this._pending) return;
    const raw = this._buf.slice(0, i);
    this._buf = this._buf.slice(i + 1);
    const { resolve, timer } = this._pending;
    clearTimeout(timer);
    this._pending = null;
    this.onLog('<', raw.replace(/\r/g, '\\r').trim());
    resolve(raw);
  }

  // Send and return cleaned response lines (no echo, no "SEARCHING...").
  async lines(cmd, timeoutMs) {
    const raw = await this.send(cmd, timeoutMs);
    return cleanLines(raw, cmd);
  }

  async init(onStep = () => {}) {
    onStep('Resetting adapter');
    await this.send('ATZ', 5000).catch(() => this.send('ATZ', 5000));
    for (const c of ['ATE0', 'ATL0', 'ATS0', 'ATH0', 'ATAT1', 'ATST64']) {
      await this.send(c);
    }
    this.info.version = (await this.lines('ATI')).join(' ') || 'ELM327';

    onStep('Finding the car\'s protocol (this can take ~10 s)');
    await this.send('ATSP0');
    const first = await this.lines('0100', 15000);
    if (!first.some((l) => l.startsWith('4100'))) {
      throw new ObdError(
        `The car did not answer (${first.join(' ') || 'no reply'}). ` +
        'Turn the ignition ON (or start the engine) and try again.'
      );
    }
    const dpn = (await this.lines('ATDPN')).join('').replace(/^A/, '');
    this.info.protocolNum = dpn;
    this.info.isCan = /^[6-9ABC]$/i.test(dpn);
    this.info.protocol = (await this.lines('ATDP')).join(' ').replace(/^AUTO,\s*/i, '');

    onStep('Checking which readings the car supports');
    await this._loadSupported(first);
    return this.info;
  }

  async _loadSupported(firstLines) {
    this.supported = new Set();
    let base = 0x00;
    let lines = firstLines;
    while (true) {
      const tag = '41' + hex2(base);
      let more = false;
      for (const l of lines) {
        if (!l.startsWith(tag) || l.length < 12) continue;
        const bits = parseInt(l.slice(4, 12), 16);
        for (let i = 0; i < 32; i++) {
          if ((bits & (1 << (31 - i))) && (base + i + 1) % 0x20 !== 0) this.supported.add(hex2(base + i + 1));
        }
        if (bits & 1) more = true;
      }
      if (!more || base >= 0xa0) break;
      base += 0x20;
      lines = await this.lines('01' + hex2(base)).catch(() => []);
    }
  }

  // Mode 01 request. Returns the data bytes (after "41 PID") from the first ECU
  // that answers, or null if unsupported / no data.
  async readPid(pid) {
    const lines = await this.lines('01' + pid);
    const tag = '41' + pid.toUpperCase();
    for (const l of lines) {
      if (l.startsWith(tag)) return hexBytes(l.slice(tag.length));
    }
    return null;
  }

  // Adapter-measured voltage at the OBD port (works without the ECU).
  async readVoltage() {
    const lines = await this.lines('ATRV');
    const m = /([\d.]+)\s*V?/i.exec(lines.join(' '));
    return m ? parseFloat(m[1]) : null;
  }

  // Mode 03 (stored), 07 (pending), 0A (permanent).
  async readDtcs(mode) {
    const lines = await this.lines(mode, 8000);
    if (lines.some((l) => l.startsWith('NO DATA'))) return [];
    if (lines.some(isError)) throw new ObdError(lines.join(' '));
    const respTag = (parseInt(mode, 16) + 0x40).toString(16).toUpperCase();
    return parseDtcResponse(lines, respTag, this.info.isCan);
  }

  // Mode 09 PID 02: Vehicle Identification Number. Returns null if the car
  // doesn't report it (common on cars built before about 2005).
  async readVin() {
    const lines = await this.lines('0902', 8000);
    if (lines.some((l) => l.startsWith('NO DATA')) || lines.some(isError)) return null;
    return parseVinResponse(lines);
  }

  async clearDtcs() {
    const lines = await this.lines('04', 8000);
    if (!lines.some((l) => l.startsWith('44'))) {
      throw new ObdError(`Car refused to clear codes (${lines.join(' ') || 'no reply'}). ` +
        'Most cars only allow this with the ignition ON and the engine OFF.');
    }
  }
}

export function cleanLines(raw, cmd = '') {
  return raw
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter((l) => l && l !== cmd && !/^SEARCHING/i.test(l))
    .map((l) => (/^[0-9A-F\s:]+$/i.test(l) ? l.replace(/\s+/g, '').toUpperCase() : l));
}

function isError(line) {
  return ERROR_PATTERNS.some((p) => line.toUpperCase().includes(p));
}

// Groups ELM327 output lines into messages, handling CAN multi-frame output
// (a byte-count line like "00A" followed by "0:..." "1:..." lines).
export function groupMessages(lines) {
  const msgs = [];
  let multi = null;
  for (const l of lines) {
    if (/^[0-9A-F]{3}$/.test(l)) {
      multi = { len: parseInt(l, 16), hex: '' };
      msgs.push(multi);
    } else if (/^[0-9A-F]:[0-9A-F]*$/.test(l)) {
      if (!multi) { multi = { len: Infinity, hex: '' }; msgs.push(multi); }
      multi.hex += l.slice(2);
    } else if (/^[0-9A-F]+$/.test(l)) {
      multi = null;
      msgs.push({ len: Infinity, hex: l });
    }
  }
  return msgs.map((m) => hexBytes(m.hex).slice(0, m.len));
}

export function parseDtcResponse(lines, respTag, isCan) {
  const respByte = parseInt(respTag, 16);
  const codes = new Set();
  for (const bytes of groupMessages(lines)) {
    if (bytes[0] !== respByte) continue;
    let data = bytes.slice(1);
    if (isCan) {
      const count = data[0];
      data = data.slice(1, 1 + count * 2);
    }
    for (let i = 0; i + 1 < data.length; i += 2) {
      if (data[i] === 0 && data[i + 1] === 0) continue;
      codes.add(decodeDtc(data[i], data[i + 1]));
    }
  }
  return [...codes];
}

// Works for CAN (one multi-frame message: 49 02 01 + 17 chars) and older
// protocols (five lines: 49 02 <seq> + 4 bytes each).
export function parseVinResponse(lines) {
  const chunks = [];
  for (const bytes of groupMessages(lines)) {
    if (bytes[0] !== 0x49 || bytes[1] !== 0x02) continue;
    chunks.push({ seq: bytes[2], data: bytes.slice(3) });
  }
  if (!chunks.length) return null;
  // CAN gives a single message; older protocols give numbered pieces.
  const ordered = chunks.length > 1 ? chunks.sort((a, b) => a.seq - b.seq) : chunks;
  const text = ordered.flatMap((c) => c.data)
    .map((b) => String.fromCharCode(b))
    .join('')
    .toUpperCase()
    .replace(/[^A-HJ-NPR-Z0-9]/g, '');
  return text.length >= 17 ? text.slice(-17) : null;
}

export function decodeDtc(a, b) {
  const letter = 'PCBU'[a >> 6];
  const d1 = (a >> 4) & 0x3;
  const rest = ((a & 0x0f) << 8 | b).toString(16).toUpperCase().padStart(3, '0');
  return `${letter}${d1}${rest}`;
}

export function hexBytes(hex) {
  const out = [];
  for (let i = 0; i + 1 < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  return out;
}

export function hex2(n) {
  return n.toString(16).toUpperCase().padStart(2, '0');
}
