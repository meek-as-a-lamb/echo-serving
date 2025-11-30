// ===== GLOBAL STATE =====
let currentSource = null;
let loadedAudioUrl = null;
let audioContextStarted = false;
let animationFrameId = null;

// Effects (8 specified effects)
const effects = {
  autoFilter: null,
  autoPanner: null,
  feedbackDelay: null,
  frequencyShifter: null,
  pingPongDelay: null,
  pitchShift: null,
  tremolo: null,
  vibrato: null
};

// Components
const components = {
  filter: null,
  compressor: null,
  analyser: null,
  lfoFilter: null,
  lfoVolume: null,
  lfoPanner: null,
  panner: null,
  volume: null
};

// ===== AUDIO CONTEXT INITIALIZATION =====
async function initAudioContext() {
  if (!audioContextStarted) {
    await Tone.start();
    console.log('Audio context started');
    audioContextStarted = true;
    updateStatus('Audio context started');
  }
}

// ===== UI HELPERS =====
function updateStatus(message) {
  document.getElementById('status').textContent = message;
}

function updateUrlDisplay(url) {
  const display = document.getElementById('urlDisplay');
  if (url) {
    display.textContent = String(url).substring(0, 80) + '...';
  } else {
    display.textContent = '(none)';
  }
}

// ===== AUDIO SOURCE SEARCH =====
document.getElementById('searchFreesound').addEventListener('click', async () => {
  const keyword = document.getElementById('keyword').value.trim();
  if (!keyword) {
    alert('Please enter a keyword');
    return;
  }

  updateStatus('Searching Freesound...');
  try {
    const url = await searchFreesound(keyword);
    if (url) {
      loadedAudioUrl = url;
      updateUrlDisplay(url);
      updateStatus('✓ Audio loaded from Freesound');

      // Auto-load into Player if player is selected
      const sourceType = document.querySelector('input[name="sourceType"]:checked').value;
      if (sourceType === 'player' || sourceType === 'grain') {
        await switchSourceType(sourceType);
      }
    }
  } catch (err) {
    updateStatus('✗ Freesound search failed');
    console.error(err);
  }
});

document.getElementById('searchIA').addEventListener('click', async () => {
  const keyword = document.getElementById('keyword').value.trim();
  if (!keyword) {
    alert('Please enter a keyword');
    return;
  }

  updateStatus('Searching Internet Archive...');
  try {
    const url = await searchInternetArchive(keyword);
    if (url) {
      loadedAudioUrl = url;
      updateUrlDisplay(url);
      updateStatus('✓ Audio loaded from Internet Archive');

      const sourceType = document.querySelector('input[name="sourceType"]:checked').value;
      if (sourceType === 'player' || sourceType === 'grain') {
        await switchSourceType(sourceType);
      }
    }
  } catch (err) {
    updateStatus('✗ Internet Archive search failed');
    console.error(err);
  }
});

document.getElementById('searchAlternating').addEventListener('click', async () => {
  const keyword = document.getElementById('keyword').value.trim();
  if (!keyword) {
    alert('Please enter a keyword');
    return;
  }

  updateStatus('Searching (alternating)...');
  try {
    const url = await searchAlternating(keyword);
    if (url) {
      loadedAudioUrl = url;
      updateUrlDisplay(url);
      updateStatus('✓ Audio loaded');

      const sourceType = document.querySelector('input[name="sourceType"]:checked').value;
      if (sourceType === 'player' || sourceType === 'grain') {
        await switchSourceType(sourceType);
      }
    }
  } catch (err) {
    updateStatus('✗ Search failed');
    console.error(err);
  }
});

