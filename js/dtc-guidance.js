// Urgency and repair guidance for trouble codes.
//
// Urgency levels (same idea most scan tools use):
//   urgent  (red)   - stop driving soon / fix now; risk of engine or catalyst damage
//   soon    (amber) - drive gently and book a repair in the next days/weeks
//   monitor (green) - not urgent; keep an eye on it and fix when convenient
//
// Advice here is general for any car. Use "Search fixes for my car" to see what
// owners of your exact model found.

export const URGENCY = {
  urgent: { label: 'Fix immediately', icon: '▲', rank: 0 },
  soon: { label: 'Fix soon', icon: '●', rank: 1 },
  monitor: { label: 'Not urgent', icon: '✓', rank: 2 },
};

const G = {}; // code -> { urgency, causes: [], fixes: [] }
function add(codes, urgency, causes, fixes, why) {
  for (const c of codes) G[c] = { urgency, causes, fixes, why };
}
const range = (prefix, from, to) => {
  const out = [];
  for (let i = from; i <= to; i++) out.push(prefix + String(i).padStart(2, '0'));
  return out;
};

// ---- Misfires: can overheat and destroy the catalytic converter ----
add(['P0300'], 'urgent',
  ['Worn spark plugs', 'Failing ignition coil(s)', 'Vacuum leak', 'Low fuel pressure or clogged injectors', 'Low compression'],
  ['Check whether the check-engine light is flashing; if it is, avoid driving', 'Replace spark plugs if they are due', 'Test coils and swap a suspect coil to another cylinder', 'Check for vacuum leaks and fuel pressure'],
  'Misfires send unburnt fuel into the exhaust, which can overheat and ruin the catalytic converter.');
add(range('P03', 1, 12), 'urgent',
  ['Bad ignition coil on that cylinder', 'Worn or fouled spark plug', 'Leaking or clogged fuel injector', 'Low compression (valve or ring problem)'],
  ['Swap that cylinder\'s coil with a neighbouring one; if the misfire moves, replace the coil', 'Replace the spark plug (usually all of them if due)', 'If it stays, test the injector, then do a compression test'],
  'Misfires can overheat and ruin the catalytic converter. A flashing check-engine light means stop driving.');
add(['P0316'], 'soon', ['Damp or worn spark plugs/coils', 'Fuel delivery at cold start'], ['Check plugs and coils', 'Watch for other misfire codes'], '');

// ---- Engine protection ----
add(['P0217'], 'urgent', ['Low coolant', 'Stuck thermostat', 'Failed water pump or fan', 'Head gasket'], ['Stop and let the engine cool', 'Check coolant level (only when cold)', 'Check fans and thermostat'], 'Overheating can warp the cylinder head.');
add(['P0520', 'P0521', 'P0522', 'P0523', 'P0524'], 'urgent', ['Low oil level', 'Faulty oil pressure sensor or wiring', 'Worn oil pump or bearings'], ['Check the oil level now', 'If the oil warning light is on, stop the engine', 'Have the oil pressure tested with a mechanical gauge before replacing the sensor'], 'Low oil pressure destroys an engine within minutes.');
add(['P0219'], 'urgent', ['Engine was over-revved', 'Downshift into too low a gear'], ['Avoid high RPM', 'Clear the code; if it returns without over-revving, have it checked'], '');
add(['P0218'], 'urgent', ['Low transmission fluid', 'Towing or heavy use', 'Cooler blocked'], ['Pull over and let it cool', 'Check transmission fluid level and condition'], 'Overheated transmission fluid damages clutches and seals.');
add(['P0335', 'P0336', 'P0340', 'P0341', 'P0345', 'P0365', 'P0366'], 'urgent',
  ['Failing crankshaft/camshaft position sensor', 'Damaged wiring or connector', 'Stretched timing chain or slipped belt'],
  ['Check the sensor connector and wiring', 'Replace the sensor (common fix)', 'If timing codes (P0016/P0017) also appear, check the timing chain'],
  'The engine can stall while driving or fail to restart.');
