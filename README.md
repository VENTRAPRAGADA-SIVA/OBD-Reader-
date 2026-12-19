# OBD Reader

A private, browser-only OBD-II dashboard for Bluetooth LE adapters such as the
**Veepeak OBDCheck BLE**. It connects straight from the web page to the adapter
with Web Bluetooth, so there is no app to install, no account, and no server.

## What it does

- **Vehicle panel** at the top: VIN, make, model, year, type, mileage, colour and
  country of manufacture. Use **Edit** to type in the year, make and model if the
  car doesn't report them.
- **Connect** to an ELM327-compatible Bluetooth LE adapter from Chrome or Edge.
- **Live gauges** for engine RPM, speed, coolant temperature, throttle, engine load
  and battery voltage, plus intake air temp, oil temp, outside temp, fuel level,
  air flow (MAF), intake pressure, timing advance and engine run time when the car
  supports them.
- **60-second chart** of any reading (RPM by default) with hover values.
- **Trouble codes**: check-engine light status, stored, pending and permanent codes
  with plain-English descriptions, sorted by urgency:
  - 🔴 **Fix immediately**: misfires, oil pressure, overheating, crank/cam sensors and
    other faults that can damage the engine or leave you stranded.
  - 🟠 **Fix soon**: fuel mixture, O2 sensors, catalytic converter, throttle,
    transmission and similar faults.
  - 🟢 **Not urgent**: gas-cap/EVAP leaks, O2 sensor heaters, thermostat and similar.
  A banner at the top of the page summarises what was found.
- **Likely causes and what to do** for each code, plus a **Search fixes for my car**
  button that opens a web search for the code with your car's year, make and model
  (never the VIN), so you can see what other owners did.
- **Beep** when the car connects, one beep if codes are found, and three low beeps if
  any code is urgent. Turn it off with the **Sound** checkbox.
- **Clear codes**, behind a confirmation step that explains what clearing does.
- **CSV download** of the session, saved to your computer only.
- **Demo mode** with a simulated car, so you can try the page without the adapter.
- **Units**: mph/°F or km/h/°C.

It uses standard OBD-II (SAE J1979) only, which every petrol car sold in the US
since 1996 and in the EU since 2001 supports, including the Alfa Romeo Giulia,
VW Passat, Kia Optima and Honda Accord. Brand-specific modules (ABS, airbags,
transmission details) are not read yet.

## Privacy

- Everything runs in your browser. There is no backend, analytics, or tracking.
- The VIN is read from the car (Mode 09) and decoded **on your device** for make,
  year and country.
- The exact model, trim, body type and engine need an online lookup. That only
  happens when you click **Look up model** and confirm. It sends **only the VIN**
  to NHTSA's free vPIC decoder (`vpic.nhtsa.dot.gov`), and the result is saved in
  your browser so it happens once per car.
- The page's Content Security Policy only allows network requests to
  `vpic.nhtsa.dot.gov`, so the browser itself blocks sending data anywhere else.
- Colour and lookup results are kept in your browser's local storage.
- The **Look up** link next to a trouble code opens a web search for just that
  code (for example "P0301 OBD code").

## Vehicle panel: what each car reports

| Field | Where it comes from | Support |
| --- | --- | --- |
| VIN | OBD Mode 09 PID 02 | Most cars from about 2005; required on US cars from 2008 |
| Make, year, country | Decoded from the VIN on your device | Any car that reports a VIN |
| Model, trim, type, engine | NHTSA lookup (optional) | Best for cars sold in the US |
| Mileage | OBD PID A6 (odometer) | Only some newer cars, mostly 2019 and later |
| Colour | Typed in by you | Cars don't report colour over OBD-II |

## Requirements

| Device | Browser |
| --- | --- |
| Mac, Windows, Linux, ChromeOS | Chrome or Edge (desktop) |
| Android | Chrome |
| iPhone / iPad | Safari and Chrome do **not** support Web Bluetooth. Use the free **Bluefy** browser. |

Web Bluetooth only works on `https://` pages or on `http://localhost`.

## Using it in the car

1. Plug the adapter into the OBD-II port (usually under the dashboard, left of the
   steering column).
2. Turn the ignition **ON** or start the engine.
3. Make sure no other app (such as Car Scanner) is connected to the adapter. Don't
   pair it in your computer's Bluetooth settings; the browser pairs it itself.
4. Open the page, click **Connect adapter**, pick the adapter (Veepeak's shows up as
   something like `VEEPEAK` or `OBDII`) and click **Pair**.
5. The first connection takes about 10 seconds while the adapter finds the car's
   protocol.

If the adapter doesn't appear in the list, tick **Show all devices** and try again.
If something goes wrong, open **Adapter log** at the bottom of the page and copy it.

To clear codes, have the ignition ON and the engine OFF.

## Run it locally

No build step and no dependencies. Any static file server works:

```sh
python3 -m http.server 8000
# then open http://localhost:8000 in Chrome
```

## Host it on GitHub Pages (free, HTTPS)

1. Merge this code into the `main` branch.
2. In the repository on GitHub, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main`
   and `/ (root)`, and click **Save**.
4. After a minute the site is live at
   `https://<your-github-username>.github.io/<repo-name>/`.

Note that if the repository is public, the code is public (your car data is not;
it never leaves your browser). A private repository needs a paid GitHub plan for
Pages, or you can host the same files on Netlify or Cloudflare Pages.

## How it works

```
index.html          page layout
css/style.css       styling
js/app.js           UI: gauges, chart, trouble codes, polling loop
js/ble-transport.js Web Bluetooth connection to the adapter
js/elm327.js        ELM327 commands and OBD-II response parsing
js/pids.js          the live readings (Mode 01 PIDs) and unit conversion
js/dtc-codes.js     plain-English trouble-code descriptions
js/vin-decoder.js   offline VIN decoding and the optional NHTSA lookup
js/dtc-guidance.js  urgency, likely causes and fixes for each code
js/sound.js         connection and alert beeps
js/demo-transport.js simulated adapter for demo mode
```

### Bluetooth layouts supported

ELM327 BLE adapters don't all use the same Bluetooth service. The page asks for
all the common ones and picks the right read/write channels automatically:

| Service | Notify | Write | Used by |
| --- | --- | --- | --- |
| `FFF0` | `FFF1` | `FFF2` | Veepeak OBDCheck BLE and most clones |
| `FFE0` | `FFE1` | `FFE1` | HM-10 based adapters |
| `18F0` | `2AF0` | `2AF1` | vLinker / Vgate |
| `E7810A71-…` | auto | auto | "IOS-Vlink" adapters |

### OBD commands used

| Command | Purpose |
| --- | --- |
| `ATZ`, `ATE0`, `ATL0`, `ATS0`, `ATH0`, `ATAT1`, `ATSP0` | reset and set up the adapter, auto-detect protocol |
| `ATRV` | battery voltage measured by the adapter |
| `01xx` | live readings (`01A6` = odometer) |
| `0902` | VIN |
| `03`, `07`, `0A` | stored, pending and permanent trouble codes |
| `04` | clear trouble codes (only after you confirm) |

## Ideas for later

- Automatic web/forum research for each code. A static page can't search forums by
  itself (browsers block it, and it would need a search API key), so this would need
  a small server or serverless function.
- Trip logging and fuel economy
- Freeze-frame data for each code
- Brand-specific modules (Alfa Romeo / VW / Kia / Honda)
- Saving sessions in the browser to compare drives
