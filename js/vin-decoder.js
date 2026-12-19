// Offline VIN decoding: make (from the World Manufacturer Identifier, the
// first 3 characters), country, and model year (10th character).
// Nothing here touches the network.

const WMI = {
  // Alfa Romeo / FCA Italy
  ZAR: 'Alfa Romeo', ZAS: 'Alfa Romeo', ZFA: 'Fiat', ZAM: 'Maserati', ZFF: 'Ferrari', ZHW: 'Lamborghini',
  // Volkswagen group
  WVW: 'Volkswagen', WVG: 'Volkswagen', '1VW': 'Volkswagen', '3VW': 'Volkswagen', '3VV': 'Volkswagen',
  WV1: 'Volkswagen Commercial', WV2: 'Volkswagen', WAU: 'Audi', WA1: 'Audi', WUA: 'Audi', TRU: 'Audi',
  WP0: 'Porsche', WP1: 'Porsche', TMB: 'Škoda', VSS: 'SEAT',
  // Kia / Hyundai / Genesis
  KNA: 'Kia', KND: 'Kia', KNM: 'Kia', '5XX': 'Kia', '5XY': 'Kia', '3KP': 'Kia',
  KMH: 'Hyundai', KM8: 'Hyundai', '5NP': 'Hyundai', '5NM': 'Hyundai', '3KM': 'Hyundai', KMT: 'Genesis',
  // Honda / Acura
  '1HG': 'Honda', JHM: 'Honda', '2HG': 'Honda', '5FN': 'Honda', '5J6': 'Honda', '2HK': 'Honda',
  JHL: 'Honda', '7FA': 'Honda', '3CZ': 'Honda', '19X': 'Honda', '19U': 'Acura', JH4: 'Acura', '5J8': 'Acura',
  // Toyota / Lexus
  JTD: 'Toyota', JTE: 'Toyota', JTN: 'Toyota', JTM: 'Toyota', JTK: 'Toyota', '4T1': 'Toyota', '4T3': 'Toyota',
  '4T4': 'Toyota', '5TD': 'Toyota', '5TF': 'Toyota', '5TE': 'Toyota', '2T1': 'Toyota', '2T3': 'Toyota',
  '5YF': 'Toyota', '7MU': 'Toyota', JTH: 'Lexus', JTJ: 'Lexus', '2T2': 'Lexus', '58A': 'Lexus',
  // Nissan / Infiniti
  JN1: 'Nissan', JN8: 'Nissan', '1N4': 'Nissan', '1N6': 'Nissan', '3N1': 'Nissan', '3N6': 'Nissan',
  '5N1': 'Nissan', JNK: 'Infiniti', '5N3': 'Infiniti',
  // Subaru / Mazda / Mitsubishi
  JF1: 'Subaru', JF2: 'Subaru', '4S3': 'Subaru', '4S4': 'Subaru', JM1: 'Mazda', JM3: 'Mazda', '3MZ': 'Mazda',
  '3MV': 'Mazda', JA3: 'Mitsubishi', JA4: 'Mitsubishi', ML3: 'Mitsubishi',
  // Ford / Lincoln
  '1FA': 'Ford', '1FM': 'Ford', '1FT': 'Ford', '1FD': 'Ford', '1FB': 'Ford', '1FC': 'Ford', '1FV': 'Ford',
  '2FA': 'Ford', '2FM': 'Ford', '3FA': 'Ford', '3FM': 'Ford', '3FT': 'Ford', WF0: 'Ford',
  '1LN': 'Lincoln', '2LM': 'Lincoln', '5LM': 'Lincoln',
  // GM
  '1G1': 'Chevrolet', '1GC': 'Chevrolet', '1GN': 'Chevrolet', '2G1': 'Chevrolet', '3G1': 'Chevrolet',
  '3GN': 'Chevrolet', '3GC': 'Chevrolet', KL7: 'Chevrolet', KL8: 'Chevrolet', '1GT': 'GMC', '3GT': 'GMC',
  '1GK': 'GMC', '2GK': 'GMC', '1G4': 'Buick', '2G4': 'Buick', KL4: 'Buick', LRB: 'Buick',
  '1G6': 'Cadillac', '1GY': 'Cadillac',
  // Stellantis US
  '1C4': 'Jeep / Chrysler', '1J4': 'Jeep', '1J8': 'Jeep', '1C3': 'Chrysler / Dodge',
  '2C3': 'Chrysler / Dodge', '2C4': 'Chrysler', '1B3': 'Dodge', '2B3': 'Dodge', '1C6': 'Ram', '3C6': 'Ram',
  '3C4': 'Chrysler / Dodge', '3C3': 'Fiat',
  // German premium
  WBA: 'BMW', WBS: 'BMW M', WBX: 'BMW', WBY: 'BMW', '5UX': 'BMW', '5YM': 'BMW M', WMW: 'MINI',
  WDD: 'Mercedes-Benz', WDB: 'Mercedes-Benz', WDC: 'Mercedes-Benz', WDF: 'Mercedes-Benz',
  W1K: 'Mercedes-Benz', W1N: 'Mercedes-Benz', W1V: 'Mercedes-Benz', '4JG': 'Mercedes-Benz', '55S': 'Mercedes-Benz',
  // Others
  '5YJ': 'Tesla', '7SA': 'Tesla', LRW: 'Tesla', YV1: 'Volvo', YV4: 'Volvo', '7JR': 'Volvo', LYV: 'Volvo',
  SAJ: 'Jaguar', SAL: 'Land Rover', SCC: 'Lotus', SCF: 'Aston Martin', SCB: 'Bentley', SCA: 'Rolls-Royce',
  VF1: 'Renault', VF3: 'Peugeot', VF7: 'Citroën', W0L: 'Opel', W0V: 'Opel', '7G2': 'Tesla',
};