add(['P0016', 'P0017'], 'urgent', ['Stretched timing chain or worn guides', 'Faulty cam/crank sensor', 'Wrong oil or low oil affecting cam phasers'], ['Check oil level and grade', 'Check cam and crank sensors', 'Have the timing chain inspected'], 'A worn timing chain can jump and cause major engine damage.');
add(['P0087', 'P0093', 'P0627'], 'urgent', ['Weak fuel pump', 'Clogged fuel filter', 'Fuel leak', 'Faulty fuel pressure sensor'], ['Check for fuel smell or leaks first', 'Test fuel pressure', 'Replace the fuel filter if serviceable, then the pump if pressure stays low'], 'The engine may lose power or stall.');
add(['P0234'], 'urgent', ['Wastegate stuck closed', 'Boost control solenoid fault', 'Boost sensor fault'], ['Avoid hard acceleration', 'Check wastegate and boost control solenoid and hoses'], 'Overboost can damage the engine.');
add(['P0601', 'P0602', 'P0603', 'P0604', 'P0605', 'P0606'], 'urgent', ['Engine computer fault', 'Low battery voltage or bad grounds'], ['Check battery and ground connections first', 'Have the engine computer tested or reprogrammed by a shop'], '');
add(['U0100', 'U0101', 'U0001', 'U0073'], 'urgent', ['Wiring or connector fault on the data network', 'Low battery voltage', 'Failing control module'], ['Check battery voltage and terminals', 'Inspect connectors at the module', 'A shop can test the network wiring'], 'Modules can\'t talk to each other; the car may go into limp mode.');

// ---- Fuel / air mixture ----
add(['P0171', 'P0174'], 'soon',
  ['Vacuum leak (cracked hose, intake gasket, PCV valve)', 'Dirty mass air flow (MAF) sensor', 'Weak fuel pump or clogged filter', 'Exhaust leak before the oxygen sensor'],
  ['Listen for hissing and inspect vacuum hoses and the PCV valve', 'Clean the MAF sensor with MAF cleaner spray', 'Check fuel pressure', 'Smoke-test the intake for leaks'],
  'Running lean can cause misfires and overheating of the valves if ignored.');
add(['P0172', 'P0175'], 'soon',
  ['Leaking fuel injector', 'Dirty or faulty MAF sensor', 'High fuel pressure', 'Faulty coolant temperature sensor', 'Clogged air filter'],
  ['Replace the air filter if dirty', 'Clean the MAF sensor', 'Check for leaking injectors and fuel pressure'],
  'Running rich wastes fuel and can damage the catalytic converter.');
add(['P0100', 'P0101', 'P0102', 'P0103'], 'soon', ['Dirty MAF sensor', 'Air leak after the MAF', 'Wiring fault', 'Failed MAF sensor'], ['Clean the MAF with MAF cleaner spray', 'Check the intake hose between MAF and throttle for cracks', 'Replace the MAF if cleaning doesn\'t help'], '');
add(['P0106', 'P0107', 'P0108'], 'soon', ['Faulty MAP sensor', 'Cracked vacuum line to the sensor', 'Wiring fault'], ['Check the sensor\'s vacuum line and connector', 'Replace the MAP sensor'], '');
add(['P0120', 'P0121', 'P0122', 'P0123', 'P0220', 'P0221', 'P0222', 'P0223', 'P0638', 'P0068'], 'soon',
  ['Dirty or failing electronic throttle body', 'Throttle/pedal position sensor fault', 'Wiring or connector fault'],
  ['Clean the throttle body', 'Check the connector', 'Replace the throttle body if the code returns'], 'The car may go into reduced-power (limp) mode.');
add(['P0299'], 'soon', ['Boost leak (split intercooler hose)', 'Stuck wastegate or diverter valve', 'Failing turbocharger'], ['Inspect intercooler hoses and clamps', 'Check the diverter/blow-off valve', 'Have the turbo checked for shaft play'], '');
add(['P0011', 'P0012', 'P0014', 'P0010', 'P0013'], 'soon', ['Low or dirty oil', 'Sticking camshaft timing (VVT) solenoid', 'Worn timing chain'], ['Check oil level; change oil with the correct grade', 'Test or replace the VVT solenoid', 'If it persists, inspect the timing chain'], '');
add(['P0201', 'P0202', 'P0203', 'P0204', 'P0205', 'P0206', 'P0261'], 'soon', ['Faulty fuel injector', 'Wiring or connector fault'], ['Check the injector connector', 'Test injector resistance', 'Replace the injector'], '');
add(['P0191', 'P0193', 'P0088', 'P0089', 'P0090'], 'soon', ['Fuel pressure sensor or regulator fault', 'High-pressure fuel pump wear (direct injection)'], ['Check wiring', 'Test fuel pressure', 'Replace the sensor or regulator'], '');

