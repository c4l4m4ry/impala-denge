// IMPALA - DENGE | p5.js 2.0
// Aşama 1: Gerçek Rastgele Denge Noktasını Slider ile Bulma (Adaptive Çerçeve)
// Aşama 2: Dengeye Ulaşan Caltrop İçinde ŞARKI 1 & ŞARKI 2 Keşfi + Web Audio Tepkisi & Dönüşe Duyarlı Atmosferik Ambiyans

let caltropModel = null;
let started = false;

let particles = [];
let wordParticles = [];
let tracks = [];

let rotX = 0.22;
let rotY = 0.55;
let cosRotX = 1, sinRotX = 0, cosRotY = 1, sinRotY = 0;
let velX = 0;
let velY = 0;
let isDragging = false;
let dragDist = 0;
let prevX = 0;
let prevY = 0;

let currentZoom = 0.85;
let targetZoom = 0.85;

// Denge bulmaca slider değişkenleri
let targetBalancePos = 50;
let initialSliderPos = 0;
let balanceTolerance = 6;
let balanceValue = 0;
let equilibriumHold = 0;
let isEquilibrium = false;

// Küçük ve hassas büyüteç merceği
let lensRadius = 32;
let focusedTrack = null;
let lastFocusedTrack = null;
let discoverProgress = 0;
let activeTrack = null;

// Web Audio API (şarkı analizi + dönüşe duyarlı atmosferik ambiyans)
let audioElements = [];
let audioCtx = null;
let analyser = null;
let freqData = null;
let audioEnergy = 0;
let ambienceCtx = null;
let ambienceMaster = null;
let padOscA = null;
let padOscB = null;
let padFilter = null;
let padGain = null;
let isSongPlaying = false;

let stageW, stageH, stageX, stageY;
let introOverlay, startBtn;
let balanceWrap, balanceSlider, balanceHintEl;
let playerBox, playerTitleEl, playerSubEl, playPauseBtn, progressFill, progressBarBg, timeLabel;

const TRACK_CONFIGS = [
  {
    id: 1,
    title: "ŞARKI 1",
    code: "TRK // 01",
    file: "sarki1.mp3",
    tint: [120, 192, 255],
    pos: [-0.14, -0.06, 0.12]
  },
  {
    id: 2,
    title: "ŞARKI 2",
    code: "TRK // 02",
    file: "sarki2.mp3",
    tint: [255, 195, 102],
    pos: [0.14, 0.08, -0.10]
  }
];

function generateTrueRandomInt(minVal, maxVal) {
  const span = maxVal - minVal + 1;
  if (window.crypto && window.crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return minVal + (arr[0] % span);
  }
  return floor(random(minVal, maxVal + 1));
}

function initAtmosphericAmbience() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!ambienceCtx) {
      ambienceCtx = new AudioContextClass();

      ambienceMaster = ambienceCtx.createGain();
      ambienceMaster.gain.value = 0.455; // %30 kısıldı (0.65 -> 0.455)
      ambienceMaster.connect(ambienceCtx.destination);

      padFilter = ambienceCtx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.value = 190;
      padFilter.Q.value = 1.1;

      padGain = ambienceCtx.createGain();
      padGain.gain.value = 0.0001;

      padOscA = ambienceCtx.createOscillator();
      padOscA.type = 'sine';
      padOscA.frequency.value = 98; // G2

      padOscB = ambienceCtx.createOscillator();
      padOscB.type = 'sine';
      padOscB.frequency.value = 146.83; // D3

      let subMix = ambienceCtx.createGain();
      subMix.gain.value = 0.45;

      padOscA.connect(padFilter);
      padOscB.connect(subMix);
      subMix.connect(padFilter);

      padFilter.connect(padGain);
      padGain.connect(ambienceMaster);

      padOscA.start();
      padOscB.start();
    }
    if (ambienceCtx.state === 'suspended') {
      ambienceCtx.resume();
    }
  } catch (err) {
    // Tarayıcı ses kısıtı durumunda sessiz geç
  }
}

function fadeAmbienceForSong(playing) {
  isSongPlaying = playing;
  if (!ambienceCtx || !padGain) return;
  if (ambienceCtx.state === 'suspended') {
    ambienceCtx.resume();
  }
  const now = ambienceCtx.currentTime;
  padGain.gain.cancelScheduledValues(now);
  padGain.gain.setValueAtTime(Math.max(0.0001, padGain.gain.value), now);

  if (playing) {
    padGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
  } else if (started) {
    let smoothBalance = balanceValue * balanceValue * (3 - 2 * balanceValue);
    let targetLevel = isEquilibrium
      ? 0.14
      : (0.045 + smoothBalance * 0.16);
    padGain.gain.linearRampToValueAtTime(targetLevel, now + 0.75);
  }
}