const REGION = [
  [/^J/, 'Japan'],
  [/^K[L-R]/, 'South Korea'],
  [/^L/, 'China'],
  [/^M[A-E]/, 'India'],
  [/^S[A-M]/, 'United Kingdom'],
  [/^T[J-P]/, 'Czech Republic'],
  [/^T[R-V]/, 'Hungary'],
  [/^V[F-R]/, 'France'],
  [/^V[S-W]/, 'Spain'],
  [/^W/, 'Germany'],
  [/^X[S-W]/, 'Russia'],
  [/^Y[A-E]/, 'Belgium'],
  [/^Y[F-K]/, 'Finland'],
  [/^Y[S-W]/, 'Sweden'],
  [/^Z[A-R]/, 'Italy'],
  [/^9[A-E]/, 'Brazil'],
];

// Country where the car was built, from the first VIN characters.
function country(vin) {
  const c = vin[0];
  if (c === '1' || c === '4' || c === '5') return 'United States';
  if (c === '2') return 'Canada';
  if (c === '3') return 'Mexico';
  for (const [re, name] of REGION) if (re.test(vin)) return name;
  return null;
}

const YEAR_CODES = 'ABCDEFGHJKLMNPRSTVWXY123456789'; // 30-year cycle starting 1980 / 2010

// The 10th character repeats every 30 years. Pick the most recent year that
// isn't in the future (cars can be sold as next year's model).
function modelYear(vin, now = new Date()) {
  const idx = YEAR_CODES.indexOf(vin[9]);
  if (idx < 0) return null;
  const latest = now.getFullYear() + 1;
  let year = 1980 + idx;
  while (year + 30 <= latest) year += 30;
  return year;
}

export function decodeVin(vin) {
  if (!vin || vin.length !== 17) return null;
  const make = WMI[vin.slice(0, 3)] || null;
  return {
    vin,
    make,
    year: modelYear(vin),
    country: country(vin),
  };
}

// Optional online lookup (only when the user clicks the button). Sends the VIN
// to the US government's free NHTSA vPIC decoder and returns model details.
export async function lookupVinOnline(vin) {
  const url = `https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`;
  const res = await fetch(url, { referrerPolicy: 'no-referrer', credentials: 'omit' });
  if (!res.ok) throw new Error(`NHTSA lookup failed (HTTP ${res.status})`);
  const data = await res.json();
  const r = data?.Results?.[0];
  if (!r) throw new Error('NHTSA returned no result for this VIN.');
  const clean = (v) => (v && v !== 'Not Applicable' && v !== '0' ? String(v).trim() : '');
  const engine = [
    clean(r.DisplacementL) && `${Number(r.DisplacementL).toFixed(1)} L`,
    clean(r.EngineCylinders) && `${r.EngineCylinders}-cyl`,
    clean(r.FuelTypePrimary),
  ].filter(Boolean).join(' ');
  return {
    make: titleCase(clean(r.Make)),
    model: clean(r.Model),
    year: clean(r.ModelYear) ? Number(r.ModelYear) : null,
    trim: clean(r.Trim),
    body: clean(r.BodyClass),
    type: clean(r.VehicleType),
    engine,
    drive: clean(r.DriveType),
  };
}

function titleCase(s) {
  return s ? s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()) : s;
}