// ---- Sensors ----
add(['P0130', 'P0131', 'P0132', 'P0133', 'P0134', 'P0150', 'P0151', 'P0152', 'P0153'], 'soon',
  ['Aging upstream oxygen sensor', 'Exhaust leak near the sensor', 'Wiring damage', 'Vacuum leak skewing readings'],
  ['Check for exhaust leaks before the sensor', 'Inspect wiring', 'Replace the upstream oxygen sensor (sensor 1)'],
  'Fuel economy drops and the catalytic converter can be affected over time.');
add(['P0136', 'P0137', 'P0138', 'P0139', 'P0140', 'P0156'], 'monitor',
  ['Aging downstream oxygen sensor', 'Exhaust leak', 'Wiring damage'],
  ['Check for exhaust leaks', 'Replace the downstream oxygen sensor (sensor 2)'], '');
add(['P0030', 'P0036', 'P0135', 'P0141', 'P0155', 'P0161'], 'monitor',
  ['Oxygen sensor heater has failed (very common)', 'Blown fuse for the heater circuit', 'Wiring fault'],
  ['Check the O2 sensor heater fuse', 'Replace the oxygen sensor named in the code'], '');
add(['P0115', 'P0116', 'P0117', 'P0118'], 'soon', ['Faulty coolant temperature sensor', 'Wiring fault', 'Low coolant'], ['Check coolant level when cold', 'Check connector', 'Replace the coolant temperature sensor'], 'The cooling fans may not run correctly.');
add(['P0110', 'P0112', 'P0113'], 'monitor', ['Intake air temperature sensor fault (often part of the MAF)', 'Wiring'], ['Check connector', 'Replace the sensor'], '');
add(['P0325', 'P0326', 'P0327', 'P0328', 'P0330', 'P0332'], 'soon', ['Faulty knock sensor', 'Wiring under the intake', 'Low-octane fuel'], ['Use the recommended fuel octane', 'Check wiring', 'Replace the knock sensor'], 'The engine computer may cut power to protect the engine.');
add(['P0351', 'P0352', 'P0353', 'P0354', 'P0355', 'P0356'], 'urgent', ['Failed ignition coil', 'Coil wiring fault'], ['Replace the ignition coil for that cylinder', 'Check its connector'], 'A dead coil causes a misfire, which can damage the catalytic converter.');
add(['P0500', 'P0501'], 'soon', ['Wheel/vehicle speed sensor fault', 'Wiring'], ['Check ABS/speed sensors and wiring'], 'Speedometer, ABS and shifting can be affected.');

// ---- Emissions ----
add(['P0420', 'P0430', 'P0421'], 'soon',
  ['Worn catalytic converter', 'Faulty downstream oxygen sensor', 'Exhaust leak', 'Earlier misfires or oil burning damaged the converter'],
  ['Fix any misfire or fuel-mixture codes first', 'Check for exhaust leaks', 'Replace the downstream O2 sensor if it reads incorrectly', 'Replace the catalytic converter if the above are fine'],
  'Not dangerous to drive, but the car will fail emissions inspection.');
add(['P0440', 'P0441', 'P0442', 'P0446', 'P0449', 'P0451', 'P0452', 'P0453', 'P0455', 'P0456', 'P0457', 'P0496', 'P0497', 'P0443'], 'monitor',
  ['Loose, worn or wrong gas cap', 'Cracked EVAP hose', 'Faulty purge or vent valve', 'Leaking charcoal canister'],
  ['Tighten or replace the gas cap and clear the code', 'If it returns, have a smoke test done to find the leak', 'Replace the purge or vent valve if it tests bad'],
  'Fuel vapour leak. Safe to drive, but it will fail emissions inspection.');
add(['P0400', 'P0401', 'P0402', 'P0403', 'P0404'], 'soon', ['Clogged EGR valve or passages (carbon)', 'Faulty EGR valve or solenoid'], ['Clean the EGR valve and passages', 'Replace the EGR valve'], '');
add(['P0410', 'P0411'], 'monitor', ['Failed secondary air pump or check valve'], ['Check the air pump fuse and hoses', 'Replace the pump or valve'], '');

