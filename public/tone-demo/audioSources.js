// Audio source API integrations for Freesound and Internet Archive

const FREESOUND_API_KEY = "qHHudpwOCrshCX8IbRZMeEWcxQe61bR2g8teV6zU";

// Track last used source for alternating strategy
let lastUsedSource = 'internet-archive';

/**
 * Search for a random sound from Freesound.org
 */
async function searchFreesound(keyword) {
  try {
    console.log(`[Freesound] Searching for: "${keyword}"`);
    const url = `https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(keyword)}&token=${FREESOUND_API_KEY}&fields=previews,name`;
    const response = await fetch(url);
    
    if (!response.ok) {
      console.error(`[Freesound] HTTP error: ${response.status}`);
      return null;
    }
    
    const data = await response.json();
    console.log(`[Freesound] Found ${data.results?.length || 0} results`);
    
    const results = data.results.filter(
      (sound) => sound.previews && sound.previews["preview-hq-mp3"]
    );
    
    if (results.length === 0) {
      console.log(`[Freesound] No usable audio found for "${keyword}"`);
      return null;
    }
    
    const randomIndex = Math.floor(Math.random() * results.length);
    const sound = results[randomIndex];
    
    console.log(`[Freesound] Selected: ${sound.name}`);
    return {
      url: sound.previews["preview-hq-mp3"],
      source: 'freesound',
      keyword,
      metadata: { name: sound.name }
    };
  } catch (error) {
    console.error('[Freesound] Search error:', error);
    return null;
  }
}

/**
 * Search for a random audio from Internet Archive
 */
async function searchInternetArchive(keyword) {
  try {
    console.log(`[Internet Archive] Searching for: "${keyword}"`);
    const searchUrl = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(keyword)}%20AND%20mediatype:audio%20AND%20-access-restricted-item:(true)&fl=identifier,title&rows=50&output=json`;
    const searchResponse = await fetch(searchUrl);
    
    if (!searchResponse.ok) {
      console.error(`[Internet Archive] Search HTTP error: ${searchResponse.status}`);
      return null;
    }
    
    const searchData = await searchResponse.json();
    const docs = searchData.response?.docs || [];
    console.log(`[Internet Archive] Found ${docs.length} items`);
    
    if (docs.length === 0) {
      console.log(`[Internet Archive] No items found for "${keyword}"`);
      return null;
    }
    
    // Try up to 3 items in parallel to find accessible audio
    const MAX_PARALLEL = 3;
    const shuffled = [...docs].sort(() => Math.random() - 0.5);
    const itemsToTry = shuffled.slice(0, Math.min(MAX_PARALLEL, docs.length));
    
    // Helper function to fetch audio from a single item
    const fetchAudioFromItem = async (item) => {
      try {
        console.log(`[Internet Archive] Trying item: ${item.identifier}`);
        const metadataResponse = await fetch(`https://archive.org/metadata/${item.identifier}`);
        
        if (!metadataResponse.ok) {
          console.log(`[Internet Archive] Metadata HTTP error for "${item.identifier}"`);
          return null;
        }
        
        const metadata = await metadataResponse.json();
        
        // Find MP3 files that are not private
        const audioFiles = metadata.files?.filter(
          (file) => 
            (file.format === 'VBR MP3' || file.format === 'MP3') &&
            file.private !== 'true'
        );
        
        if (!audioFiles || audioFiles.length === 0) {
          console.log(`[Internet Archive] No MP3 files in "${item.identifier}"`);
          return null;
        }
        
        // Success! Pick a random audio file
        const randomFileIndex = Math.floor(Math.random() * audioFiles.length);
        const audioFile = audioFiles[randomFileIndex];
        const audioUrl = `https://archive.org/download/${item.identifier}/${audioFile.name}`;
        
        console.log(`[Internet Archive] Selected: ${item.title} - ${audioFile.name}`);
        return {
          url: audioUrl,
          source: 'internet-archive',
          keyword,
          metadata: { 
            title: item.title,
            identifier: item.identifier,
            filename: audioFile.name
          }
        };
      } catch (error) {
        console.log(`[Internet Archive] Error fetching "${item.identifier}":`, error);
        return null;
      }
    };
    
    // Fetch metadata for all items in parallel - return first success
    const successPromises = itemsToTry.map(item =>
      fetchAudioFromItem(item).then(result => {
        if (result !== null) return result;
        return new Promise(() => {}); // Never resolves if null
      })
    );
    
    // Fallback: if all fail, resolve with null after all attempts complete
    const fallbackPromise = Promise.all(itemsToTry.map(fetchAudioFromItem)).then(() => null);
    
    const result = await Promise.race([...successPromises, fallbackPromise]);
    
    if (result === null) {
      console.log(`[Internet Archive] All ${itemsToTry.length} parallel attempts failed for "${keyword}"`);
    }
    
    return result;
    
  } catch (error) {
    console.error('[Internet Archive] Search error:', error);
    return null;
  }
}

/**
 * Alternating search: switches between Freesound and Internet Archive
 * Falls back to the other source if primary fails
 */
async function searchAlternating(keyword) {
  // Determine next source (alternate)
  const nextSource = lastUsedSource === 'freesound' ? 'internet-archive' : 'freesound';
  
  console.log(`[Alternating] Next source: ${nextSource}`);
  
  // 1st attempt: use the next source in rotation
  let result = null;
  
  if (nextSource === 'freesound') {
    result = await searchFreesound(keyword);
  } else {
    result = await searchInternetArchive(keyword);
  }
  
  // Success on primary attempt
  if (result) {
    lastUsedSource = nextSource;
    return result;
  }
  
  // 2nd attempt: fallback to the other source
  console.log(`[Alternating] ${nextSource} failed, trying fallback...`);
  
  if (nextSource === 'freesound') {
    result = await searchInternetArchive(keyword);
  } else {
    result = await searchFreesound(keyword);
  }
  
  // Maintain alternation sequence even on fallback
  if (result) {
    lastUsedSource = nextSource;
  }
  
  return result;
}
