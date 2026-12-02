# Fifi – Home Assistant control panel for a camper van

Fifi is a self-built camper van on a Fiat Ducato base. This repository holds the
ESPHome and Home Assistant files behind its control panel: a 7" touchscreen
that runs the lights, water, heater, fridge, power monitoring and levelling,
and works fully offline, with remote access when the van has internet.

Shared in the hope that some of it is useful for your own van build.

## Hardware

| Part | Used for |
|---|---|
| Raspberry Pi 4 + SSD | Home Assistant and ESPHome in Docker (docker compose) |
| 7" HDMI/USB touchscreen | Kiosk dashboard (screen blanks after 10 min idle, wakes on touch) |
| 2 × ESP32 8-relay boards (LC-Relay-ESP-8R-D5) | "Board A" (living area) and "Board B" (electrical cabinet), both ESPHome |
| Automotive relays (30/87) | Lights and water pump, switched by the board relays |
| BME280 + MPU6050 | Cabinet climate and van levelling (Board B) |
| Votronic FL tank sensor | Fresh water level, read by an ESP32 ADC |
| Noctua NF-A12x25 PWM fan | Electrical cabinet cooling with a temperature curve |
| Chinese diesel heater | Switched on/off by relays across a spare remote's buttons |
| Bluetooth BMS + Renogy charger | Battery, solar and alternator data |
| Belluna dual-zone 12 V fridge | Controlled locally via Tuya Local |
| Travel router + CPE + 5G router | Home Wi-Fi link when parked at home, 5G failover on the road |

## Files

| File | What it is |
|---|---|
| `fifi-board-a.yaml` | ESPHome config for Board A: lights (external, spots, strips, garage), TV and Echo power, grey tank sender |
| `fifi-board-b.yaml` | ESPHome config for Board B: water pump, cabinet fan, heater on/off, levelling, fresh tank, Bluetooth proxy |
| `fifi-panel-dashboard.yaml` | The touchscreen dashboard (Home, Status, Power, Level pages) |
| `fifi-level-card.js` | Two custom Lovelace cards: the big-tile panel card and the pitch/roll levelling card |

## Features worth borrowing

- **Diesel heater control without touching the heater wiring.** Two relays
  act as dry contacts across the On and Off buttons of a spare, paired remote.
  A script "presses" a button for a set time (2000 ms worked for mine), so the
  heater always runs its own start-up and cool-down cycle.
- **ESP32 as Bluetooth proxy.** The Pi 4's built-in Bluetooth shares a chip
  with its Wi-Fi and kept stalling. Board B (already in the cabinet next to the
  battery) now runs `bluetooth_proxy` and passes the BMS and Renogy data to
  Home Assistant over Wi-Fi. No more "n/a" on the power page.
- **Water pump safety.** The pump switches itself off 30 s after every
  switch-on (enough to fill a kettle) and is locked out when the fresh tank
  reads below 5 %.
- **Votronic tank sensor straight into an ESP32.** A 10 k / 100 k divider with
  a 10 µF capacitor protects the ADC pin; Empty/Full calibration buttons in
  Home Assistant store the end points on the board.
- **Levelling page.** The MPU6050 is only polled while the level page is open.
  It shows pitch and roll and tells you how many cm to raise which wheel,
  using the wheelbase and track width.
- **Temperature-controlled cabinet fan** with Auto/Manual/Off modes and an
  adjustable fan curve.
- **Fully local voice control** using the Wyoming speech-to-phrase and Piper
  containers, no cloud needed.

## Secrets

All passwords and keys live in an ESPHome `secrets.yaml` that is **not** in
this repository. The configs expect these keys:

```
wifi_ssid_primary / wifi_password_primary     # the van's Wi-Fi
wifi_ssid_fallback / wifi_password_fallback   # second Wi-Fi
ap_password                                   # board fallback hotspot
ota_password                                  # wireless updates
api_key_board_a / api_key_board_b             # Home Assistant API encryption
```

## Lessons learned

- **Wi-Fi names are case-sensitive.** One wrong capital letter and every
  ESP32 drops into its fallback hotspot.
- **Turn off Wi-Fi power saving on the Pi** and let NetworkManager retry
  forever (`connection.autoconnect-retries 0`), or it may not reconnect after
  a router restart.
- **After a router restart, reload the ESPHome devices** in Home Assistant if
  switches show "n/a".
- **Copying YAML from a chat window can break the indentation.** Download the
  file, open it in a plain text editor, then copy from there.
- **Some HACS integrations need a newer Home Assistant than you run.** Check
  the release notes and keep a backup before updating.
- **Size automotive relays and fuses for LED inrush**, and keep the small
  board relays for low-current loads.

## Disclaimer

This is a hobby project, shared as is. Check the pin numbers, relay ratings
and fuse sizes against your own hardware before you power anything up.
