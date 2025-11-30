// ========== Configuration ==========
const MAX_LAYERS = 5;
const FADE_IN_TIME = 2;
const FADE_OUT_TIME = 3;
const MAX_DURATION = 300; // 5 minutes
const FREESOUND_API_KEY = "qHHudpwOCrshCX8IbRZMeEWcxQe61bR2g8teV6zU";
const CORS_PROXY = 'https://api.codetabs.com/v1/proxy?quest=';

// ========== ASCII Art Pattern ==========
const ASCII_PATTERN = `               *    *
   *         '       *       .  *   '     .           * *
                                                               '
       *                *'          *          *        '
   .           *               |               /
               '.         |    |      '       |   '     *
                 \\*        \\   \\             /
       '          \\     '* |    |  *        |*                *  *
            *      \`.       \\   |     *     /    *      '
  .                  \\      |   \\          /               *
     *'  *     '      \\      \\   '.       |
        -._            \`                  /         *
  ' '      \`\`._   *                           '          .      '
   *           *\\*          * .   .      *
*  '        *    \`-._                       .         _..:='        *
             .  '      *       *    *   .       _.:--'
          *           .     .     *         .-'         *
   .               '             . '   *           *         .
  *       ___.-=--..-._     *                '               '
                                  *       *
                *        _.'  .'       \`.        '  *             *
     *              *_.-'   .'            \`.               *
                   .'                       \`._             *  '
   '       '                        .       .  \`.     .
       .                      *                  \`
               *        '             '                          .
     .                          *        .           *  *
             *        .                                    '`;

// ========== State Management ==========
let layers = new Map();
let lastUsedSource = 'internet-archive';
let isActive = false;
let isLoading = false;
let loadingCount = 0;
let asciiAnimationId = null;
let currentBrightLine = 0;
let floatingAsciiElements = new Map();

// ========== DOM Elements (initialized after DOM loads) ==========
let elements = {};

// ========== CORS Proxy Helper ==========

async function fetchAudioAsBlob(url, source) {
    try {
        // Try direct fetch first (both sources support CORS)
        const response = await fetch(url);
        if (response.ok) {
            const blob = await response.blob();
            return URL.createObjectURL(blob);
        }
    } catch (error) {
        console.log('Direct fetch failed, trying proxy...', error);
    }

    // Fallback to proxy
    try {
        const proxyUrl = CORS_PROXY + encodeURIComponent(url);
        const response = await fetch(proxyUrl);
        if (!response.ok) {
            throw new Error(`Proxy fetch failed: ${response.status}`);
        }
        const blob = await response.blob();
        return URL.createObjectURL(blob);
    } catch (error) {
        throw new Error(`Failed to fetch audio: ${error.message}`);
    }
}

// ========== API Search Functions ==========

async function searchFreesound(keyword) {
    try {
        const response = await fetch(
            `https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(keyword)}&filter=type:mp3&fields=id,name,previews&token=${FREESOUND_API_KEY}`
        );

        if (!response.ok) {
            throw new Error(`Freesound API error: ${response.status}`);
        }

        const data = await response.json();

        if (!data.results || data.results.length === 0) {
            return null;
        }

        const randomIndex = Math.floor(Math.random() * Math.min(data.results.length, 10));
        const sound = data.results[randomIndex];

        const audioUrl = sound.previews?.["preview-hq-mp3"] || sound.previews?.["preview-lq-mp3"];

        if (!audioUrl) {
            return null;
        }

        return {
            url: audioUrl,
            source: 'freesound',
            keyword: keyword,
            metadata: {
                name: sound.name,
                id: sound.id
            }
        };
    } catch (error) {
        console.error('Freesound search error:', error);
        return null;
    }
}

