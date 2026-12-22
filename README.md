# JW.Stairs

WIP

## Introduction

JW.Stairs is an API-driven project for controlling LED lights on staircases, alot of credits go to [dotnet/iot](https://github.com/dotnet/iot/tree/main/src/devices/Ws28xx/). It's a fun, hobbyist project, currently a work in progress, designed to bring smart lighting to for example my staircase. This project is currently used to lightup my staircase with 710 LEDs, intergrated with Home Assistant for automation, such as lighting up when someone is on the stairs and turning off after a set period.

## Features
- API for LED control.
- **Web-based frontend** for easy control of animations and scenes.
- **LED Layout** editor with reference photos, measured XYZ positions and a shareable LED map.
- Animations that are from dotnet iot + some custom.
- Options to create your own scenes.

## Using the web app

Open `http://<pi-ip>:5001` from a phone or desktop on the same network as the Pi. The three appearance buttons at the top follow your device setting or let you choose light or dark mode. The browser remembers your choice. On a phone, use the bottom navigation to switch between views.

<table>
  <tr>
    <th>Desktop · Light</th>
    <th>Phone · Dark</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/animation-studio-desktop.png" width="680" alt="Animation studio in light mode with seven built-in shows and the playback controls beside them"></td>
    <td><img src="docs/screenshots/animation-studio-mobile.png" width="240" alt="Animation studio in dark mode on a phone with collapsed playback controls and bottom navigation"></td>
  </tr>
</table>

- **Animations** plays built-in shows and saved scenes on the staircase. Set the speed and colors in **Animation controls** before selecting a show. The secondary color is used by Theatre Chase, and **Repeat animation** loops a saved scene. Use **Turn off LEDs** to stop playback and clear the strip. When the controller is offline, selecting a built-in show opens it in the browser simulator.
- **Scenes** lets you create, rename, play, and delete saved shows on the controller. Open a scene by name to inspect its frame delays and preview LED colors. Add animation frames through the API after creating a scene. [Frames API](#frames-management)
- **LED Layout** lets you preview a show in the browser, calibrate the staircase, and share the LED positions as JSON. Choose **Open simulator** from Animations, then select an effect and press **Play preview** to watch it on the top and 3D maps. [Staircase mapping](#mapping-your-staircase-for-spatial-shows)

## Hardware Requirements

- Raspberry Pi Zero 2W
- LED strip WS2812B in this example.

## Software Requirements

- .NET 11 SDK for builds, or the ASP.NET Core 11 runtime for framework-dependent deployments
- Node.js 26 LTS for frontend development
- Home Assistant (for integration)
- Raspberry Pi OS Trixie (Debian 13) for Microsoft-supported .NET 11 deployment. [Debian support for .NET](https://learn.microsoft.com/en-us/dotnet/core/install/linux-debian)

## Setup

### Development in a Dev Container

Open the repository in VS Code with Docker running and select **Dev Containers: Reopen in Container**. The dev container supplies .NET 11 and Node.js 26 and restores the NuGet and npm dependencies on first setup. It enables simulated SPI so you can run the full application without a Raspberry Pi.

Start the backend and frontend in separate container terminals from the repository root.

```bash
dotnet watch --project JW.Stairs run --launch-profile http
```

```bash
npm run dev --prefix frontend
```

The forwarded frontend is available at `http://localhost:5173` and proxies API requests to `http://localhost:5001`. Swagger UI is at `http://localhost:5001/docs`.

Run the API regression tests from the repository root. They use simulated SPI and a temporary SQLite database.

```bash
dotnet build -c Release
node --test --test-timeout=30000 scripts/test-api.mjs
```

To run the Chromium end-to-end suite inside the dev container, install Chromium and its system dependencies once.

```bash
cd frontend
npx playwright install --with-deps chromium
npm run test:e2e
```

### Building for Production

The frontend is automatically built and bundled with the backend during the GitHub Actions release workflow. When you download a release, the frontend is already included in the package.

For manual builds:

```bash
npm ci --prefix frontend
npm run build --prefix frontend
mkdir -p JW.Stairs/wwwroot
cp -R frontend/dist/. JW.Stairs/wwwroot/
```

### Raspberry Pi Configuration

1. Enable SPI on Raspberry Pi:
   ```bash
   sudo raspi-config
   ```
   Navigate to `Interface Options` and enable `SPI`.

2. Install the ASP.NET Core 11 runtime for framework-dependent deployment. Self-contained release archives include the runtime.
   ```bash
   curl -fsSL https://dot.net/v1/dotnet-install.sh | bash -s -- --channel 11.0 --runtime aspnetcore
   echo 'export DOTNET_ROOT=$HOME/.dotnet' >> ~/.bashrc
   echo 'export PATH=$PATH:$HOME/.dotnet' >> ~/.bashrc
   source ~/.bashrc
   ```

### Network access and security

The service listens on all IPv4 interfaces on port 5001 over HTTP. **Anyone who can reach the API can control the LEDs, change the layout and delete scenes without signing in.** Restrict access to trusted devices such as your Home Assistant host. Keep port 5001 off the public internet. For remote access, use a VPN or an authenticated HTTPS reverse proxy. With a proxy on the Pi, set `ASPNETCORE_URLS=http://127.0.0.1:5001` in `/etc/default/jwstairs` to prevent direct LAN access.

The bundled UI and Vite proxy work with the default empty `AllowedCorsOrigins` list. To trust a separate frontend or a proxy with a different public origin, set `AllowedCorsOrigins__0=https://studio.example.com` to its exact origin, including any nondefault port, and restart the service. Omit paths and trailing slashes. The UI blocks iframe embedding.

The API checks browser origins on writes and playback. Home Assistant and command-line clients can still call `GET /animation/{show}` without browser headers. Requests that omit all origin information can bypass browser checks, so network restrictions remain essential.

### Install or update as a systemd service (recommended)

On Raspberry Pi OS or Debian with `armhf` or `arm64` userspace, enable SPI once and reboot so `/dev/spidev0.0` is available. If you already run JW.Stairs manually, stop that instance before installing the service.

Run this command to install or update from the latest published release. On a minimal Debian image, install `curl` first with `sudo apt-get install curl`.

```bash
( installer=$(mktemp) && trap 'rm -f -- "$installer"' EXIT \
  && curl -fsSL https://raw.githubusercontent.com/jwraats/jwStairs/main/scripts/install-debian.sh -o "$installer" \
  && sudo bash "$installer" )
```

The installer selects a Bookworm (Debian 12) or Trixie (Debian 13) release archive for your installed userspace. Trixie is the supported Debian target for .NET 11. The installer creates `jwstairs.service`, starts it under a dedicated account with SPI access, and enables it at boot. Packages go under `/opt/jwstairs`, and the service keeps scenes in `/var/lib/jwstairs/ledTemp.db` across updates. It checks that the API responds before reporting success.

Open `http://<pi-ip>:5001` for the controller or `http://<pi-ip>:5001/docs` for the API. These commands manage the service.

```bash
sudo systemctl status jwstairs.service
sudo journalctl -u jwstairs.service -f
sudo systemctl restart jwstairs.service
sudo systemctl enable --now jwstairs.service
```

To override settings, create `/etc/default/jwstairs` and restart the service. For example, set `JWStairs__LedCount=710` for the strip length. If you change `ASPNETCORE_URLS`, also set `JWSTAIRS_HEALTH_URL` to the matching local `/shows` URL.

To import scenes from a previous manual install, stop the old app and the new service, then back up the old database and restore it into the service's data directory. This replaces any scenes already stored by the new service. Adjust the old path to match your install.

```bash
sudo apt-get install sqlite3
(
  set -e
  backup=$(mktemp "$HOME/jwstairs-scenes.XXXXXXXX")
  sqlite3 -readonly "$HOME/jw-stairs/ledTemp.db" ".backup '$backup'"
  sudo systemctl stop jwstairs.service
  sudo sqlite3 /var/lib/jwstairs/ledTemp.db ".restore '$backup'"
  sudo chown jwstairs /var/lib/jwstairs/ledTemp.db
  sudo systemctl start jwstairs.service
)
```

### Download from Releases (manual)

The easiest way to deploy is to download the pre-built release artifacts:

1. Download the latest release for your Raspberry Pi:
   ```bash
   # For Raspberry Pi Zero 2W, Pi 3, or older 32-bit models (linux-arm)
   # For Debian 12 Bookworm
   wget https://github.com/jwraats/jwStairs/releases/latest/download/jw-stairs-linux-arm-bookworm.zip
   
   # For Debian 13 Trixie
   wget https://github.com/jwraats/jwStairs/releases/latest/download/jw-stairs-linux-arm-trixie.zip
   
   # For Raspberry Pi 4, Pi 5, or 64-bit models (linux-arm64)
   # For Debian 12 Bookworm
   wget https://github.com/jwraats/jwStairs/releases/latest/download/jw-stairs-linux-arm64-bookworm.zip
   
   # For Debian 13 Trixie
   wget https://github.com/jwraats/jwStairs/releases/latest/download/jw-stairs-linux-arm64-trixie.zip
   ```

2. Extract the downloaded file:
   ```bash
   # For arm (32-bit) Bookworm
   unzip jw-stairs-linux-arm-bookworm.zip -d ~/jw-stairs
   
   # For arm (32-bit) Trixie
   unzip jw-stairs-linux-arm-trixie.zip -d ~/jw-stairs
   
   # For arm64 (64-bit) Bookworm
   unzip jw-stairs-linux-arm64-bookworm.zip -d ~/jw-stairs
   
   # For arm64 (64-bit) Trixie
   unzip jw-stairs-linux-arm64-trixie.zip -d ~/jw-stairs
   ```
   
3. Run the application:
   ```bash
   cd ~/jw-stairs
   chmod +x JW.Stairs
   ./JW.Stairs --urls=http://0.0.0.0:5001
   ```

### Build from Source (Alternative)

1. Build the frontend as described above, then publish a self-contained Linux ARM build from the repository root.
   ```bash
   dotnet publish JW.Stairs/JW.Stairs.csproj -c Release --runtime linux-arm --self-contained -o publish/linux-arm
   scp -r publish/linux-arm username@IP:~/
   ```

2. Run the application on the Pi:
   ```bash
   cd ~/linux-arm
   ./JW.Stairs --urls=http://0.0.0.0:5001
   ```

## Mapping your staircase for spatial shows

1. Open **LED Layout** and choose **Start color markers**. The controller displays a still pattern for 15 minutes. Red and blue mark the physical left and right ends while walking up the steps. Two interior colors identify each step. Select a step to see the addresses of its four markers.
2. Take a photo from the bottom and another from the landing with overlapping steps. Include a known distance for scale, such as the distance between the red and blue LEDs on the bottom strip. Use **Add photo** to open each view and mark the visible endpoints under the front edge of the treads.
3. Enter the endpoint positions in centimeters. Use the left LED of step 1 as `(0, 0, 0)`. When facing up the first flight, X points right, Y points forward, and Z points up. Use these same axes through the turn. Use **Top · XY** to check the bend and verify each step after checking its measurements.
4. Select a step in the top or 3D view, or enter an LED address to inspect its XYZ position in both views. Choose **Save positions to controller** to share the layout with other devices. The controller stores units, wiring, and strip endpoints in SQLite. Photos and unsaved edits stay in this browser.
5. Choose **Download layout JSON** to export the XYZ position of each LED address, plus the marker colors and addresses. Use **Download annotated photo** to share a reference image separately.

Choose **Load staircase example** to use the 710-LED installation as a starting point. The [example layout](frontend/src/data/example-staircase.json) preserves the actual wiring and the estimated right-hand turn. Its coordinates use the bottom strip’s LED-to-LED span as one unit. Enter that measured span and choose **Scale to centimeters** to set the scale. The example contains geometry and wiring only.

The marker frame uses the physical endpoints in the wiring map, even when the addresses run right to left. The two middle markers sit at one-third and two-thirds of the strip. Each uses amber, green, cyan, or magenta. The first middle color changes every four steps and the second cycles on every step. This makes the left-to-right color pair unique on all 14 steps. The controller saves the frame as `led_position_markers` so it can also be started through `/animation/led_position_markers`.

Each LED’s XYZ is interpolated between the two endpoints of its strip. Give the JSON and any annotated photos to your AI assistant and describe the show you want. For example, “Design a blue wave that travels diagonally across my staircase using the exported XYZ coordinates. Use `ledNr` as the controller address and generate scene frames for `POST /scenes/{sceneId}/frames`.” If the assistant returns revised coordinates using the same wiring, use **Import XYZ from JSON** and review the result in the spatial preview. [Show authoring guide](copilot.md)

### Previewing shows without hardware

In **LED Layout**, choose a show in the **Show simulator** and select **Play preview** to see its colors in the linked top and 3D views. You can pause, change speed, or loop a saved scene. The simulator reads saved scenes through the controller API and plays them in the browser. The built-in effects also work with the frontend running by itself.

For a saved scene without a running controller, use **Import show JSON** with the frame array returned by `GET /scenes/{sceneId}/frames`. A JSON object with a `frames` array works too. To browse saved scenes with a local controller and no LED strip, run the backend with `JWStairs__SimulateSpi=true`.

## API Capabilities

The API provides endpoints for LED control and scene management. Access the Swagger UI documentation at `/docs` when running the application.

### Staircase positions

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/led-layout` | GET | Read the saved layout and its revision. Returns 204 before the first save. |
| `/api/led-layout` | PUT | Save `{ revision, layout }`. Use revision 0 for the first save. A stale revision returns 409. |

The `layout` contains `version: 1`, `coordinateSystem.unit`, and `steps`. The positions between each strip's endpoints are interpolated in the frontend and included in its JSON export.

### Scenes Management

Use a nonblank scene name of at most 128 characters when creating or renaming a scene.

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/scenes` | GET | Get all scenes |
| `/scenes/{id}` | GET | Get a specific scene by ID |
| `/scenes` | POST | Create a new scene |
| `/scenes/{id}` | PUT | Update an existing scene |
| `/scenes/{id}` | DELETE | Delete a scene |

### Frames Management

Each request accepts up to 1,024 frames and 250,000 LED updates. A frame with `leds: null` clears the strip and counts as one update per configured LED. Split larger shows into batches with distinct frame order numbers. Each batch is atomic.

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/scenes/{sceneId}/frames` | GET | Get all frames for a scene |
| `/scenes/{sceneId}/frames/preview` | GET | Get each frame's LED count and up to its first 10 LEDs |
| `/scenes/{sceneId}/frames/{orderNr}` | GET | Get a specific frame by order number |
| `/scenes/{sceneId}/frame` | POST | Add a single frame to a scene |
| `/scenes/{sceneId}/frames` | POST | Add multiple frames to a scene in one atomic batch |

### Shows & Animations

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/shows` | GET | Get a list of all available animations and custom scenes |
| `/animation/{show}` | GET | Play an animation or scene |

#### Built-in Animations

- `knightrider` - Knight Rider style red animation
- `knightrider_green` - Knight Rider style green animation
- `knightrider_blue` - Knight Rider style blue animation
- `theatrechase` - Theatre chase effect (requires `color` and `blankColor` parameters)
- `rainbow` - Rainbow color cycle animation
- `colorwipe` - Color wipe effect (requires `color` parameter)
- `color` - Set all LEDs to a solid color (requires `color` parameter)

#### Stair shows

These shows treat every step as its own row of light, so they follow the treads instead of the wiring. They read the step wiring from **Save positions to controller** in **LED Layout**. Until a layout is saved, the whole strip plays as one row. Preview them in the browser simulator before playing them on the stairs.

| Show | Effect | Preview |
|------|--------|---------|
| `aurora` | Green, teal, and violet curtains drift slowly across the steps. | <img src="docs/shows/aurora.gif" width="150" alt="Aurora curtains drifting across the staircase"> |
| `fireworks` | Rockets climb to a random step and burst into colored rings of sparks. | <img src="docs/shows/fireworks.gif" width="150" alt="Fireworks rising and bursting on the staircase"> |
| `ocean` | Blue swells roll down the stairs with white foam on each crest. | <img src="docs/shows/ocean.gif" width="150" alt="Ocean waves rolling down the staircase"> |
| `equalizer` | Each step is a music meter that grows from the middle, with a kick at 120 BPM. | <img src="docs/shows/equalizer.gif" width="150" alt="Equalizer bars pulsing on each step"> |
| `rainbow_stairs` | Each step holds one color while the colors climb, with a glint sweeping across. | <img src="docs/shows/rainbow_stairs.gif" width="150" alt="Rainbow colors climbing the staircase"> |
| `starry_night` | A twinkling night sky with a shooting star every few seconds. | <img src="docs/shows/starry_night.gif" width="150" alt="Twinkling stars and a shooting star on the staircase"> |

Stair shows run until another show starts and accept `percentage` and `colorOrder`.

#### Animation Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `color` | string | Hex color code (e.g., `FF0000` for red) |
| `blankColor` | string | Hex color code for blank spaces in theatre chase |
| `percentage` | int | Speed percentage (100 = normal, >100 = faster, <100 = slower) |
| `repeat` | bool | Whether to loop a saved scene until another show starts |
| `colorOrder` | enum | Color order: `RGB`, `RBG`, `GRB`, `GBR`, `BRG`, `BGR` |

## Troubleshooting

- **SPI Data Transfer Error**:
  If you encounter the error `Error 90 performing SPI data transfer`, add `spidev.bufsiz=65536` to the existing single line in `/boot/firmware/cmdline.txt` (`/boot/cmdline.txt` on older images), then reboot. A full update of 710 LEDs requires a 6,510-byte SPI transfer, including the reset signal.

- **System library errors**
  Check the Debian version with `cat /etc/os-release` and the glibc version with `ldd --version`. For a supported .NET 11 deployment, use Raspberry Pi OS Trixie and the archive matching your system architecture. [Raspberry Pi OS upgrade documentation](https://www.raspberrypi.com/documentation/computers/os.html#updating-and-upgrading-raspberry-pi-os)