// ===== SOURCE TYPE SWITCHING =====
async function switchSourceType(type) {
  await initAudioContext();

  // Dispose old source
  if (currentSource) {
    try {
      currentSource.stop();
      currentSource.disconnect();
      currentSource.dispose();
    } catch (e) {
      console.log('Error disposing source:', e);
    }
    currentSource = null;
  }

  // Hide all control sections
  document.getElementById('grainControls').style.display = 'none';
  document.getElementById('oscControls').style.display = 'none';
  document.getElementById('noiseControls').style.display = 'none';

  try {
    switch (type) {
      case 'player':
        if (!loadedAudioUrl) {
          updateStatus('Please search for audio first');
          return;
        }
        currentSource = new Tone.Player(loadedAudioUrl);
        currentSource.loop = true;
        updateStatus('Player ready');
        break;

      case 'grain':
        if (!loadedAudioUrl) {
          updateStatus('Please search for audio first');
          return;
        }
        document.getElementById('grainControls').style.display = 'block';
        currentSource = new Tone.GrainPlayer(loadedAudioUrl);
        currentSource.loop = true;
        updateGrainParams();
        updateStatus('GrainPlayer ready');
        break;

      case 'oscillator':
        document.getElementById('oscControls').style.display = 'block';
        const oscType = document.getElementById('oscType').value;
        const waveform = document.getElementById('oscWaveform').value;
        const freq = parseFloat(document.getElementById('oscFreq').value);

        if (oscType === 'omni') {
          currentSource = new Tone.OmniOscillator(freq, waveform);
        } else if (oscType === 'fm') {
          currentSource = new Tone.FMOscillator(freq, waveform);
        } else if (oscType === 'am') {
          currentSource = new Tone.AMOscillator(freq, waveform);
        } else {
          currentSource = new Tone.Oscillator(freq, waveform);
        }
        updateStatus('Oscillator ready');
        break;

      case 'noise':
        document.getElementById('noiseControls').style.display = 'block';
        const noiseType = document.getElementById('noiseType').value;
        currentSource = new Tone.Noise(noiseType);
        updateStatus('Noise ready');
        break;

      case 'microphone':
        currentSource = new Tone.UserMedia();
        await currentSource.open();
        updateStatus('Microphone ready');
        break;
    }

    // Connect to effects chain
    if (currentSource) {
      buildEffectsChain();
    }
  } catch (err) {
    updateStatus('Error creating source: ' + err.message);
    console.error(err);
  }
}

// Source type radio buttons
document.querySelectorAll('input[name="sourceType"]').forEach(radio => {
  radio.addEventListener('change', (e) => {
    switchSourceType(e.target.value);
  });
});

// ===== GRANULAR CONTROLS =====
function updateGrainParams() {
  if (!currentSource || !currentSource.grainSize) return;

  currentSource.grainSize = parseFloat(document.getElementById('grainSize').value);
  currentSource.overlap = parseFloat(document.getElementById('overlap').value);
  currentSource.drift = parseFloat(document.getElementById('drift').value);
  currentSource.playbackRate = parseFloat(document.getElementById('playbackRate').value);
  currentSource.reverse = document.getElementById('grainReverse').checked;
  currentSource.loop = document.getElementById('grainLoop').checked;
}

document.getElementById('grainSize').addEventListener('input', updateGrainParams);
document.getElementById('overlap').addEventListener('input', updateGrainParams);
document.getElementById('drift').addEventListener('input', updateGrainParams);
document.getElementById('playbackRate').addEventListener('input', updateGrainParams);
document.getElementById('grainReverse').addEventListener('change', updateGrainParams);
document.getElementById('grainLoop').addEventListener('change', updateGrainParams);

// ===== OSCILLATOR CONTROLS =====
document.getElementById('oscType').addEventListener('change', () => {
  const sourceType = document.querySelector('input[name="sourceType"]:checked').value;
  if (sourceType === 'oscillator') {
    switchSourceType('oscillator');
  }
});

document.getElementById('oscWaveform').addEventListener('change', () => {
  if (currentSource && currentSource.type) {
    currentSource.type = document.getElementById('oscWaveform').value;
  }
});

document.getElementById('oscFreq').addEventListener('change', () => {
  if (currentSource && currentSource.frequency) {
    currentSource.frequency.value = parseFloat(document.getElementById('oscFreq').value);
  }
});

// ===== NOISE CONTROLS =====
document.getElementById('noiseType').addEventListener('change', () => {
  const sourceType = document.querySelector('input[name="sourceType"]:checked').value;
  if (sourceType === 'noise') {
    switchSourceType('noise');
  }
});

