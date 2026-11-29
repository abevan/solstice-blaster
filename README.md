# SOLSTICE — First-Person Hand-Tracked Blaster Gallery

A first-person 3D browser shooting gallery built with **Three.js** and **MediaPipe HandLandmarker** (21 3D hand landmarks running 100% locally in WebAssembly).

## Play Online

Play directly in your browser (HTTPS with webcam hand tracking or mouse demo):
**https://abevan.github.io/solstice-blaster/**

## Quick Play Locally (No `npm install` needed!)

Unzip the folder, then:

- **macOS**: Right-click `Play_Solstice.command` → **Open** (or run `python3 -m http.server 8080 --directory dist` in Terminal and open `http://localhost:8080`).
- **Windows**: Double-click `Play_Solstice.bat` (or run `python -m http.server 8080 --directory dist` and open `http://localhost:8080`).
- **Linux**: Run `python3 -m http.server 8080 --directory dist` and open `http://localhost:8080`.

*(Opening via `http://localhost:8080` lets Chrome/Safari show the native webcam permission prompt and load the local WebAssembly model cleanly.)*

## Controls

### Webcam Hand Controller
1. **Open Hand**: An articulated ceramic-and-brass 3D hand mirrors your real wrist tilt, roll, position, and every finger joint.
2. **Finger Gun**: Extend your index finger (1- or 2-finger style) and curl your ring & pinky fingers to morph into the **Solar Blaster** with a 3D laser sight.
3. **Drop & Lift Thumb**: Lower your thumb toward your index knuckle to fire **once**, then lift it back up to re-cock the hammer.

### Mouse & Keyboard Fallback
- **Mouse**: Aim & tilt the 3D hand
- **Right-Click / `F`**: Toggle between Open Hand Mirror and Solar Blaster
- **Hold Left-Click / `Space`**: Drop thumb to fire once; **Release** to lift thumb and reset
- **Scroll Wheel**: Roll wrist angle

## Development Mode (Optional)

```bash
npm install
npm run dev
```