function updateAtmosphericAmbience(smoothBalance, spinSpeed) {
  if (!ambienceCtx || !padGain || !padFilter || !padOscA || !padOscB) return;
  const now = ambienceCtx.currentTime;

  if (!started || isSongPlaying) {
    return;
  }

  // Caltrop dönüşünden gelen ritmik "git-gel" salınımı
  let spinWave = 0.5 + 0.5 * sin(rotY * 2.0 + sin(rotX * 1.5) * 1.4);
  let motionBoost = constrain(spinSpeed * 95, 0, 1);

  // Dengeye yaklaşırken git-gel belirginleşir, denge sağlandığında dönüşe bağlı yumuşak bir nefes alır
  let swayDepth = isEquilibrium ? (0.35 + motionBoost * 0.35) : (0.15 + smoothBalance * 0.65);
  let swayFactor = lerp(0.5, spinWave, swayDepth);

  let baseLevel = isEquilibrium
    ? (0.115 + swayFactor * 0.055)
    : (0.04 + smoothBalance * (0.09 + swayFactor * 0.11));

  let cutoffFreq = isEquilibrium
    ? (195 + swayFactor * 165 + motionBoost * 55)
    : (155 + smoothBalance * (80 + swayFactor * 220));

  let pitchGlide = (swayFactor - 0.5) * (isEquilibrium ? 4.5 : 8.5) + smoothBalance * 4;

  padOscA.frequency.setTargetAtTime(98 + pitchGlide, now, 0.12);
  padOscB.frequency.setTargetAtTime(146.83 + pitchGlide * 1.45, now, 0.12);
  padFilter.frequency.setTargetAtTime(cutoffFreq, now, 0.11);
  padGain.gain.setTargetAtTime(baseLevel, now, 0.12);
}

async function setup() {
  createCanvas(windowWidth, windowHeight);
  pixelDensity(min(displayDensity(), 2));

  randomSeed(generateTrueRandomInt(1, 2147483646));
  targetBalancePos = generateTrueRandomInt(12, 88);

  do {
    initialSliderPos = generateTrueRandomInt(0, 100);
  } while (abs(initialSliderPos - targetBalancePos) < 25);

  calculateAdaptiveStage();
  createIntroUI();
  createBalanceSliderUI();
  createSpotifyPlayerUI();
  initAudioElements();

  try {
    caltropModel = await loadModel('caltrop.obj', '.obj');
    buildParticlesFromModel(caltropModel);
  } catch (err) {
    console.warn('caltrop.obj yüklenemedi, yedek nokta bulutu oluşturuluyor.');
    buildFallbackParticles();
  }

  assignTracksInsideCaltrop();
  buildHiddenWordParticles();
}

function createChaosSphereCoords() {
  let theta = random(TWO_PI);
  let phi = acos(random(-1, 1));
  let r = pow(random(), 0.42) * random(1.15, 1.85);
  return {
    cx: r * sin(phi) * cos(theta),
    cy: r * sin(phi) * sin(theta),
    cz: r * cos(phi)
  };
}

function buildParticlesFromModel(mdl) {
  particles = [];
  if (!mdl || !mdl.vertices || mdl.vertices.length === 0) {
    buildFallbackParticles();
    return;
  }

  let sumX = 0, sumY = 0, sumZ = 0;
  for (let v of mdl.vertices) {
    sumX += v.x;
    sumY += v.y;
    sumZ += v.z;
  }
  let count = mdl.vertices.length;
  let cx = sumX / count;
  let cy = sumY / count;
  let cz = sumZ / count;

  let maxRadius = 0.0001;
  let centeredVerts = mdl.vertices.map(v => {
    let dx = v.x - cx;
    let dy = -(v.y - cy);
    let dz = -(v.z - cz);
    let r = sqrt(dx * dx + dy * dy + dz * dz);
    if (r > maxRadius) maxRadius = r;
    return { x: dx, y: dy, z: dz };
  });

  let normScale = 1.0 / maxRadius;
  let normVerts = centeredVerts.map(v => ({
    x: v.x * normScale,
    y: v.y * normScale,
    z: v.z * normScale
  }));

  let targetCount = 2200;
  let sampleStep = max(1, floor(normVerts.length / targetCount));

  for (let i = 0; i < normVerts.length; i += sampleStep) {
    let v = normVerts[i];
    let chaos = createChaosSphereCoords();
    particles.push({
      bx: v.x + random(-0.018, 0.018),
      by: v.y + random(-0.018, 0.018),
      bz: v.z + random(-0.018, 0.018),
      cx: chaos.cx,
      cy: chaos.cy,
      cz: chaos.cz,
      orbitSpeed: random(0.4, 1.4) * (random() < 0.5 ? 1 : -1),
      size: random(1.2, 2.6),
      alpha: random(115, 245),
      phase: random(TWO_PI)
    });
  }

  while (particles.length < 1800 && normVerts.length > 2) {
    let a = random(normVerts);
    let b = random(normVerts);
    if (dist(a.x, a.y, a.z, b.x, b.y, b.z) < 0.35) {
      let t = random();
      let chaos = createChaosSphereCoords();
      particles.push({
        bx: lerp(a.x, b.x, t) + random(-0.015, 0.015),
        by: lerp(a.y, b.y, t) + random(-0.015, 0.015),
        bz: lerp(a.z, b.z, t) + random(-0.015, 0.015),
        cx: chaos.cx,
        cy: chaos.cy,
        cz: chaos.cz,
        orbitSpeed: random(0.4, 1.4) * (random() < 0.5 ? 1 : -1),
        size: random(1.1, 2.4),
        alpha: random(100, 225),
        phase: random(TWO_PI)
      });
    }
  }
}