// ===== EFFECTS CHAIN =====
function initializeEffects() {
  // Create all effects if not already created
  if (!effects.autoFilter) {
    const rawFreq = parseFloat(document.getElementById('autoFilter-freq').value);
    const rawDepth = parseFloat(document.getElementById('autoFilter-depth').value);
    const safeDepth = Math.min(1, Math.max(0, isNaN(rawDepth) ? 0.5 : rawDepth));
    effects.autoFilter = new Tone.AutoFilter({
      frequency: isNaN(rawFreq) ? 2 : rawFreq,
      depth: safeDepth
    });
  }

  if (!effects.autoPanner) {
    effects.autoPanner = new Tone.AutoPanner(4);
  }

  if (!effects.feedbackDelay) {
    const rawTime = parseFloat(document.getElementById('feedbackDelay-time').value);
    const safeTime = Math.min(1, Math.max(0, isNaN(rawTime) ? 0.25 : rawTime));
    effects.feedbackDelay = new Tone.FeedbackDelay({
      delayTime: safeTime,
      feedback: 0.3
    });
  }

  if (!effects.frequencyShifter) {
    effects.frequencyShifter = new Tone.FrequencyShifter(100);
  }

  if (!effects.pingPongDelay) {
    effects.pingPongDelay = new Tone.PingPongDelay(0.25, 0.3);
  }

  if (!effects.pitchShift) {
    effects.pitchShift = new Tone.PitchShift({
      pitch: parseFloat(document.getElementById('pitchShift-pitch').value) || 0
    });
  }

  if (!effects.tremolo) {
    effects.tremolo = new Tone.Tremolo(9, 0.75);
  }

  if (!effects.vibrato) {
    effects.vibrato = new Tone.Vibrato(5, 0.1);
  }
}

function initializeComponents() {
  if (!components.filter) {
    components.filter = new Tone.Filter({
      frequency: parseFloat(document.getElementById('filter-freq').value) || 1000,
      type: 'lowpass'
    });
  }

  if (!components.compressor) {
    components.compressor = new Tone.Compressor(-30, 3);
  }

  if (!components.analyser) {
    components.analyser = new Tone.Analyser('waveform', 256);
  }

  if (!components.volume) {
    components.volume = new Tone.Volume(0);
  }

  if (!components.panner) {
    components.panner = new Tone.Panner(0);
  }
}

function buildEffectsChain() {
  if (!currentSource) return;

  initializeEffects();
  initializeComponents();

  // Disconnect everything
  currentSource.disconnect();
  Object.values(effects).forEach(effect => {
    if (effect) effect.disconnect();
  });
  Object.values(components).forEach(comp => {
    if (comp) comp.disconnect();
  });

  let chain = currentSource;

  // Add filter if enabled
  if (document.getElementById('comp-filter').checked) {
    chain.connect(components.filter);
    chain = components.filter;
  }

  // Add compressor if enabled
  if (document.getElementById('comp-compressor').checked) {
    chain.connect(components.compressor);
    chain = components.compressor;
  }

  // Build effects chain (in order)
  if (document.getElementById('effect-autoFilter').checked) {
    chain.connect(effects.autoFilter);
    chain = effects.autoFilter;
    effects.autoFilter.start();
  }

  if (document.getElementById('effect-autoPanner').checked) {
    chain.connect(effects.autoPanner);
    chain = effects.autoPanner;
    effects.autoPanner.start();
  }

  if (document.getElementById('effect-feedbackDelay').checked) {
    chain.connect(effects.feedbackDelay);
    chain = effects.feedbackDelay;
  }

  if (document.getElementById('effect-frequencyShifter').checked) {
    chain.connect(effects.frequencyShifter);
    chain = effects.frequencyShifter;
  }

  if (document.getElementById('effect-pingPongDelay').checked) {
    chain.connect(effects.pingPongDelay);
    chain = effects.pingPongDelay;
  }

  if (document.getElementById('effect-pitchShift').checked) {
    chain.connect(effects.pitchShift);
    chain = effects.pitchShift;
  }

  if (document.getElementById('effect-tremolo').checked) {
    chain.connect(effects.tremolo);
    chain = effects.tremolo;
    effects.tremolo.start();
  }

  if (document.getElementById('effect-vibrato').checked) {
    chain.connect(effects.vibrato);
    chain = effects.vibrato;
  }

  // Connect to volume and panner
  chain.connect(components.volume);
  components.volume.connect(components.panner);
  components.panner.connect(components.analyser);
  components.analyser.toDestination();

  // Setup LFO modulation
  setupLFOModulation();
}

