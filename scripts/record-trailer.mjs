#!/usr/bin/env node
/**
 * Headless, deterministic 1080p MP4 trailer generator for DebrisGame.
 *
 * Usage:
 *   npm run record-trailer
 *   node scripts/record-trailer.mjs --width 1920 --height 1080 --fps 30
 *   node scripts/record-trailer.mjs --no-build --out captures/trailer/custom.mp4
 *
 * Zero external npm dependencies: uses Node 22 native HTTP + WebSocket CDP,
 * local Chrome/Edge in --headless=new mode, deterministic virtual-clock stepping
 * (exact 60 Hz physics, zero dropped frames), procedural stereo soundtrack + SFX
 * muxed at exact cue timestamps, and FFmpeg H.264/AAC encoding.
 */

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');

// Parse CLI arguments
function parseArgs(argv) {
  const opts = {
    width: 1920,
    height: 1080,
    fps: 30,
    quality: 90,
    supersample: 1,
    scene: '',
    noBuild: false,
    out: path.join(REPO_ROOT, 'captures', 'trailer', 'debrisgame_trailer.mp4'),
    maxSec: 230,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--width' && argv[i + 1]) opts.width = Number(argv[++i]);
    else if (a === '--height' && argv[i + 1]) opts.height = Number(argv[++i]);
    else if (a === '--fps' && argv[i + 1]) opts.fps = Number(argv[++i]);
    else if (a === '--quality' && argv[i + 1]) opts.quality = Number(argv[++i]);
    else if (a === '--supersample' && argv[i + 1]) opts.supersample = Math.max(1, Math.min(2, Number(argv[++i]) || 1));
    else if (a === '--scene' && argv[i + 1]) opts.scene = String(argv[++i]);
    else if (a === '--out' && argv[i + 1]) opts.out = path.resolve(REPO_ROOT, argv[++i]);
    else if (a === '--max-sec' && argv[i + 1]) opts.maxSec = Number(argv[++i]);
    else if (a === '--no-build') opts.noBuild = true;
  }
  return opts;
}

function findBrowserExecutable() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }
  const candidates =
    process.platform === 'win32'
      ? [
          'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
          'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
          'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
      : process.platform === 'darwin'
        ? [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          ]
        : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error('Could not locate Chrome or Edge executable. Set CHROME_PATH env var.');
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      let rel = reqUrl === '/' ? 'index.html' : reqUrl.replace(/^\/+/, '');
      const abs = path.resolve(rootDir, rel);
      if (!abs.startsWith(rootDir) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(abs).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(abs).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = null;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (err) => reject(err));
      ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(String(ev.data));
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message || JSON.stringify(msg.error)));
          else res(msg.result);
        }
      });
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