function buildFallbackParticles() {
  particles = [];
  const dirs = [
    [0, -1, 0],
    [0.9428, 0.3333, 0],
    [-0.4714, 0.3333, 0.8165],
    [-0.4714, 0.3333, -0.8165]
  ];
  for (let d of dirs) {
    for (let i = 0; i < 450; i++) {
      let t = pow(random(), 0.75);
      let spread = (1 - t) * 0.24 + 0.018;
      let chaos = createChaosSphereCoords();
      particles.push({
        bx: d[0] * t + random(-spread, spread),
        by: d[1] * t + random(-spread, spread),
        bz: d[2] * t + random(-spread, spread),
        cx: chaos.cx,
        cy: chaos.cy,
        cz: chaos.cz,
        orbitSpeed: random(0.4, 1.4) * (random() < 0.5 ? 1 : -1),
        size: random(1.2, 2.6),
        alpha: random(110, 240),
        phase: random(TWO_PI)
      });
    }
  }
}

function assignTracksInsideCaltrop() {
  tracks = [];
  for (let cfg of TRACK_CONFIGS) {
    let p = cfg.pos || [0, 0, 0];
    tracks.push({
      id: cfg.id,
      title: cfg.title,
      code: cfg.code,
      file: cfg.file,
      tint: cfg.tint,
      x: p[0],
      y: p[1],
      z: p[2]
    });
  }
}

function buildHiddenWordParticles() {
  wordParticles = [];
  let pg = createGraphics(130, 32);
  pg.pixelDensity(1);

  for (let trk of tracks) {
    pg.background(0);
    pg.fill(255);
    pg.noStroke();
    pg.textFont('monospace');
    pg.textStyle(BOLD);
    pg.textSize(17);
    pg.textAlign(CENTER, CENTER);
    pg.text(trk.title, 65, 16);
    pg.loadPixels();

    for (let y = 0; y < 32; y += 2) {
      for (let x = 0; x < 130; x += 2) {
        let idx = (x + y * 130) * 4;
        if (pg.pixels[idx] > 128) {
          wordParticles.push({
            track: trk,
            ox: (x - 65) * 0.22,
            oy: (y - 16) * 0.22,
            scatterX: random(-18, 18),
            scatterY: random(-16, 16),
            size: random(1.4, 2.4),
            phase: random(TWO_PI)
          });
        }
      }
    }
  }
  pg.remove();
}

function initAudioElements() {
  for (let i = 0; i < TRACK_CONFIGS.length; i++) {
    let aud = new Audio();
    aud.src = TRACK_CONFIGS[i].file;
    aud.preload = 'metadata';
    aud.addEventListener('ended', () => {
      fadeAmbienceForSong(false);
    });
    audioElements.push(aud);
  }
}

function setupAudioAnalyser(aud) {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx) {
      audioCtx = new AudioContextClass();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      analyser.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    if (!aud._sourceNode) {
      aud._sourceNode = audioCtx.createMediaElementSource(aud);
      aud._sourceNode.connect(analyser);
    }
  } catch (err) {
    // CORS veya tarayıcı kısıtı durumunda sessizce enerji simülasyonuna düşer
  }
}

function updateAudioEnergy() {
  let anyPlaying = audioElements.some(a => a && !a.paused);
  let targetEnergy = 0;

  if (anyPlaying && analyser && freqData && audioCtx && audioCtx.state === 'running') {
    analyser.getByteFrequencyData(freqData);
    let sum = 0;
    let bins = min(24, freqData.length);
    for (let i = 0; i < bins; i++) {
      sum += freqData[i];
    }
    targetEnergy = sum / (bins * 255);
  } else if (anyPlaying) {
    targetEnergy = 0.25 + 0.15 * sin(frameCount * 0.14);
  }

  audioEnergy = lerp(audioEnergy, constrain(targetEnergy, 0, 1), 0.16);
}

function calculateAdaptiveStage() {
  let margin = constrain(min(width, height) * 0.04, 24, 48);
  stageX = margin;
  stageY = margin;
  stageW = max(200, width - margin * 2);
  stageH = max(200, height - margin * 2);

  positionBalanceSlider();
  positionSpotifyPlayer();
}