// Effect toggle listeners
document.querySelectorAll('[id^="effect-"]').forEach(checkbox => {
  checkbox.addEventListener('change', buildEffectsChain);
});

document.querySelectorAll('[id^="comp-"]').forEach(checkbox => {
  checkbox.addEventListener('change', buildEffectsChain);
});

// Effect parameter updates
document.getElementById('autoFilter-freq').addEventListener('change', () => {
  if (effects.autoFilter) {
    effects.autoFilter.frequency.value = parseFloat(document.getElementById('autoFilter-freq').value);
  }
});

document.getElementById('autoFilter-depth').addEventListener('change', () => {
  if (effects.autoFilter) {
    const raw = parseFloat(document.getElementById('autoFilter-depth').value);
    const safe = Math.min(1, Math.max(0, isNaN(raw) ? 0.5 : raw));
    effects.autoFilter.depth.value = safe;
    document.getElementById('autoFilter-depth').value = String(safe);
  }
});

document.getElementById('feedbackDelay-time').addEventListener('change', () => {
  if (effects.feedbackDelay) {
    const raw = parseFloat(document.getElementById('feedbackDelay-time').value);
    const safe = Math.min(1, Math.max(0, isNaN(raw) ? 0.25 : raw));
    effects.feedbackDelay.delayTime.value = safe;
    document.getElementById('feedbackDelay-time').value = String(safe);
  }
});

document.getElementById('pitchShift-pitch').addEventListener('change', () => {
  if (effects.pitchShift) {
    effects.pitchShift.pitch = parseFloat(document.getElementById('pitchShift-pitch').value);
  }
});

document.getElementById('filter-freq').addEventListener('change', () => {
  if (components.filter) {
    components.filter.frequency.value = parseFloat(document.getElementById('filter-freq').value);
  }
});

// ===== LFO MODULATION =====
function setupLFOModulation() {
  // Dispose old LFOs
  if (components.lfoFilter) components.lfoFilter.dispose();
  if (components.lfoVolume) components.lfoVolume.dispose();
  if (components.lfoPanner) components.lfoPanner.dispose();

  components.lfoFilter = null;
  components.lfoVolume = null;
  components.lfoPanner = null;

  // LFO → Filter
  if (document.getElementById('lfo-filter').checked && components.filter) {
    const rate = parseFloat(document.getElementById('lfo-filter-rate').value);
    const min = parseFloat(document.getElementById('lfo-filter-min').value);
    const max = parseFloat(document.getElementById('lfo-filter-max').value);

    components.lfoFilter = new Tone.LFO(rate, min, max);
    components.lfoFilter.connect(components.filter.frequency);
    components.lfoFilter.start();
  }

  // LFO → Volume
  if (document.getElementById('lfo-volume').checked) {
    const rate = parseFloat(document.getElementById('lfo-volume-rate').value);
    components.lfoVolume = new Tone.LFO(rate, -20, 0);
    components.lfoVolume.connect(components.volume.volume);
    components.lfoVolume.start();
  }

  // LFO → Panner
  if (document.getElementById('lfo-panner').checked) {
    const rate = parseFloat(document.getElementById('lfo-panner-rate').value);
    components.lfoPanner = new Tone.LFO(rate, -1, 1);
    components.lfoPanner.connect(components.panner.pan);
    components.lfoPanner.start();
  }
}

document.querySelectorAll('[id^="lfo-"]').forEach(checkbox => {
  checkbox.addEventListener('change', setupLFOModulation);
});

document.getElementById('lfo-filter-rate').addEventListener('change', setupLFOModulation);
document.getElementById('lfo-filter-min').addEventListener('change', setupLFOModulation);
document.getElementById('lfo-filter-max').addEventListener('change', setupLFOModulation);
document.getElementById('lfo-volume-rate').addEventListener('change', setupLFOModulation);
document.getElementById('lfo-panner-rate').addEventListener('change', setupLFOModulation);