async function searchInternetArchive(keyword) {
    try {
        // Search with filters for public, CORS-friendly audio
        const searchResponse = await fetch(
            `https://archive.org/advancedsearch.php?q=${encodeURIComponent(keyword)}%20AND%20mediatype:audio%20AND%20collection:opensource_audio&fl=identifier&output=json&rows=20`
        );

        if (!searchResponse.ok) {
            throw new Error(`Internet Archive search error: ${searchResponse.status}`);
        }

        const searchData = await searchResponse.json();

        if (!searchData.response?.docs || searchData.response.docs.length === 0) {
            return null;
        }

        const randomDocs = searchData.response.docs
            .sort(() => Math.random() - 0.5)
            .slice(0, 3);

        const metadataPromises = randomDocs.map(async (doc) => {
            try {
                const metadataResponse = await fetch(
                    `https://archive.org/metadata/${doc.identifier}`
                );

                if (!metadataResponse.ok) return null;

                const metadata = await metadataResponse.json();

                // Only get files that are publicly accessible
                const mp3Files = metadata.files?.filter(file =>
                    file.name?.toLowerCase().endsWith('.mp3') &&
                    file.format === 'VBR MP3' &&
                    !file.private &&
                    file.source !== 'derivative'
                );

                if (!mp3Files || mp3Files.length === 0) return null;

                const randomFile = mp3Files[Math.floor(Math.random() * mp3Files.length)];

                return {
                    url: `https://archive.org/download/${doc.identifier}/${encodeURIComponent(randomFile.name)}`,
                    source: 'internet-archive',
                    keyword: keyword,
                    metadata: {
                        title: metadata.metadata?.title || doc.identifier,
                        identifier: doc.identifier
                    }
                };
            } catch (error) {
                return null;
            }
        });

        const results = await Promise.race([
            Promise.any(metadataPromises.filter(p => p !== null)),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 5000))
        ]);

        return results;
    } catch (error) {
        console.error('Internet Archive search error:', error);
        return null;
    }
}

async function searchAlternating(keyword) {
    const primarySource = lastUsedSource === 'freesound' ? 'internet-archive' : 'freesound';
    const secondarySource = lastUsedSource;

    lastUsedSource = primarySource;

    try {
        let result;

        if (primarySource === 'freesound') {
            result = await searchFreesound(keyword);
            if (!result) {
                result = await searchInternetArchive(keyword);
            }
        } else {
            result = await searchInternetArchive(keyword);
            if (!result) {
                result = await searchFreesound(keyword);
            }
        }

        return result;
    } catch (error) {
        console.error('Search error:', error);
        return null;
    }
}

// ========== Audio Engine ==========

async function initializeTone() {
    if (Tone.context.state !== 'running') {
        await Tone.start();
    }
}

async function addLayer(keyword) {
    const layerId = `${keyword}-${Date.now()}`;

    try {
        showLoading(true);

        // Create floating ASCII immediately when loading starts (animation begins)
        createFloatingAscii(layerId);

        const audioSource = await searchAlternating(keyword);

        if (!audioSource) {
            removeFloatingAscii(layerId);
            throw new Error(`No audio found for "${keyword}"`);
        }

        await initializeTone();

        const blobUrl = await fetchAudioAsBlob(audioSource.url, audioSource.source);
        const player = new Tone.Player(blobUrl).toDestination();
        const panner = new Tone.Panner(Math.random() * 2 - 1).toDestination();
        const volume = new Tone.Volume(-6).toDestination();

        player.chain(panner, volume, Tone.Destination);

        await new Promise((resolve, reject) => {
            player.load(blobUrl).then(resolve).catch(reject);
        });

        const duration = player.buffer.duration;
        const shouldLoop = duration <= 2;
        const effectiveDuration = Math.min(duration, MAX_DURATION);

        // Remove oldest layer if we're at max capacity
        if (layers.size >= MAX_LAYERS) {
            const oldestLayerId = Array.from(layers.keys())[0];
            await removeLayer(oldestLayerId);
        }

        const layer = {
            id: layerId,
            keyword,
            player,
            panner,
            volume,
            source: audioSource.source,
            duration: effectiveDuration,
            blobUrl
        };

        layers.set(layerId, layer);

        // Stop animation and make all lines bright (loading complete)
        stopFloatingAsciiAnimation(layerId);

        updateUI();

        // Start playback
        if (shouldLoop) {
            player.loop = true;
            player.loopEnd = duration;
            player.start();

            setTimeout(() => {
                player.stop();
                removeLayer(layerId);
            }, duration * 2 * 1000);
        } else {
            volume.volume.value = -Infinity;
            player.start();
            volume.volume.rampTo(-6, FADE_IN_TIME);

            setTimeout(() => {
                volume.volume.rampTo(-Infinity, FADE_OUT_TIME);
                setTimeout(() => {
                    player.stop();
                    removeLayer(layerId);
                }, FADE_OUT_TIME * 1000);
            }, (effectiveDuration - FADE_OUT_TIME) * 1000);
        }

        showError('');
    } catch (error) {
        console.error('Add layer error:', error);
        showError(error.message);
        // Remove floating ASCII on error
        removeFloatingAscii(layerId);
    } finally {
        showLoading(false);
    }
}