function createIntroUI() {
  introOverlay = createDiv('');
  introOverlay.style('position', 'fixed');
  introOverlay.style('inset', '0');
  introOverlay.style('display', 'flex');
  introOverlay.style('flex-direction', 'column');
  introOverlay.style('align-items', 'center');
  introOverlay.style('justify-content', 'center');
  introOverlay.style('z-index', '20');
  introOverlay.style('background', 'radial-gradient(circle, rgba(20,22,26,0.22) 0%, rgba(10,11,14,0.72) 100%)');
  introOverlay.style('transition', 'opacity 0.8s ease');

  let artistTag = createDiv('IMPALA');
  artistTag.parent(introOverlay);
  artistTag.style('font-family', 'monospace');
  artistTag.style('letter-spacing', '0.55em');
  artistTag.style('font-size', '14px');
  artistTag.style('color', 'rgba(235,235,235,0.82)');
  artistTag.style('margin-bottom', '12px');

  let titleEl = createDiv('DENGE');
  titleEl.parent(introOverlay);
  titleEl.style('font-family', 'Impact, "Arial Black", sans-serif');
  titleEl.style('font-weight', '900');
  titleEl.style('font-size', 'clamp(72px, 14vw, 190px)');
  titleEl.style('letter-spacing', '0.14em');
  titleEl.style('line-height', '0.95');
  titleEl.style('color', 'rgba(245, 245, 245, 0.24)');
  titleEl.style('user-select', 'none');

  startBtn = createButton('DENEYİMİ BAŞLAT');
  startBtn.parent(introOverlay);
  startBtn.style('margin-top', '28px');
  startBtn.style('padding', '10px 24px');
  startBtn.style('background', 'rgba(22, 24, 29, 0.85)');
  startBtn.style('color', '#EAEAEA');
  startBtn.style('border', '1px solid rgba(255,255,255,0.38)');
  startBtn.style('font-family', 'monospace');
  startBtn.style('font-size', '12px');
  startBtn.style('letter-spacing', '0.25em');
  startBtn.style('cursor', 'pointer');

  startBtn.mousePressed(() => {
    started = true;
    targetZoom = 1.15;
    initAtmosphericAmbience();
    introOverlay.style('opacity', '0');
    setTimeout(() => {
      introOverlay.hide();
      balanceWrap.style('display', 'flex');
      requestAnimationFrame(() => balanceWrap.style('opacity', '1'));
    }, 650);
  });
}

function createBalanceSliderUI() {
  balanceWrap = createDiv('');
  balanceWrap.style('position', 'fixed');
  balanceWrap.style('display', 'none');
  balanceWrap.style('opacity', '0');
  balanceWrap.style('flex-direction', 'column');
  balanceWrap.style('gap', '8px');
  balanceWrap.style('padding', '12px 16px');
  balanceWrap.style('background', 'rgba(18, 20, 24, 0.84)');
  balanceWrap.style('border', '1px solid rgba(255, 255, 255, 0.16)');
  balanceWrap.style('border-radius', '10px');
  balanceWrap.style('backdrop-filter', 'blur(8px)');
  balanceWrap.style('z-index', '16');
  balanceWrap.style('transition', 'opacity 0.5s ease');
  balanceWrap.style('font-family', 'monospace');

  balanceHintEl = createDiv('DENGE NOKTASINI ARA');
  balanceHintEl.parent(balanceWrap);
  balanceHintEl.style('text-align', 'center');
  balanceHintEl.style('font-size', '10px');
  balanceHintEl.style('letter-spacing', '0.18em');
  balanceHintEl.style('color', 'rgba(235, 237, 240, 0.78)');

  balanceSlider = createSlider(0, 100, initialSliderPos, 1);
  balanceSlider.parent(balanceWrap);
  balanceSlider.style('width', '100%');
  balanceSlider.style('accent-color', '#1ED760');
  balanceSlider.style('cursor', 'pointer');

  positionBalanceSlider();
}

function updateBalancePuzzle() {
  if (!started || isEquilibrium || !balanceSlider) return;

  let curPos = Number(balanceSlider.value());
  let diff = abs(curPos - targetBalancePos);
  let proximity = constrain(1 - diff / 45, 0, 1);
  let targetConvergence = proximity * proximity;

  balanceValue = lerp(balanceValue, targetConvergence, 0.14);

  if (diff <= balanceTolerance) {
    equilibriumHold = min(1, equilibriumHold + 0.04);
    balanceHintEl.style('color', '#1ED760');
    balanceHintEl.html('DENGE YAKALANIYOR...');

    if (equilibriumHold >= 1) {
      isEquilibrium = true;
      balanceValue = 1;
      targetZoom = 1.24;
      balanceHintEl.html('DENGE SAĞLANDI');
      setTimeout(() => {
        balanceWrap.style('opacity', '0');
        setTimeout(() => balanceWrap.hide(), 450);
      }, 350);
    }
  } else {
    equilibriumHold = max(0, equilibriumHold - 0.03);
    balanceHintEl.style('color', 'rgba(235, 237, 240, 0.78)');
    balanceHintEl.html('DENGE NOKTASINI ARA');
  }
}

