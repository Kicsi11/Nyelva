// 1. Wire up UI close buttons immediately
const closeAtlasNoteBtn = document.getElementById('closeAtlasNote');
const atlasNote = document.getElementById('atlasNote');
if (closeAtlasNoteBtn && atlasNote) {
  closeAtlasNoteBtn.addEventListener('click', () => atlasNote.remove());
}

const detailCard = document.getElementById('langDetailCard');
const closeDetailBtn = document.getElementById('closeDetailCard');

// 2. Load Leaflet CSS, Fonts, and Leaflet JS dynamically
function loadTag(tag, props) {
  return new Promise((resolve, reject) => {
    const el = document.createElement(tag);
    Object.assign(el, props);
    el.onload = resolve;
    el.onerror = reject;
    document.head.appendChild(el);
  });
}

const cdnHost = ['https://', 'unpkg', '.com'].join('');
const fontHost = ['https://', 'fonts.googleapis', '.com'].join('');
const osmHost = ['https://tile.openstreetmap', '.org'].join('');

// 3. Parse speaker count from description (e.g., "~760k", "~5.2 Million", "1.2 Billion")
function parseSpeakerCount(props) {
  if (typeof props.speakers === 'number') return props.speakers;

  const desc = props.description || '';
  const match = desc.match(/Speakers:\s*~?\s*([\d.,]+)\s*(k|m|million|b|billion)?/i);
  if (!match) return 100000;

  let num = parseFloat(match[1].replace(/,/g, ''));
  const unit = (match[2] || '').toLowerCase();

  if (unit === 'k') num *= 1_000;
  else if (unit === 'm' || unit === 'million') num *= 1_000_000;
  else if (unit === 'b' || unit === 'billion') num *= 1_000_000_000;

  return num;
}

// 4. True area-proportional circle diameter (Math.sqrt makes area proportional to speaker count)
function getBubbleDiameter(speakers, maxSpeakers) {
  const minDiameter = 28; // large enough to hold a short name cleanly
  const maxDiameter = 104;
  const ratio = Math.sqrt(Math.max(1000, speakers) / Math.max(1000, maxSpeakers));
  const diameter = minDiameter + ratio * (maxDiameter - minDiameter);
  return Math.round(Math.max(minDiameter, Math.min(maxDiameter, diameter)));
}

// 5. Generate a distinct, rich cartographic color for EVERY unique language family
function buildFamilyColorMap(features) {
  const families = Array.from(
    new Set(features.map(f => (f.properties.family || 'Other').trim()))
  ).sort();

  const colorMap = {};
  families.forEach((family, index) => {
    // Golden angle (137.508 deg) separates neighboring hues maximally
    const hue = Math.round((index * 137.508 + 18) % 360);
    // Keep saturation & lightness balanced so white text inside bubbles is crisp and readable
    const saturation = 48 + (index % 3) * 6; // 48% - 60%
    const lightness = 36 + (index % 2) * 5;  // 36% - 41%
    colorMap[family] = {
      solid: `hsl(${hue}, ${saturation}%, ${lightness}%)`,
      translucent: `hsla(${hue}, ${saturation}%, ${lightness}%, 0.80)`,
      softBg: `hsla(${hue}, ${saturation}%, ${lightness}%, 0.14)`
    };
  });
  return colorMap;
}

// 6. Parse structured fields ("Ancestry", "L1 Speakers", "Script") out of description HTML
function parseDescriptionRows(props) {
  const rows = [];
  const rawDesc = props.description || '';

  // Split on <br> tags and clean stray colons
  const lines = rawDesc
    .split(/<br\s*\/?>/i)
    .map(line => line.replace(/<[^>]*>/g, '').trim())
    .filter(Boolean);

  lines.forEach(line => {
    const colonIdx = line.indexOf(':');
    if (colonIdx !== -1) {
      const label = line.slice(0, colonIdx).trim();
      const value = line.slice(colonIdx + 1).replace(/^:\s*/, '').trim();
      if (label && value) rows.push({ label, value });
    } else {
      rows.push({ label: 'Notes', value: line });
    }
  });

  if (rows.length === 0) {
    rows.push({ label: 'Family', value: props.family || 'Unknown' });
  }
  return rows;
}