// ---- Cooling / charging / idle ----
add(['P0128', 'P0125'], 'monitor', ['Thermostat stuck open (very common)', 'Faulty coolant temperature sensor', 'Low coolant'], ['Check coolant level', 'Replace the thermostat'], 'Engine runs cool: poor heater and fuel economy, but not dangerous.');
add(['P0480', 'P0481'], 'soon', ['Cooling fan relay or motor fault', 'Blown fuse'], ['Check fan fuses and relay', 'Test the fan motor'], 'Can cause overheating in traffic.');
add(['P0505', 'P0506', 'P0507'], 'monitor', ['Dirty throttle body', 'Vacuum leak', 'Idle control valve fault'], ['Clean the throttle body', 'Check for vacuum leaks'], '');
add(['P0562'], 'soon', ['Weak battery', 'Failing alternator', 'Loose or corroded battery terminals'], ['Have the battery and alternator tested (free at most parts stores)', 'Clean and tighten terminals'], 'The car may not start.');
add(['P0563'], 'soon', ['Faulty alternator voltage regulator'], ['Have the charging system tested'], 'Overcharging can damage the battery and electronics.');
add(['P0620'], 'soon', ['Alternator control circuit fault'], ['Test the alternator and wiring'], '');
add(['P0460', 'P0461'], 'monitor', ['Fuel level sender fault'], ['Replace the fuel level sender (in the tank)'], 'Fuel gauge may be wrong; track mileage between fill-ups.');

// ---- Transmission ----
add(['P0700'], 'soon', ['Transmission computer has stored its own code'], ['Have the transmission module scanned for the specific code', 'Check transmission fluid level'], '');
add(['P0730', 'P0731', 'P0732', 'P0733', 'P0734', 'P0735', 'P0740', 'P0741', 'P0750', 'P0755', 'P0760', 'P0765', 'P0841', 'P0868'], 'soon',
  ['Low or old transmission fluid', 'Faulty shift solenoid', 'Internal transmission wear'],
  ['Check fluid level and condition', 'Have the fluid serviced', 'Have shift solenoids tested before considering a rebuild'],
  'The transmission may slip or go into limp mode; avoid heavy loads.');
add(['P0705', 'P0706', 'P0710', 'P0711', 'P0715', 'P0717', 'P0720', 'P0725', 'P0882'], 'soon', ['Sensor or wiring fault', 'Low fluid'], ['Check connectors and fluid level', 'Replace the sensor named in the code'], '');

// ---- Network ----
add(['U0121', 'U0140', 'U0155'], 'soon', ['Module wiring or power fault', 'Low battery voltage'], ['Check battery voltage', 'Check fuses for that module'], '');

// ---- Fallbacks by area ----
function fallback(code) {
  const letter = code[0];
  const mfr = code[1] === '1' || code[1] === '3';
  const sub = code[2];
  if (letter === 'P' && !mfr && sub === '3') {
    return { urgency: 'soon', causes: ['Ignition system: coils, plugs or sensors'], fixes: ['Check ignition components', 'Search fixes for your car below'], why: '' };
  }
  if (letter === 'P' && !mfr && sub === '4') {
    return { urgency: 'monitor', causes: ['Emissions control component'], fixes: ['Usually safe to drive; search fixes for your car below'], why: '' };
  }
  if (letter === 'U') {
    return { urgency: 'soon', causes: ['Communication problem between modules', 'Low battery voltage'], fixes: ['Check battery voltage and terminals', 'Search fixes for your car below'], why: '' };
  }
  return {
    urgency: 'soon',
    causes: [mfr ? 'Brand-specific code: the meaning depends on your car' : 'See the description above'],
    fixes: ['Search fixes for your car below', 'Have it checked if the car drives differently'],
    why: '',
  };
}

export function guidanceFor(code) {
  return G[code] || fallback(code);
}

// A web search for this code on this car. Opens in a new tab; nothing about the
// car except year/make/model and the code goes into the search.
export function fixSearchUrl(code, car) {
  const carText = [car?.year, car?.make, car?.model].filter(Boolean).join(' ');
  const q = `${code} ${carText} fix cause forum`.replace(/\s+/g, ' ').trim();
  return `https://duckduckgo.com/?q=${encodeURIComponent(q)}`;
}
