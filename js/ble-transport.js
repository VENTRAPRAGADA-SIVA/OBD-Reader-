// Web Bluetooth transport for ELM327-compatible BLE OBD-II adapters
// (Veepeak OBDCheck BLE, vLinker, generic "OBDII" clones, etc.).
//
// BLE adapters don't share one standard GATT layout, so we ask the browser for
// access to every service layout these adapters are known to use, then pick the
// characteristics by their properties (one that notifies, one that accepts writes).

// Known service UUIDs used by ELM327 BLE adapters.
export const KNOWN_SERVICES = [
  0xfff0, // Veepeak OBDCheck BLE and most clones: FFF1 notify, FFF2 write
  0xffe0, // HM-10 style modules: FFE1 notify + write
  0x18f0, // vLinker / some Vgate: 2AF0 notify, 2AF1 write
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // "IOS-Vlink" style adapters
  0xffb0, // less common clones
  0xbeef, // less common clones
];

// Preferred characteristic pairs per service (used before falling back to
// detecting by properties).
const PREFERRED = {
  '0000fff0-0000-1000-8000-00805f9b34fb': { notify: 0xfff1, write: 0xfff2 },
  '0000ffe0-0000-1000-8000-00805f9b34fb': { notify: 0xffe1, write: 0xffe1 },
  '000018f0-0000-1000-8000-00805f9b34fb': { notify: 0x2af0, write: 0x2af1 },
};

// Names these adapters commonly advertise. Used for the device chooser filter.
const NAME_PREFIXES = [
  'VEEPEAK', 'Veepeak', 'OBDCheck', 'OBD', 'Obd', 'obd', 'ELM', 'IOS-Vlink',
  'Android-Vlink', 'vLink', 'V-LINK', 'VLINK', 'Vgate', 'KONNWEI', 'Carista',
];

const CHUNK = 20; // safe BLE write size before MTU negotiation

export class BleTransport {
  constructor() {
    this.device = null;
    this.server = null;
    this.rx = null;
    this.tx = null;
    this.onData = () => {};
    this.onDisconnect = () => {};
    this._decoder = new TextDecoder();
    this._handleNotify = this._handleNotify.bind(this);
    this._handleGattDisconnect = this._handleGattDisconnect.bind(this);
    this.description = '';
  }

  static isSupported() {
    return typeof navigator !== 'undefined' && !!navigator.bluetooth;
  }

  async connect({ showAllDevices = false } = {}) {
    const options = showAllDevices
      ? { acceptAllDevices: true, optionalServices: KNOWN_SERVICES }
      : {
          filters: [
            ...KNOWN_SERVICES.map((s) => ({ services: [s] })),
            ...NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
          ],
          optionalServices: KNOWN_SERVICES,
        };

    this.device = await navigator.bluetooth.requestDevice(options);
    this.device.addEventListener('gattserverdisconnected', this._handleGattDisconnect);
    this.server = await this.device.gatt.connect();

    const { rx, tx, serviceUuid } = await this._findCharacteristics();
    this.rx = rx;
    this.tx = tx;
    await this.rx.startNotifications();
    this.rx.addEventListener('characteristicvaluechanged', this._handleNotify);
    this.description = `${this.device.name || 'Unnamed adapter'} (service ${shortUuid(serviceUuid)})`;
    return this.description;
  }

  async _findCharacteristics() {
    let services = [];
    try {
      services = await this.server.getPrimaryServices();
    } catch (e) {
      // Some platforms only allow lookups by UUID.
      for (const uuid of KNOWN_SERVICES) {
        try { services.push(await this.server.getPrimaryService(uuid)); } catch (_) { /* not present */ }
      }
    }
    if (!services.length) {
      throw new Error('No OBD service found on this device. Is it the OBD adapter?');
    }

    // Try known layouts first.
    for (const svc of services) {
      const pref = PREFERRED[svc.uuid];
      if (!pref) continue;
      try {
        const rx = await svc.getCharacteristic(pref.notify);
        const tx = await svc.getCharacteristic(pref.write);
        return { rx, tx, serviceUuid: svc.uuid };
      } catch (_) { /* fall through to property detection */ }
    }

    // Fallback: any service exposing a notify + a write characteristic.
    for (const svc of services) {
      let chars = [];
      try { chars = await svc.getCharacteristics(); } catch (_) { continue; }
      const rx = chars.find((c) => c.properties.notify || c.properties.indicate);
      const tx = chars.find((c) => c.properties.writeWithoutResponse || c.properties.write);
      if (rx && tx) return { rx, tx, serviceUuid: svc.uuid };
    }
    throw new Error('Could not find the adapter\'s read/write channels.');
  }

  async write(text) {
    if (!this.tx) throw new Error('Not connected');
    const bytes = new TextEncoder().encode(text);
    const noResponse = this.tx.properties.writeWithoutResponse;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const chunk = bytes.slice(i, i + CHUNK);
      if (noResponse && this.tx.writeValueWithoutResponse) {
        await this.tx.writeValueWithoutResponse(chunk);
      } else if (this.tx.writeValueWithResponse) {
        await this.tx.writeValueWithResponse(chunk);
      } else {
        await this.tx.writeValue(chunk);
      }
    }
  }

  _handleNotify(event) {
    const text = this._decoder.decode(event.target.value, { stream: true });
    this.onData(text);
  }

  _handleGattDisconnect() {
    this.rx = null;
    this.tx = null;
    this.onDisconnect();
  }

  async disconnect() {
    try {
      if (this.rx) {
        this.rx.removeEventListener('characteristicvaluechanged', this._handleNotify);
        await this.rx.stopNotifications().catch(() => {});
      }
    } finally {
      if (this.device?.gatt?.connected) this.device.gatt.disconnect();
    }
  }
}

function shortUuid(uuid) {
  const m = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/i.exec(uuid);
  return m ? m[1].toUpperCase() : uuid;
}