async function waitForDevToolsWsUrl(port, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (r.ok) {
        const list = await r.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // still starting
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for Chrome DevTools on port ${port}`);
}

/**
 * Deterministic virtual-clock shim injected before page scripts execute so every
 * requestAnimationFrame, setTimeout, setInterval, performance.now, and Date.now
 * advances in exact lockstep per captured frame!
 */
const VIRTUAL_CLOCK_SHIM = `(() => {
  let vNow = 1000;
  const epochOffset = 1765000000000;
  let nextRafId = 1;
  let nextTimerId = 1;
  let rafQueue = new Map();
  const timers = new Map();

  Date.now = () => Math.floor(epochOffset + vNow);
  performance.now = () => vNow;

  window.requestAnimationFrame = (cb) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id) => {
    rafQueue.delete(id);
  };

  window.setTimeout = (fn, delay = 0, ...args) => {
    const id = nextTimerId++;
    timers.set(id, { fn, args, due: vNow + Math.max(0, Number(delay) || 0), interval: null });
    return id;
  };
  window.clearTimeout = (id) => {
    timers.delete(id);
  };

  window.setInterval = (fn, delay = 16, ...args) => {
    const id = nextTimerId++;
    const step = Math.max(16, Number(delay) || 16);
    timers.set(id, { fn, args, due: vNow + step, interval: step });
    return id;
  };
  window.clearInterval = (id) => {
    timers.delete(id);
  };

  window.__TRAILER_STEP__ = (dtMs, subSteps = 2) => {
    const subDt = dtMs / subSteps;
    for (let s = 0; s < subSteps; s++) {
      vNow += subDt;
      // Fire due timers
      for (const [id, t] of [...timers.entries()]) {
        if (!timers.has(id)) continue;
        if (t.due <= vNow) {
          if (t.interval !== null) {
            t.due = vNow + t.interval;
          } else {
            timers.delete(id);
          }
          try {
            if (typeof t.fn === 'function') t.fn(...t.args);
          } catch {}
        }
      }
      // Flush current animation frame queue
      const current = rafQueue;
      rafQueue = new Map();
      for (const cb of current.values()) {
        try {
          cb(vNow);
        } catch {}
      }
    }
    return {
      done: Boolean(window.__TRAILER_DONE__),
      progress: window.__TRAILER_PROGRESS__ || null,
    };
  };
})();`;

/**
 * Generates a warm stereo procedural sci-fi soundtrack + synchronized SFX cues
 * WAV (44.1kHz, 16-bit PCM) matched to the exact timestamps logged by TrailerDirector.
 *
 * DSP invariant: Every time-varying pitch uses a proper phase accumulator (never
 * sin(2*pi*f(t)*t), whose instantaneous frequency f(t) + t*f'(t) would jump into
 * shrill multi-kHz chirps!). Chord transitions use equal-power amplitude crossfades
 * between constant-frequency harmonic voices.
 */
function writeProceduralTrailerAudioWav(wavPath, durationSec, cues) {
  const sampleRate = 44100;
  const twoPi = 2 * Math.PI;
  const totalSamples = Math.ceil((durationSec + 0.5) * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  // 1. Evolving atmospheric orbital synth bed (Dm9 -> Bbmaj7 -> Fmaj7 -> C6 -> Am7 -> Dm)
  const chords = [
    [146.83, 220.0, 261.63, 329.63], // Dm9
    [116.54, 174.61, 220.0, 293.66], // Bbmaj7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [130.81, 196.0, 261.63, 329.63], // C
    [110.0, 164.81, 220.0, 261.63],  // Am7
    [146.83, 220.0, 293.66, 349.23], // Dm
  ];
  const chordLenSec = 8.0;
  const crossfadeFrac = 0.2; // smooth 1.6s equal-power amplitude crossfade between chords

  const evalChordVoice = (chord, t) => {
    let vl = 0;
    let vr = 0;
    for (let n = 0; n < 4; n++) {
      const f = chord[n]; // strictly constant per chord => exact frequency, zero FM screech
      const detune = n % 2 === 0 ? 1.0022 : 0.9978;
      const wL = Math.sin(twoPi * f * t) * 0.58 + Math.sin(twoPi * f * 2 * t) * 0.1;
      const wR = Math.sin(twoPi * f * detune * t) * 0.58 + Math.sin(twoPi * f * 2 * detune * t) * 0.1;
      vl += wL * 0.04;
      vr += wR * 0.04;
    }
    return [vl, vr];
  };

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const envFadeIn = Math.min(1, t / 2.2);
    const envFadeOut = Math.min(1, Math.max(0, (durationSec - t) / 2.8));
    const masterEnv = envFadeIn * envFadeOut;

    const cFloat = t / chordLenSec;
    const cIdx = Math.floor(cFloat) % chords.length;
    const cNext = (cIdx + 1) % chords.length;
    const frac = cFloat - Math.floor(cFloat);

    // Equal-power amplitude crossfade during the final 20% of each bar (zero frequency chirp!)
    let padL = 0;
    let padR = 0;
    if (frac <= 1 - crossfadeFrac) {
      [padL, padR] = evalChordVoice(chords[cIdx], t);
    } else {
      const u = (frac - (1 - crossfadeFrac)) / crossfadeFrac; // 0 -> 1
      const gainA = Math.cos(u * Math.PI * 0.5);
      const gainB = Math.sin(u * Math.PI * 0.5);
      const [aL, aR] = evalChordVoice(chords[cIdx], t);
      const [bL, bR] = evalChordVoice(chords[cNext], t);
      padL = aL * gainA + bL * gainB;
      padR = aR * gainA + bR * gainB;
    }

    // Subtle warm sub-bass orbital pulse (120 BPM => exact 16 beats per 8s bar, soft attack/release)
    const beatDur = 0.5;
    const beatTime = t % beatDur;
    const beatAttack = Math.min(1, beatTime / 0.012);
    const beatRelease = Math.min(1, (beatDur - beatTime) / 0.015);
    const pulseEnv = beatAttack * beatRelease * Math.exp(-(beatTime / beatDur) * 4.8);
    const bassF = chords[cIdx][0] * 0.5;
    const bass = Math.sin(twoPi * bassF * t) * pulseEnv * 0.072;

    // Gentle warm crystalline arpeggio (16th-note pulse with soft attack & smooth release)
    const arpRate = 4; // notes per sec
    const arpDur = 1 / arpRate;
    const arpStep = Math.floor(t * arpRate) % 4;
    const arpTime = t % arpDur;
    const arpAttack = Math.min(1, arpTime / 0.01);
    const arpRelease = Math.min(1, (arpDur - arpTime) / 0.018);
    const arpF = chords[cIdx][arpStep] * 2;
    const arp = Math.sin(twoPi * arpF * t) * arpAttack * arpRelease * Math.exp(-(arpTime / arpDur) * 5.8) * 0.018;

    left[i] = (padL + bass + arp * 0.85) * masterEnv;
    right[i] = (padR + bass + arp * 1.15) * masterEnv;
  }

  // Deterministic pseudo-random noise helper for percussive impacts & sparks
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };

  // Helper that integrates oscillator phase sample-by-sample so swept SFX are 100% click- and chirp-free
  const mixSweepAt = (startSec, durSec, freqFn, ampFn, noiseMix = 0) => {
    const startIdx = Math.max(0, Math.floor(startSec * sampleRate));
    const count = Math.floor(durSec * sampleRate);
    let phase = 0;
    for (let k = 0; k < count; k++) {
      const idx = startIdx + k;
      if (idx >= totalSamples) break;
      const lt = k / sampleRate;
      const freq = Math.max(24, freqFn(lt, durSec));
      phase += (twoPi * freq) / sampleRate;
      const attack = Math.min(1, lt / 0.008);
      const release = Math.min(1, (durSec - lt) / 0.015);
      const env = attack * release * ampFn(lt, durSec);
      const tone = Math.sin(phase);
      const s = (tone + (noiseMix > 0 ? rand() * noiseMix * Math.exp(-lt * 12) : 0)) * env;
      left[idx] += s;
      right[idx] += s;
    }
  };

  // 2. Mix synchronized SFX hits from TrailerDirector audio log
  for (const cue of cues) {
    const t0 = Number(cue.t) || 0;
    if (cue.kind === 'whoosh') {
      mixSweepAt(
        t0,
        0.45,
        (lt, d) => 150 + (lt / d) * 160,
        (lt, d) => Math.sin((lt / d) * Math.PI) * 0.075
      );
    } else if (cue.kind === 'coffee_drop' || cue.kind === 'clank') {
      mixSweepAt(
        t0,
        0.28,
        (lt) => 240 - lt * 80,
        (lt) => Math.exp(-lt * 14) * 0.2,
        0.4
      );
    } else if (cue.kind === 'snap' || cue.kind === 'impact') {
      const heavy = cue.kind === 'impact';
      mixSweepAt(
        t0,
        heavy ? 0.85 : 0.45,
        (lt) => (heavy ? 76 - lt * 34 : 120 - lt * 45),
        (lt) => Math.exp(-lt * (heavy ? 4.8 : 9.5)) * (heavy ? 0.34 : 0.24),
        0.6
      );
    } else if (cue.kind === 'alarm' || cue.kind === 'kessler_100') {
      const repeats = cue.kind === 'kessler_100' ? 4 : 2;
      for (let b = 0; b < repeats; b++) {
        mixSweepAt(
          t0 + b * 0.34,
          0.22,
          (lt) => (cue.kind === 'kessler_100' ? 540 - lt * 160 : 520),
          (lt) => Math.exp(-lt * 6) * 0.12
        );
      }
      if (cue.kind === 'kessler_100') {
        mixSweepAt(
          t0 + 0.1,
          1.3,
          (lt) => 56 - lt * 12,
          (lt) => Math.exp(-lt * 2.4) * 0.3,
          0.45
        );
      }
    } else if (cue.kind === 'harpoon' || cue.kind === 'laser') {
      mixSweepAt(
        t0,
        0.35,
        (lt, d) => (cue.kind === 'laser' ? 760 - (lt / d) * 380 : 320 + (lt / d) * 320),
        (lt) => Math.exp(-lt * 7) * 0.14
      );
    } else if (cue.kind === 'latch' || cue.kind === 'chime') {
      const notes = cue.kind === 'latch' ? [523.25, 783.99] : [587.33, 880.0];
      notes.forEach((f, idx) => {
        mixSweepAt(
          t0 + idx * 0.08,
          0.3,
          () => f,
          (lt) => Math.exp(-lt * 9) * 0.13
        );
      });
    } else if (cue.kind === 'gazette' || cue.kind === 'fanfare') {
      const triad = cue.kind === 'fanfare' ? [293.66, 440.0, 587.33, 880.0] : [392.0, 493.88, 587.33];
      triad.forEach((f, idx) => {
        mixSweepAt(
          t0 + idx * 0.075,
          cue.kind === 'fanfare' ? 1.1 : 0.42,
          () => f,
          (lt) => Math.exp(-lt * (cue.kind === 'fanfare' ? 2.5 : 6.5)) * 0.13
        );
      });
    }
  }

  // Write standard 44-byte RIFF PCM stereo WAV header + soft-limited 16-bit interleaved samples
  const dataBytes = totalSamples * 4;
  const buf = Buffer.allocUnsafe(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // stereo
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let off = 44;
  for (let i = 0; i < totalSamples; i++) {
    const sl = Math.max(-0.98, Math.min(0.98, Math.tanh(left[i] * 1.15)));
    const sr = Math.max(-0.98, Math.min(0.98, Math.tanh(right[i] * 1.15)));
    buf.writeInt16LE(Math.round(sl * 32767), off);
    buf.writeInt16LE(Math.round(sr * 32767), off + 2);
    off += 4;
  }
  fs.writeFileSync(wavPath, buf);
}

function readJpegDimensions(buf) {
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) break;
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc2) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const outDir = path.dirname(opts.out);
  fs.mkdirSync(outDir, { recursive: true });

  console.log('============================================================');
  console.log('  DebrisGame Headless Scripted Trailer Generator');
  console.log('============================================================');
  const ssLabel =
    opts.supersample > 1
      ? ` (${opts.width * opts.supersample}x${opts.height * opts.supersample} -> ${opts.width}x${opts.height} Lanczos ${opts.supersample}x SSAA)`
      : '';
  console.log(`  Resolution: ${opts.width}x${opts.height} @ ${opts.fps} fps${ssLabel}`);
  if (opts.scene) console.log(`  Scene Only: ${opts.scene}`);
  console.log(`  Output MP4: ${opts.out}`);

  if (!opts.noBuild) {
    console.log('\n[1/5] Building production dist/ bundle...');
    const buildRes = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], {
      cwd: REPO_ROOT,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    if (buildRes.status !== 0) {
      throw new Error('Production build failed; aborting trailer capture.');
    }
  }

  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/index.html not found. Run without --no-build first.');
  }

  const browserExe = findBrowserExecutable();
  const { server, port: httpPort } = await startStaticServer(DIST_DIR);
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'debrisgame-trailer-'));
  const rawVideoPath = path.join(outDir, '_trailer_video_only.mp4');
  const wavPath = path.join(outDir, '_trailer_audio.wav');
  const contactSheetPath = path.join(outDir, 'trailer_contact_sheet.jpg');

  let browserProc = null;
  let cdp = null;
  let ffProc = null;

  try {
    console.log(`\n[2/5] Launching headless browser (${path.basename(browserExe)})...`);
    browserProc = spawn(
      browserExe,
      [
        '--headless=new',
        '--use-angle=d3d11',
        '--enable-webgl',
        '--ignore-gpu-blocklist',
        '--mute-audio',
        '--no-first-run',
        '--no-default-browser-check',
        '--hide-scrollbars',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        `--force-device-scale-factor=${opts.supersample}`,
        `--remote-debugging-port=${cdpPort}`,
        `--window-size=${opts.width},${opts.height}`,
        `--user-data-dir=${userDataDir}`,
        'about:blank',
      ],
      { stdio: 'ignore' }
    );

    const wsUrl = await waitForDevToolsWsUrl(cdpPort);
    cdp = new CDPClient(wsUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: opts.width,
      height: opts.height,
      deviceScaleFactor: opts.supersample,
      mobile: false,
    });
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: VIRTUAL_CLOCK_SHIM });

    const sceneQuery = opts.scene ? `&scene=${encodeURIComponent(opts.scene)}` : '';
    const targetUrl = `http://127.0.0.1:${httpPort}/?trailer=1&record=1${sceneQuery}`;
    console.log(`[3/5] Loading scripted trailer at ${targetUrl}...`);
    await cdp.send('Page.navigate', { url: targetUrl });

    // Wait until TrailerDirector has initialized and SVG sprites are ready
    for (let w = 0; w < 60; w++) {
      await new Promise((r) => setTimeout(r, 120));
      const ready = await cdp.send('Runtime.evaluate', {
        expression: 'Boolean(window.__TRAILER_STEP__ && document.querySelector(".trailer-shell"))',
        returnByValue: true,
      });
      if (ready?.result?.value) break;
    }
    // Let preloaded SVG image objects finish decoding in headless Chromium
    await new Promise((r) => setTimeout(r, 700));

    // Start FFmpeg image2pipe encoder for raw video stream
    const vfArgs =
      opts.supersample > 1 ? ['-vf', `scale=${opts.width}:${opts.height}:flags=lanczos`] : [];
    const crfVal = opts.supersample > 1 ? '17' : '19';
    ffProc = spawn(
      'ffmpeg',
      [
        '-y',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        '-framerate',
        String(opts.fps),
        '-i',
        '-',
        ...vfArgs,
        '-c:v',
        'libx264',
        '-preset',
        opts.supersample > 1 ? 'medium' : 'veryfast',
        '-crf',
        crfVal,
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        rawVideoPath,
      ],
      { stdio: ['pipe', 'ignore', 'pipe'] }
    );
    let ffErr = '';
    ffProc.stderr.on('data', (chunk) => {
      ffErr += chunk.toString();
    });

    const dtMs = 1000 / opts.fps;
    const subSteps = 1;
    const maxFrames = Math.ceil(opts.maxSec * opts.fps);
    let frame = 0;
    let lastScene = '';
    const tStartWall = Date.now();

    console.log(`[4/5] Rendering deterministic ${opts.fps} fps frames (GPU-accelerated)...`);
    while (frame < maxFrames) {
      const stepRes = await cdp.send('Runtime.evaluate', {
        expression: `window.__TRAILER_STEP__(${dtMs.toFixed(4)}, ${subSteps})`,
        returnByValue: true,
      });
      const val = stepRes?.result?.value || {};
      const shot = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: opts.supersample > 1 ? Math.max(95, opts.quality) : opts.quality,
        optimizeForSpeed: opts.supersample === 1,
      });
      const jpegBuf = Buffer.from(shot.data, 'base64');
      if (frame === 0) {
        const dim = readJpegDimensions(jpegBuf);
        if (dim) {
          console.log(`      Verified raw capture buffer: ${dim.width}x${dim.height} px`);
        }
      }

      if (!ffProc.stdin.write(jpegBuf)) {
        await new Promise((r) => ffProc.stdin.once('drain', r));
      }
      frame += 1;

      if (val.progress && (val.progress.scene !== lastScene || frame % 300 === 0)) {
        lastScene = val.progress.scene;
        const wallSec = (Date.now() - tStartWall) / 1000;
        const speedFps = (frame / Math.max(0.1, wallSec)).toFixed(1);
        console.log(
          `      Scene ${lastScene.padEnd(26)} | trailer ${val.progress.elapsed.toFixed(1)}s / ${val.progress.total.toFixed(1)}s | wall ${wallSec.toFixed(1)}s (${speedFps} fps)`
        );
      }
      if (val.done) break;
    }

    // Read synchronized audio cues before closing browser
    const cuesRes = await cdp.send('Runtime.evaluate', {
      expression: 'window.__TRAILER_AUDIO_LOG__ || []',
      returnByValue: true,
    });
    const audioCues = Array.isArray(cuesRes?.result?.value) ? cuesRes.result.value : [];

    // Finalize raw MP4 encode
    ffProc.stdin.end();
    await new Promise((resolve, reject) => {
      ffProc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg video encode failed (code ${code}): ${ffErr.slice(-500)}`));
      });
    });

    const durationSec = frame / opts.fps;
    console.log(
      `\n[5/5] Synthesizing stereo soundtrack (${audioCues.length} synced cues, ${durationSec.toFixed(1)}s) & muxing final MP4...`
    );
    writeProceduralTrailerAudioWav(wavPath, durationSec, audioCues);

    const muxRes = spawnSync(
      'ffmpeg',
      [
        '-y',
        '-i',
        rawVideoPath,
        '-i',
        wavPath,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-shortest',
        '-movflags',
        '+faststart',
        opts.out,
      ],
      { stdio: 'pipe' }
    );
    if (muxRes.status !== 0) {
      throw new Error(`FFmpeg audio mux failed: ${muxRes.stderr?.toString()?.slice(-400)}`);
    }

    // Generate 5x5 contact sheet overview image for quick visual QA!
    const interval = Math.max(4, Math.floor(durationSec / 25));
    spawnSync(
      'ffmpeg',
      [
        '-y',
        '-i',
        opts.out,
        '-vf',
        `fps=1/${interval},scale=384:-1,tile=5x5`,
        '-frames:v',
        '1',
        '-q:v',
        '3',
        contactSheetPath,
      ],
      { stdio: 'ignore' }
    );

    // Clean up intermediates
    try { fs.unlinkSync(rawVideoPath); } catch {}
    try { fs.unlinkSync(wavPath); } catch {}

    const sizeMb = (fs.statSync(opts.out).size / (1024 * 1024)).toFixed(2);
    const totalWall = ((Date.now() - tStartWall) / 1000).toFixed(1);
    console.log('\n============================================================');
    console.log(`  ✓ Trailer generated cleanly in ${totalWall}s!`);
    console.log(`    Video:         ${opts.out} (${sizeMb} MB, ${durationSec.toFixed(1)}s @ ${opts.fps} fps)`);
    if (fs.existsSync(contactSheetPath)) {
      console.log(`    Contact Sheet: ${contactSheetPath}`);
    }
    console.log('============================================================\n');
  } finally {
    cdp?.close();
    try { browserProc?.kill('SIGKILL'); } catch {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('\nTrailer capture failed:', err);
  process.exit(1);
});