function positionBalanceSlider() {
  if (!balanceWrap) return;
  let sliderW = min(340, stageW - 36);
  balanceWrap.style('width', `${sliderW}px`);
  balanceWrap.style('left', `${stageX + (stageW - sliderW) / 2}px`);
  balanceWrap.style('top', `${stageY + stageH - 84}px`);
}

function createSpotifyPlayerUI() {
  playerBox = createDiv('');
  playerBox.style('position', 'fixed');
  playerBox.style('background', 'rgba(22, 24, 28, 0.94)');
  playerBox.style('border', '1px solid rgba(255, 255, 255, 0.16)');
  playerBox.style('border-radius', '10px');
  playerBox.style('padding', '12px 14px');
  playerBox.style('display', 'none');
  playerBox.style('flex-direction', 'column');
  playerBox.style('gap', '10px');
  playerBox.style('z-index', '15');
  playerBox.style('box-shadow', '0 12px 32px rgba(0,0,0,0.65)');
  playerBox.style('backdrop-filter', 'blur(10px)');
  playerBox.style('font-family', '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');

  let topRow = createDiv('');
  topRow.parent(playerBox);
  topRow.style('display', 'flex');
  topRow.style('align-items', 'center');
  topRow.style('justify-content', 'space-between');
  topRow.style('gap', '10px');

  let leftInfo = createDiv('');
  leftInfo.parent(topRow);
  leftInfo.style('display', 'flex');
  leftInfo.style('align-items', 'center');
  leftInfo.style('gap', '10px');

  let coverThumb = createDiv('D');
  coverThumb.parent(leftInfo);
  coverThumb.style('width', '38px');
  coverThumb.style('height', '38px');
  coverThumb.style('border-radius', '4px');
  coverThumb.style('background', 'linear-gradient(135deg, #2b2e33, #111215)');
  coverThumb.style('border', '1px solid rgba(255,255,255,0.18)');
  coverThumb.style('display', 'flex');
  coverThumb.style('align-items', 'center');
  coverThumb.style('justify-content', 'center');
  coverThumb.style('font-family', 'Impact, sans-serif');
  coverThumb.style('font-size', '18px');
  coverThumb.style('color', '#EAEAEA');

  let textCol = createDiv('');
  textCol.parent(leftInfo);
  textCol.style('display', 'flex');
  textCol.style('flex-direction', 'column');

  playerTitleEl = createDiv('ŞARKI 1');
  playerTitleEl.parent(textCol);
  playerTitleEl.style('color', '#FFFFFF');
  playerTitleEl.style('font-size', '13px');
  playerTitleEl.style('font-weight', '600');

  playerSubEl = createDiv('Impala • DENGE');
  playerSubEl.parent(textCol);
  playerSubEl.style('color', '#A7A7A7');
  playerSubEl.style('font-size', '11px');

  playPauseBtn = createButton('▶');
  playPauseBtn.parent(topRow);
  playPauseBtn.style('width', '34px');
  playPauseBtn.style('height', '34px');
  playPauseBtn.style('border-radius', '50%');
  playPauseBtn.style('border', 'none');
  playPauseBtn.style('background', '#1ED760');
  playPauseBtn.style('color', '#000000');
  playPauseBtn.style('font-size', '12px');
  playPauseBtn.style('font-weight', 'bold');
  playPauseBtn.style('cursor', 'pointer');
  playPauseBtn.style('display', 'flex');
  playPauseBtn.style('align-items', 'center');
  playPauseBtn.style('justify-content', 'center');

  playPauseBtn.mousePressed(togglePlayPause);

  let bottomRow = createDiv('');
  bottomRow.parent(playerBox);
  bottomRow.style('display', 'flex');
  bottomRow.style('align-items', 'center');
  bottomRow.style('gap', '8px');

  progressBarBg = createDiv('');
  progressBarBg.parent(bottomRow);
  progressBarBg.style('flex', '1');
  progressBarBg.style('height', '4px');
  progressBarBg.style('background', 'rgba(255,255,255,0.2)');
  progressBarBg.style('border-radius', '2px');
  progressBarBg.style('cursor', 'pointer');
  progressBarBg.style('overflow', 'hidden');

  progressFill = createDiv('');
  progressFill.parent(progressBarBg);
  progressFill.style('width', '0%');
  progressFill.style('height', '100%');
  progressFill.style('background', '#1ED760');
  progressFill.style('border-radius', '2px');

  progressBarBg.mousePressed((e) => {
    if (!activeTrack) return;
    let aud = audioElements[activeTrack.id - 1];
    if (aud && aud.duration) {
      let bounds = progressBarBg.elt.getBoundingClientRect();
      let ratio = constrain((e.clientX - bounds.left) / bounds.width, 0, 1);
      aud.currentTime = ratio * aud.duration;
    }
  });

  timeLabel = createDiv('0:00');
  timeLabel.parent(bottomRow);
  timeLabel.style('color', '#A7A7A7');
  timeLabel.style('font-size', '10px');
  timeLabel.style('font-variant-numeric', 'tabular-nums');
  timeLabel.style('min-width', '30px');
  timeLabel.style('text-align', 'right');

  positionSpotifyPlayer();
}