Promise.all([
  loadTag('link', {
    rel: 'stylesheet',
    href: cdnHost + '/leaflet@1.9.4/dist/leaflet.css'
  }),
  loadTag('link', {
    rel: 'stylesheet',
    href: fontHost + '/css2?family=Newsreader:ital,wght@0,500;0,600;1,400&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap'
  }),
  loadTag('script', {
    src: cdnHost + '/leaflet@1.9.4/dist/leaflet.js'
  })
]).then(() => {
  const bounds = [[-90, -180], [90, 180]];
  const map = L.map('map', {
    maxBounds: bounds,
    maxBoundsViscosity: 1.0,
    minZoom: 2
  }).setView([20, 0], 2);

  L.tileLayer(osmHost + '/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19
  }).addTo(map);

  fetch('data/languages.geojson')
    .then(res => res.json())
    .then(data => {
      const familyColors = buildFamilyColorMap(data.features);
      const getColors = props =>
        familyColors[(props.family || 'Other').trim()] || {
          solid: '#1E4D3B',
          translucent: 'rgba(30, 77, 59, 0.80)',
          softBg: 'rgba(30, 77, 59, 0.14)'
        };

      const pointFeatures = data.features.filter(f => f.properties.kind === 'point');
      const maxSpeakers = Math.max(
        ...pointFeatures.map(f => parseSpeakerCount(f.properties)),
        1
      );

      // Update dynamic language counter in intro note
      const countBadge = document.getElementById('langCountBadge');
      if (countBadge) {
        countBadge.textContent = `${pointFeatures.length} Languages Mapped`;
      }

      const areaLayersByLanguage = {};
      const allAreaLayers = [];
      const bubbleElementsByLanguage = {};
      const allBubbleElements = [];
      const pointInfoByLanguage = {};

      pointFeatures.forEach(f => {
        pointInfoByLanguage[f.properties.language] = f.properties;
      });

      const defaultAreaStyle = feature => {
        const colors = getColors(feature.properties);
        return {
          color: '#FAF8F5',
          weight: 1,
          fillColor: colors.solid,
          fillOpacity: 0.35
        };
      };

      function openDetailCard(props) {
        const fullName = props.language || 'Unknown Language';
        const shortName = fullName.replace(/\s*\(.*?\)\s*/g, '').trim();
        const nativeMatch = fullName.match(/\((.*?)\)/);
        const nativeName = nativeMatch ? nativeMatch[1] : '';
        const family = props.family || 'Language';
        const colors = getColors(props);

        document.getElementById('detailAccentBar').style.backgroundColor = colors.solid;
        const familyEl = document.getElementById('detailFamily');
        familyEl.textContent = family;
        familyEl.style.backgroundColor = colors.softBg;
        familyEl.style.color = colors.solid;

        document.getElementById('detailTitle').textContent = shortName;
        document.getElementById('detailNative').textContent = nativeName;

        const statsContainer = document.getElementById('detailStats');
        statsContainer.innerHTML = '';
        parseDescriptionRows(props).forEach(row => {
          const div = document.createElement('div');
          div.className = 'detail-row';
          div.innerHTML = `
            <span class="detail-label">${row.label}</span>
            <span class="detail-value">${row.value}</span>
          `;
          statsContainer.appendChild(div);
        });

        // Re-trigger subtle pop-in animation
        detailCard.classList.remove('hidden');
        detailCard.style.animation = 'none';
        detailCard.offsetHeight;
        detailCard.style.animation = '';
      }

      function selectLanguage(lang, props) {
        // Highlight matching area polygons
        allAreaLayers.forEach(l => l.setStyle({ fillOpacity: 0.12, weight: 0.8 }));
        (areaLayersByLanguage[lang] || []).forEach(l => {
          const colors = getColors(l.feature.properties);
          l.setStyle({
            fillColor: colors.solid,
            fillOpacity: 0.72,
            color: '#1C1917',
            weight: 2
          });
          l.bringToFront();
        });

        // Highlight selected circle & dim others
        allBubbleElements.forEach(el => {
          el.classList.remove('is-active');
          el.classList.add('is-dimmed');
        });
        (bubbleElementsByLanguage[lang] || []).forEach(el => {
          el.classList.remove('is-dimmed');
          el.classList.add('is-active');
        });

        openDetailCard(props);
      }

      function resetSelection() {
        allAreaLayers.forEach(l => l.setStyle(defaultAreaStyle(l.feature)));
        allBubbleElements.forEach(el => {
          el.classList.remove('is-active', 'is-dimmed');
        });
        detailCard.classList.add('hidden');
      }

      if (closeDetailBtn) {
        closeDetailBtn.addEventListener('click', resetSelection);
      }

      // ===== 1. AREA POLYGONS =====
      L.geoJSON(data, {
        filter: f => f.properties.kind === 'area',
        style: defaultAreaStyle,
        onEachFeature: (feature, layer) => {
          const lang = feature.properties.language;
          if (!areaLayersByLanguage[lang]) areaLayersByLanguage[lang] = [];
          areaLayersByLanguage[lang].push(layer);
          allAreaLayers.push(layer);

          const meta = pointInfoByLanguage[lang] || feature.properties;
          layer.on('click', e => {
            L.DomEvent.stopPropagation(e);
            selectLanguage(lang, meta);
          });
        }
      }).addTo(map);

      // ===== 2. PROPORTIONAL CIRCLES WITH LANGUAGE NAME ON TOP =====
      // Sort largest-to-smallest so smaller circles render on top and stay clickable
      const sortedPoints = {
        type: 'FeatureCollection',
        features: [...pointFeatures].sort(
          (a, b) => parseSpeakerCount(b.properties) - parseSpeakerCount(a.properties)
        )
      };

      L.geoJSON(sortedPoints, {
        pointToLayer: (feature, latlng) => {
          const speakers = parseSpeakerCount(feature.properties);
          const diameter = getBubbleDiameter(speakers, maxSpeakers);
          const colors = getColors(feature.properties);
          const fullName = feature.properties.language || '';
const shortName = fullName.replace(/\s*\(.*?\)\s*/g, '').trim();
// Scale font size subtly with circle diameter
const fontSize = Math.max(9, Math.min(13, Math.round(diameter * 0.19)));
          const bubbleHTML = `
            <div
              class="lang-bubble"
              style="
                width: ${diameter}px;
                height: ${diameter}px;
                background-color: ${colors.translucent};
                font-size: ${fontSize}px;
              "
              title="${fullName}"
            >${shortName}</div>
          `;
return L.marker(latlng, {
icon: L.divIcon({
html: bubbleHTML,
className: '',
iconSize: L.point(diameter, diameter),
iconAnchor: L.point(diameter / 2, diameter / 2)
})
});
},
onEachFeature: (feature, layer) => {
const lang = feature.properties.language;
layer.on('add', () => {
const el = layer.getElement()?.querySelector('.lang-bubble');
if (el) {
if (!bubbleElementsByLanguage[lang]) bubbleElementsByLanguage[lang] = [];
bubbleElementsByLanguage[lang].push(el);
allBubbleElements.push(el);
}
});
layer.on('click', e => {
L.DomEvent.stopPropagation(e);
selectLanguage(lang, feature.properties);
});
}
}).addTo(map);
// ===== 3. CLICK MAP BACKGROUND TO RESET =====
map.on('click', resetSelection);
})
.catch(err => console.error('GeoJSON load error:', err));
}).catch(err => console.error('Leaflet load error:', err));