async function removeLayer(layerId) {
    const layer = layers.get(layerId);
    if (!layer) return;

    try {
        layer.volume.volume.rampTo(-Infinity, FADE_OUT_TIME);

        setTimeout(() => {
            layer.player.stop();
            layer.player.dispose();
            layer.panner.dispose();
            layer.volume.dispose();
            if (layer.blobUrl) {
                URL.revokeObjectURL(layer.blobUrl);
            }
            layers.delete(layerId);
            removeFloatingAscii(layerId);
            updateUI();
        }, FADE_OUT_TIME * 1000);
    } catch (error) {
        console.error('Remove layer error:', error);
        layers.delete(layerId);
        updateUI();
    }
}

function stopAll() {
    layers.forEach((layer) => {
        try {
            layer.player.stop();
            layer.player.dispose();
            layer.panner.dispose();
            layer.volume.dispose();
            if (layer.blobUrl) {
                URL.revokeObjectURL(layer.blobUrl);
            }
        } catch (error) {
            console.error('Stop layer error:', error);
        }
    });

    layers.clear();
    isActive = false;
    clearAllFloatingAscii();
    updateUI();
}

// ========== Floating ASCII Art ==========

function getRandomColor() {
    const hue = Math.floor(Math.random() * 360);
    const saturation = Math.floor(Math.random() * 30 + 20); // 20-50%
    const lightness = Math.floor(Math.random() * 30 + 30); // 30-60%
    return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
}

function getRandomSize() {
    const sizes = [8, 9, 10, 11, 12, 13, 14, 15];
    return sizes[Math.floor(Math.random() * sizes.length)];
}

function getRandomPosition() {
    // Get positions of key elements
    const keyword = document.getElementById('keyword');
    const layersContainer = document.getElementById('layersContainer');

    if (!keyword) return { top: 100, left: 100 };

    const keywordRect = keyword.getBoundingClientRect();
    const containerWidth = window.innerWidth;
    const containerHeight = window.innerHeight;

    // Random position around the input area (within ±200px)
    const baseTop = keywordRect.top + window.scrollY;
    const baseLeft = keywordRect.left + window.scrollX;

    const top = Math.max(50, Math.min(containerHeight - 200, baseTop + (Math.random() * 400 - 200)));
    const left = Math.max(20, Math.min(containerWidth - 150, baseLeft + (Math.random() * 400 - 200)));

    return { top, left };
}

function createFloatingAscii(layerId) {
    const container = document.getElementById('floatingAsciiContainer');
    if (!container) return;

    const asciiDiv = document.createElement('div');
    asciiDiv.className = 'floating-ascii';
    asciiDiv.id = `floating-${layerId}`;

    const position = getRandomPosition();
    const color = getRandomColor();
    const size = getRandomSize();

    asciiDiv.style.top = `${position.top}px`;
    asciiDiv.style.left = `${position.left}px`;
    asciiDiv.style.color = color;
    asciiDiv.style.fontSize = `${size}px`;

    // Create animated ASCII with initial frame (center bright)
    const lines = ASCII_PATTERN.split('\n');
    const centerRow = Math.floor(lines.length / 2);
    asciiDiv.innerHTML = lines.map((line, i) => {
        const distance = Math.abs(i - centerRow);
        const className = distance === 0 ? 'bright' : (distance <= 1 ? 'mid' : 'dim');
        return `<span class="${className}">${line}</span>`;
    }).join('\n');

    container.appendChild(asciiDiv);
    floatingAsciiElements.set(layerId, { element: asciiDiv, frameIndex: 0 });

    // Fade in
    setTimeout(() => {
        asciiDiv.classList.add('fade-in');
    }, 50);

    // Start animation for this floating ASCII
    startFloatingAsciiAnimation(layerId);
}