function positionSpotifyPlayer() {
  if (!playerBox) return;
  let boxW = min(310, stageW - 36);
  playerBox.style('width', `${boxW}px`);
  let leftPos = stageW < 520
    ? stageX + (stageW - boxW) / 2
    : stageX + stageW - boxW - 20;
  playerBox.style('left', `${leftPos}px`);
  playerBox.style('top', `${stageY + stageH - 102}px`);
}

function updateSpotifyPlayer() {
  if (!activeTrack) return;
  let aud = audioElements[activeTrack.id - 1];
  if (aud) {
    let dur = aud.duration || 1;
    let cur = aud.currentTime || 0;
    let pct = constrain((cur / dur) * 100, 0, 100);
    progressFill.style('width', pct + '%');
    timeLabel.html(formatTime(cur));
    playPauseBtn.html(!aud.paused ? '❚❚' : '▶');
  }
}

function formatTime(sec) {
  let m = floor(sec / 60);
  let s = floor(sec % 60);
  return `${m}:${s < 10 ? '0' + s : s}`;
}

function togglePlayPause() {
  if (!activeTrack) return;
  let aud = audioElements[activeTrack.id - 1];
  if (!aud) return;

  for (let i = 0; i < audioElements.length; i++) {
    if (i !== activeTrack.id - 1 && audioElements[i] && !audioElements[i].paused) {
      audioElements[i].pause();
      audioElements[i].currentTime = 0;
    }
  }

  if (!aud.paused) {
    aud.pause();
    fadeAmbienceForSong(false);
  } else {
    setupAudioAnalyser(aud);
    fadeAmbienceForSong(true);
    aud.play().catch(err => {
      console.error('Oynatma hatası:', err);
      fadeAmbienceForSong(false);
    });
  }
}

function project3D(px, py, pz, radius, yCenterShift) {
  let x = px * radius;
  let y = py * radius;
  let z = pz * radius;

  let x1 = x * cosRotY + z * sinRotY;
  let z1 = -x * sinRotY + z * cosRotY;
  let y2 = y * cosRotX - z1 * sinRotX;
  let z2 = y * sinRotX + z1 * cosRotX;

  let fov = 560;
  let perspScale = fov / (fov - z2);

  return {
    sx: width * 0.5 + x1 * perspScale,
    sy: height * 0.5 + yCenterShift + y2 * perspScale,
    sz: z2,
    scale: perspScale
  };
}