// ===== WAVEFORM VISUALIZATION =====
function drawWaveform() {
  if (!components.analyser) return;

  const canvas = document.getElementById('waveformCanvas');
  const ctx = canvas.getContext('2d');
  const width = canvas.width;
  const height = canvas.height;

  const values = components.analyser.getValue();

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#0000EE';
  ctx.lineWidth = 2;
  ctx.beginPath();

  const sliceWidth = width / values.length;
  let x = 0;

  for (let i = 0; i < values.length; i++) {
    const v = (values[i] + 1) / 2; // Normalize to 0-1
    const y = v * height;

    if (i === 0) {
      ctx.moveTo(x, y);
    } else {
      ctx.lineTo(x, y);
    }

    x += sliceWidth;
  }

  ctx.stroke();

  animationFrameId = requestAnimationFrame(drawWaveform);
}

// ===== PLAYBACK CONTROLS =====
document.getElementById('play').addEventListener('click', async () => {
  await initAudioContext();

  if (!currentSource) {
    updateStatus('Please select a source type first');
    return;
  }

  try {
    currentSource.start();
    updateStatus('▶ Playing...');

    // Start visualization
    if (!animationFrameId) {
      drawWaveform();
    }
  } catch (err) {
    updateStatus('Error: ' + err.message);
    console.error(err);
  }
});

document.getElementById('stop').addEventListener('click', () => {
  if (currentSource) {
    try {
      currentSource.stop();
      updateStatus('■ Stopped');

      // Stop visualization
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
        animationFrameId = null;
      }
    } catch (err) {
      console.error(err);
    }
  }
});

// ===== RANDOMIZE ALL =====
document.getElementById('randomize').addEventListener('click', async () => {
  await initAudioContext();

  // Randomize keyword
  const keywords = ['ocean', 'drums', 'voice', 'wind', 'bells', 'rain', 'birds', 'city'];
  document.getElementById('keyword').value = keywords[Math.floor(Math.random() * keywords.length)];

  // Randomize source type
  const sourceTypes = ['player', 'grain', 'oscillator', 'noise'];
  const randomType = sourceTypes[Math.floor(Math.random() * sourceTypes.length)];
  document.querySelector(`input[name="sourceType"][value="${randomType}"]`).checked = true;

  // Randomize granular params
  document.getElementById('grainSize').value = (Math.random() * 0.4 + 0.1).toFixed(2);
  document.getElementById('overlap').value = (Math.random() * 0.15 + 0.05).toFixed(2);
  document.getElementById('drift').value = Math.random().toFixed(2);
  document.getElementById('playbackRate').value = (Math.random() * 1.5 + 0.5).toFixed(2);

  // Randomize oscillator params
  const oscTypes = ['omni', 'basic', 'fm', 'am'];
  document.getElementById('oscType').value = oscTypes[Math.floor(Math.random() * oscTypes.length)];
  const waveforms = ['sine', 'square', 'sawtooth', 'triangle'];
  document.getElementById('oscWaveform').value = waveforms[Math.floor(Math.random() * waveforms.length)];
  document.getElementById('oscFreq').value = Math.floor(Math.random() * 800 + 200);

  // Randomize noise type
  const noiseTypes = ['white', 'pink', 'brown'];
  document.getElementById('noiseType').value = noiseTypes[Math.floor(Math.random() * noiseTypes.length)];

  // Randomize effects (50% chance each)
  document.querySelectorAll('[id^="effect-"]').forEach(checkbox => {
    checkbox.checked = Math.random() > 0.5;
  });

  // Randomize components
  document.getElementById('comp-filter').checked = Math.random() > 0.5;
  document.getElementById('comp-compressor').checked = Math.random() > 0.5;

  // Randomize LFO
  document.getElementById('lfo-filter').checked = Math.random() > 0.5;
  document.getElementById('lfo-volume').checked = Math.random() > 0.5;
  document.getElementById('lfo-panner').checked = Math.random() > 0.5;

  // Apply changes
  await switchSourceType(randomType);

  updateStatus('🎲 Randomized!');
});

console.log('Tone.js Audio Processing Lab loaded. Ready!');