function startFloatingAsciiAnimation(layerId) {
    const floatingData = floatingAsciiElements.get(layerId);
    if (!floatingData) return;

    const { element } = floatingData;
    const lines = ASCII_PATTERN.split('\n');
    const totalLines = lines.length;

    const centerRow = Math.floor(totalLines / 2);
    const maxRadius = Math.max(centerRow, totalLines - centerRow);

    const animationId = setInterval(() => {
        if (!floatingAsciiElements.has(layerId)) {
            clearInterval(animationId);
            return;
        }

        floatingData.frameIndex = (floatingData.frameIndex + 1) % (maxRadius + 3);
        const currentRadius = floatingData.frameIndex;

        const html = lines.map((line, i) => {
            const distanceFromCenter = Math.abs(i - centerRow);
            let className = 'dim';

            if (distanceFromCenter <= currentRadius) {
                if (distanceFromCenter >= currentRadius - 1) className = 'bright';
                else if (distanceFromCenter >= currentRadius - 3) className = 'mid';
            }

            return `<span class="${className}">${line}</span>`;
        }).join('\n');

        element.innerHTML = html;
    }, 300);

    floatingData.animationId = animationId;
}

function stopFloatingAsciiAnimation(layerId) {
    const floatingData = floatingAsciiElements.get(layerId);
    if (!floatingData) return;

    const { element, animationId } = floatingData;

    // Stop the animation
    if (animationId) {
        clearInterval(animationId);
        floatingData.animationId = null;
    }

    // Set all lines to bright (fully visible)
    const lines = ASCII_PATTERN.split('\n');
    element.innerHTML = lines.map(line =>
        `<span class="bright">${line}</span>`
    ).join('\n');
}

function removeFloatingAscii(layerId) {
    const floatingData = floatingAsciiElements.get(layerId);
    if (!floatingData) return;

    const { element, animationId } = floatingData;

    if (animationId) {
        clearInterval(animationId);
    }

    element.classList.remove('fade-in');
    element.classList.add('fade-out');

    setTimeout(() => {
        if (element.parentNode) {
            element.parentNode.removeChild(element);
        }
        floatingAsciiElements.delete(layerId);
    }, 2000);
}

function clearAllFloatingAscii() {
    floatingAsciiElements.forEach((data, layerId) => {
        if (data.animationId) {
            clearInterval(data.animationId);
        }
        if (data.element && data.element.parentNode) {
            data.element.parentNode.removeChild(data.element);
        }
    });
    floatingAsciiElements.clear();
}

// ========== UI Functions ==========

function updateUI() {
    const hasLayers = layers.size > 0;

    elements.layersContainer.classList.toggle('hidden', !hasLayers);

    if (hasLayers) {
        elements.layersList.innerHTML = Array.from(layers.values())
            .map(layer => `
                <li>
                    ${layer.keyword}
                    [<button onclick="removeLayer('${layer.id}')">x</button>]
                </li>
            `).join('');
    }

    elements.addBtn.disabled = isLoading;
}

function showError(message) {
    if (message) {
        elements.error.textContent = message;
        elements.error.classList.remove('hidden');
    } else {
        elements.error.classList.add('hidden');
    }
}

function showLoading(show) {
    if (show) {
        loadingCount++;
    } else {
        loadingCount = Math.max(0, loadingCount - 1);
    }

    isLoading = loadingCount > 0;
    updateUI();
}

// ========== Event Handlers ==========

async function handleAdd() {
    const keyword = elements.keyword.value.trim();

    if (!keyword) {
        showError('Please enter a keyword');
        return;
    }

    await addLayer(keyword);
    elements.keyword.value = '';
}

function handleKeyPress(e) {
    if (e.key === 'Enter') {
        handleAdd();
    }
}

// ========== DOM Ready Initialization ==========

document.addEventListener('DOMContentLoaded', () => {
    // Initialize DOM elements
    elements = {
        keyword: document.getElementById('keyword'),
        addBtn: document.getElementById('addBtn'),
        stopBtn: document.getElementById('stopBtn'),
        layersContainer: document.getElementById('layersContainer'),
        layersList: document.getElementById('layersList'),
        error: document.getElementById('error')
    };

    // Setup event listeners
    elements.addBtn.addEventListener('click', handleAdd);
    elements.keyword.addEventListener('keypress', handleKeyPress);
    elements.stopBtn.addEventListener('click', stopAll);

    // Log initialization
    console.log('Sound Echo System initialized');
    console.log('Enter keywords to create layered soundscapes');
});