function draw() {
  updateAudioEnergy();
  updateBalancePuzzle();
  drawStudioBackground();

  currentZoom = lerp(currentZoom, targetZoom, 0.08);
  let smoothBalance = balanceValue * balanceValue * (3 - 2 * balanceValue);
  let chaosFactor = 1 - smoothBalance;
  let flatnessFactor = constrain((smoothBalance - 0.35) / 0.65, 0, 1);

  let prevRotX = rotX;
  let prevRotY = rotY;

  if (!isDragging) {
    rotX += velX;
    rotY += velY;
    velX *= 0.93;
    velY *= 0.93;
    if (!focusedTrack) {
      let baseSpin = started ? (0.0025 + chaosFactor * 0.0045 + audioEnergy * 0.004) : 0.0055;
      rotY += baseSpin;
      if (chaosFactor > 0.05) {
        rotX += sin(frameCount * 0.012) * 0.0018 * chaosFactor * (1 - flatnessFactor * 0.65);
      }
      if (isEquilibrium) {
        rotX = lerp(rotX, 0.14, 0.02);
      }
    }
  }

  let dRotY = rotY - prevRotY;
  let dRotX = rotX - prevRotX;
  let spinSpeed = sqrt(dRotY * dRotY + dRotX * dRotX);
  updateAtmosphericAmbience(smoothBalance, spinSpeed);
  updateSpotifyPlayer();

  cosRotX = cos(rotX);
  sinRotX = sin(rotX);
  cosRotY = cos(rotY);
  sinRotY = sin(rotY);

  let baseDim = min(stageH, stageW * 0.72);
  let modelRadius = baseDim * 0.36 * currentZoom * (1 + audioEnergy * 0.045);
  let yCenterShift = lerp(0, stageH * 0.055, smoothBalance);
  let t = frameCount * 0.025;
  let lensRadiusSq = lensRadius * lensRadius;
  let invDepthRange = 1 / (modelRadius * 2.8);

  let ctx = drawingContext;
  ctx.save();
  ctx.beginPath();
  ctx.rect(stageX, stageY, stageW, stageH);
  ctx.clip();

  // 1. KAOTİK KÜRE BULUTUNDAN CALTROP FORMUNA GEÇİŞ + DÜZLEŞME + BÜYÜTEÇ + SES TEPKİSİ
  noStroke();
  for (let i = 0; i < particles.length; i++) {
    let p = particles[i];
    let swirlAngle = t * p.orbitSpeed * chaosFactor;
    let cSw = cos(swirlAngle);
    let sSw = sin(swirlAngle);
    let swX = p.cx * cSw - p.cz * sSw;
    let swZ = p.cx * sSw + p.cz * cSw;
    let swY = p.cy * (1 - flatnessFactor * 0.72) + sin(t * 1.4 + p.phase) * 0.14 * chaosFactor * (1 - flatnessFactor * 0.8);

    let drift = sin(t + p.phase) * (0.007 + chaosFactor * 0.022 + audioEnergy * 0.016);
    let yFlattenScale = 1 - flatnessFactor * 0.22;

    let px = swX + (p.bx - swX) * smoothBalance + drift;
    let py = (swY + (p.by - swY) * smoothBalance - drift) * yFlattenScale;
    let pz = swZ + (p.bz - swZ) * smoothBalance + drift;

    let proj = project3D(px, py, pz, modelRadius, yCenterShift);

    let sx = proj.sx;
    let sy = proj.sy;
    let pSize = p.size * proj.scale * (1 + chaosFactor * 0.25 + audioEnergy * 0.35);
    let depthNorm = constrain((proj.sz + modelRadius * 1.4) * invDepthRange, 0, 1);
    let pAlpha = p.alpha * (0.3 + 0.7 * depthNorm);

    if (started && isEquilibrium) {
      let dx = sx - mouseX;
      let dy = sy - mouseY;
      let dSq = dx * dx + dy * dy;
      if (dSq < lensRadiusSq) {
        let d = sqrt(dSq);
        let lensFactor = 1 - d / lensRadius;
        let boost = lensFactor * lensFactor;
        sx += dx * boost * 0.45;
        sy += dy * boost * 0.45;
        pSize *= (1 + boost * 1.2);
        pAlpha = min(255, pAlpha + boost * 80);
      }
    }

    fill(238, 241, 245, pAlpha);
    circle(sx, sy, pSize);
  }

  // 2. HEDEF YAKALAMA VE ŞARKI KEŞFİ (YALNIZCA DENGEYE ULAŞINCA AKTİF OLUR)
  let candidateTrack = null;
  let trackAnchors = tracks.map(trk => {
    let anchor = project3D(trk.x, trk.y, trk.z, modelRadius, yCenterShift);
    let distToLens = (started && isEquilibrium) ? dist(mouseX, mouseY, anchor.sx, anchor.sy) : 999;
    let isFront = anchor.sz > -modelRadius * 0.12;
    let inTarget = started && isEquilibrium && !isDragging && isFront && distToLens < lensRadius * 0.85;

    if (inTarget) {
      candidateTrack = trk;
    }
    return { track: trk, anchor: anchor, isFront: isFront };
  });

  if (candidateTrack) {
    focusedTrack = candidateTrack;
    lastFocusedTrack = candidateTrack;
    discoverProgress = min(1, discoverProgress + 0.045);
    if (discoverProgress >= 1 && (!activeTrack || activeTrack.id !== focusedTrack.id)) {
      prepareTrackInPlayer(focusedTrack);
    }
  } else {
    focusedTrack = null;
    discoverProgress = max(0, discoverProgress - 0.025);
    if (discoverProgress <= 0) {
      lastFocusedTrack = null;
    }
  }

  let displayTrack = focusedTrack || (discoverProgress > 0 ? lastFocusedTrack : null);

  if (smoothBalance > 0.65) {
    let equilibriumFade = map(smoothBalance, 0.65, 1.0, 0, 1);

    for (let i = 0; i < wordParticles.length; i++) {
      let wp = wordParticles[i];
      let info = trackAnchors.find(a => a.track.id === wp.track.id);
      if (!info || !info.isFront) continue;

      let isCurrentFocus = displayTrack && displayTrack.id === wp.track.id;
      let rawProg = isCurrentFocus ? discoverProgress : 0;

      let reveal = constrain(map(rawProg, 0.55, 1.0, 0, 1), 0, 1);
      let smoothReveal = reveal * reveal * (3 - 2 * reveal);

      let swayX = sin(t * 1.5 + wp.phase) * (1 - smoothReveal) * 11;
      let swayY = cos(t * 1.5 + wp.phase) * (1 - smoothReveal) * 11;

      let targetX = info.anchor.sx + lerp(wp.scatterX, wp.ox * currentZoom, smoothReveal) + swayX;
      let targetY = info.anchor.sy + lerp(wp.scatterY, wp.oy * currentZoom, smoothReveal) + swayY;

      let isSelected = activeTrack && activeTrack.id === wp.track.id;
      let trackTint = wp.track.tint;
      let pulse = 0.72 + 0.28 * sin(t * 2.2 + wp.phase);

      let rCol = lerp(trackTint[0], isSelected ? 30 : 255, smoothReveal);
      let gCol = lerp(trackTint[1], isSelected ? 215 : 255, smoothReveal);
      let bCol = lerp(trackTint[2], isSelected ? 96 : 255, smoothReveal);
      let aCol = lerp(135 * pulse, 255, smoothReveal) * equilibriumFade;

      fill(rCol, gCol, bCol, aCol);
      circle(targetX, targetY, lerp(wp.size * 0.85, 2.2, smoothReveal));
    }
  }

  ctx.restore();

  // 3. BÜYÜTEÇ MERCEĞİ VE HUD
  drawMagnifierAndHUD(displayTrack);
}

