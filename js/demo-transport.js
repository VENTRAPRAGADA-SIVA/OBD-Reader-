// A fake ELM327 adapter so the dashboard can be tried without a car.
// It answers the same commands a real adapter does, with simulated values.

import { hex2 } from './elm327.js';

const SUPPORTED = ['04', '05', '0B', '0C', '0D', '0E', '0F', '10', '11', '1F', '2F', '42', '46', '5C', 'A6'];
const DEMO_VIN = 'ZARFAEBN5H7512345'; // made-up VIN for a 2017 Alfa Romeo

function bitmap(base) {
  let bits = 0;
  for (let i = 1; i <= 32; i++) {
    const pid = base + i;
    const has = SUPPORTED.includes(hex2(pid)) || (i === 32 && SUPPORTED.some((p) => parseInt(p, 16) > pid));
    if (has) bits |= 1 << (32 - i);
  }
  return (bits >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export class DemoTransport {
  constructor() {
    this.onData = () => {};
    this.onDisconnect = () => {};
    this.description = 'Demo adapter (simulated car)';
    this.start = Date.now();
    this.stored = ['P0301', 'P0420'];
    this.pending = ['P0171', 'P0456'];
  }

  async connect() { return this.description; }
  async disconnect() { this.onDisconnect(); }

  async write(text) {
    const cmd = text.replace(/\r/g, '').trim().toUpperCase();
    const reply = this._answer(cmd);
    const delay = cmd === 'ATZ' ? 400 : cmd === '0100' ? 600 : 25 + Math.random() * 30;
    setTimeout(() => {
      const out = reply + '\r\r>';
      // Deliver in small chunks, like BLE notifications.
      for (let i = 0; i < out.length; i += 20) this.onData(out.slice(i, i + 20));
    }, delay);
  }

  _t() { return (Date.now() - this.start) / 1000; }

  _rpm() {
    const t = this._t();
    const cycle = t % 20; // idle -> rev up -> cruise -> back down
    if (cycle < 4) return 780 + Math.sin(t * 3) * 15;
    if (cycle < 8) return 780 + (cycle - 4) * 1200;
    if (cycle < 14) return 2400 + Math.sin(t) * 300;
    return Math.max(780, 2400 - (cycle - 14) * 400);
  }

  _answer(cmd) {
    if (cmd === 'ATZ') return '\r\rELM327 v1.5';
    if (cmd === 'ATI') return 'ELM327 v1.5';
    if (cmd === 'ATDPN') return 'A6';
    if (cmd === 'ATDP') return 'AUTO, ISO 15765-4 (CAN 11/500)';
    if (cmd === 'ATRV') return (this._rpm() > 900 ? 14.1 : 13.8).toFixed(1) + 'V';
    if (cmd.startsWith('AT')) return 'OK';

    const enc = (v) => hex2(Math.max(0, Math.min(255, Math.round(v))));
    const enc2 = (v) => { const n = Math.max(0, Math.min(65535, Math.round(v))); return hex2(n >> 8) + hex2(n & 255); };
    const t = this._t();
    const rpm = this._rpm();
    const speed = Math.max(0, (rpm - 800) / 25);

    if (cmd === '03') return this._dtcReply('43', this.stored);
    if (cmd === '07') return this._dtcReply('47', this.pending);
    if (cmd === '0A') return '4A00';
    if (cmd === '0902') {
      // CAN multi-frame reply, the way a real car sends it.
      const hex = '490201' + [...DEMO_VIN].map((c) => hex2(c.charCodeAt(0))).join('');
      return '014\r0:' + hex.slice(0, 12) + '\r1:' + hex.slice(12, 26) + '\r2:' + hex.slice(26);
    }
    if (cmd === '04') { this.stored = []; this.pending = []; return '44'; }

    if (!cmd.startsWith('01')) return 'NO DATA';
    const pid = cmd.slice(2, 4);
    const map = {
      '00': () => bitmap(0x00), '20': () => bitmap(0x20), '40': () => bitmap(0x40),
      '60': () => bitmap(0x60), '80': () => bitmap(0x80), 'A0': () => bitmap(0xa0),
      '01': () => (this.stored.length ? hex2(0x80 | this.stored.length) : '00') + '07E500',
      '04': () => enc(20 + (rpm - 780) / 60),
      '05': () => enc(Math.min(90, 40 + t * 2) + 40),
      '0B': () => enc(30 + (rpm - 780) / 30),
      '0C': () => enc2(rpm * 4),
      '0D': () => enc(speed),
      '0E': () => enc((10 + (rpm - 780) / 200 + 64) * 2),
      '0F': () => enc(28 + 40),
      '10': () => enc2((3 + (rpm - 780) / 100) * 100),
      '11': () => enc(((15 + (rpm - 780) / 40) * 255) / 100),
      '1F': () => enc2(t),
      '2F': () => enc(0.62 * 255),
      '42': () => enc2(14000),
      '46': () => enc(18 + 40),
      'A6': () => { const n = 482500 + Math.round(speed * t / 360); return enc2(n >>> 16) + enc2(n & 0xffff); },
      '5C': () => enc(Math.min(95, 35 + t * 1.5) + 40),
    };
    if (!map[pid]) return 'NO DATA';
    return '41' + pid + map[pid]();
  }

  _dtcReply(tag, codes) {
    const bytes = codes.map((c) => {
      const letter = 'PCBU'.indexOf(c[0]);
      const n = parseInt(c.slice(1), 16);
      return hex2((letter << 6) | (n >> 8)) + hex2(n & 255);
    }).join('');
    return tag + hex2(codes.length) + bytes;
  }
}