function drawStudioBackground() {
  let ctx = drawingContext;
  let bgBoost = audioEnergy * 18;
  let grad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    min(stageW, stageH) * 0.05,
    width * 0.5,
    height * 0.5,
    max(stageW, stageH) * 0.72
  );
  grad.addColorStop(0, `rgb(${50 + bgBoost}, ${53 + bgBoost}, ${59 + bgBoost})`);
  grad.addColorStop(0.55, '#1d1f23');
  grad.addColorStop(1, '#101114');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

function drawMagnifierAndHUD(displayTrack) {
  noFill();
  stroke(255, 255, 255, 38);
  strokeWeight(1);
  rect(stageX, stageY, stageW, stageH);

  fill(230, 232, 236, 175);
  noStroke();
  textFont('monospace');
  textSize(stageW < 560 ? 10 : 11);
  textAlign(LEFT, TOP);
  text('IMPALA // ALBÜM: DENGE', stageX + 16, stageY + 14);

  if (stageW >= 540) {
    textAlign(RIGHT, TOP);
    let rightInfo = '';
    if (!started) {
      rightInfo = 'BEKLEMEDE';
    } else if (!isEquilibrium) {
      rightInfo = 'SÜRGÜYLE DENGE NOKTASINI BUL  |  SÜRÜKLE: DÖNDÜR';
    } else if (displayTrack && discoverProgress >= 1) {
      rightInfo = `KEŞFEDİLDİ: ${displayTrack.title} (ALTTAN PLAY'E BAS)`;
    } else {
      rightInfo = 'CALTROP PARÇACIKLARINDAKİ RENKLİ İZLERİ TARA  |  SÜRÜKLE: DÖNDÜR';
    }
    text(rightInfo, stageX + stageW - 16, stageY + 14);
  }

  if (!started || !isEquilibrium) {
    cursor(ARROW);
    return;
  }

  noCursor();
  let activeLensRadius = lensRadius + audioEnergy * 6;

  push();
  noFill();
  stroke(255, 255, 255, displayTrack ? 190 : 75);
  strokeWeight(1.1);
  circle(mouseX, mouseY, activeLensRadius * 2);

  fill(255, 255, 255, 130);
  noStroke();
  circle(mouseX, mouseY, 2.2);

  if (displayTrack && discoverProgress > 0) {
    noFill();
    stroke(30, 215, 96, 235);
    strokeWeight(2);
    arc(
      mouseX,
      mouseY,
      activeLensRadius * 2 + 6,
      activeLensRadius * 2 + 6,
      -HALF_PI,
      -HALF_PI + TWO_PI * discoverProgress
    );

    if (discoverProgress >= 1) {
      noStroke();
      fill(30, 215, 96, 235);
      textSize(10);
      textAlign(CENTER, TOP);
      text(`${displayTrack.code} // ${displayTrack.title}`, mouseX, mouseY + activeLensRadius + 8);
    }
  }
  pop();
}

function mouseWheel(event) {
  if (!started) return;
  targetZoom -= event.delta * 0.0008;
  targetZoom = constrain(targetZoom, 0.70, 2.20);
  return false;
}

function mousePressed() {
  if (!started) return;
  if (!isEquilibrium && mouseY > stageY + stageH - 105) return;
  isDragging = true;
  dragDist = 0;
  prevX = mouseX;
  prevY = mouseY;
}

function mouseDragged() {
  if (!started || !isDragging) return;
  let dx = mouseX - prevX;
  let dy = mouseY - prevY;
  dragDist += abs(dx) + abs(dy);

  velY = dx * 0.008;
  velX = -dy * 0.008;

  rotY += velY;
  rotX += velX;
  prevX = mouseX;
  prevY = mouseY;
}

function mouseReleased() {
  if (!started) return;
  isDragging = false;
}

function prepareTrackInPlayer(track) {
  if (!activeTrack || activeTrack.id !== track.id) {
    for (let aud of audioElements) {
      if (aud) {
        aud.pause();
        aud.currentTime = 0;
      }
    }
  }

  activeTrack = track;

  playerBox.style('display', 'flex');
  playerTitleEl.html(track.title);
  playerSubEl.html('Impala • DENGE');

  let aud = audioElements[track.id - 1];
  if (aud && aud.paused) {
    playPauseBtn.html('▶');
  }
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  calculateAdaptiveStage();
}
