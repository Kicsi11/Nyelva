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

  if (unit === 'k') num *= 1000;
  else if (unit === 'm' || unit === 'million') num *= 1000000;
  else if (unit === 'b' || unit === 'billion') num *= 1000000000;

  return num;
}

// 4. Normalize family name so "Slavic language", "Slavic languages", and "Slavic" share ONE color
function normalizeFamilyKey(rawFamily) {
  return (rawFamily || 'Other')
    .replace(/\blanguages?\b/gi, '')
    .trim()
    .toLowerCase();
}

// 5. Assign one distinct color to each normalized language family
function buildFamilyColorMap(features) {
  const keys = Array.from(
    new Set(features.map(f => normalizeFamilyKey(f.properties.family)))
  ).sort();

  const colorMap = {};
  keys.forEach((key, index) => {
    const hue = Math.round((index * 137.508 + 18) % 360);
    const saturation = 54 + (index % 3) * 6;
    const lightness = 42 + (index % 2) * 5;
    colorMap[key] = {
      solid: 'hsl(' + hue + ', ' + saturation + '%, ' + lightness + '%)',
      softBg: 'hsla(' + hue + ', ' + saturation + '%, ' + lightness + '%, 0.15)'
    };
  });
  return colorMap;
}

// 6. True area-proportional circle radius in meters (keeps true circular shape on map zoom)
function getCircleMeters(speakers, zoom) {
  // Base radius in meters proportional to sqrt(speakers) so circle AREA is proportional to speakers
  const baseMeters = Math.sqrt(Math.max(5000, speakers)) * 55;
  // Slightly tighten radius at very close zoom so circles don't fill the whole screen
  const zoomAdjust = Math.pow(0.82, Math.max(0, zoom - 3));
  const clamped = Math.max(35000, Math.min(950000, baseMeters * zoomAdjust));
  return clamped;
}

// 7. Parse structured fields ("Ancestry", "L1 Speakers", "Script") out of description HTML
function parseDescriptionRows(props) {
  const rows = [];
  const rawDesc = props.description || '';

  const lines = rawDesc
    .split(/<br\s*\/?>/i)
    .map(line => line.replace(/<[^>]*>/g, '').trim())
    .filter(Boolean);

  lines.forEach(line => {
    const colonIdx = line.indexOf(':');
    if (colonIdx !== -1) {
      const label = line.slice(0, colonIdx).trim();
      const value = line.slice(colonIdx + 1).replace(/^:\s*/, '').trim();
      if (label && value) rows.push({ label: label, value: value });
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

  const mapContainer = document.getElementById('map');

  fetch('data/languages.geojson')
    .then(res => res.json())
    .then(data => {
      const familyColors = buildFamilyColorMap(data.features);
      const getColors = props =>
        familyColors[normalizeFamilyKey(props.family)] || {
          solid: '#1E4D3B',
          softBg: 'rgba(30, 77, 59, 0.15)'
        };

      const pointFeatures = data.features.filter(f => f.properties.kind === 'point');

      const countBadge = document.getElementById('langCountBadge');
      if (countBadge) {
        countBadge.textContent = pointFeatures.length + ' Languages Mapped';
      }

      const areaLayersByLanguage = {};
      const allAreaLayers = [];
      const circleRecords = [];
      const labelElementsByLanguage = {};
      const allLabelElements = [];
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
          fillOpacity: 0.34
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

          const labelSpan = document.createElement('span');
          labelSpan.className = 'detail-label';
          labelSpan.textContent = row.label;

          const valueSpan = document.createElement('span');
          valueSpan.className = 'detail-value';
          valueSpan.textContent = row.value;

          div.appendChild(labelSpan);
          div.appendChild(valueSpan);
          statsContainer.appendChild(div);
        });

        detailCard.classList.remove('hidden');
        detailCard.style.animation = 'none';
        detailCard.offsetHeight;
        detailCard.style.animation = '';
      }

      function selectLanguage(lang, props) {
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

        circleRecords.forEach(rec => {
          if (rec.lang === lang) {
            rec.circle.setStyle({
              fillOpacity: 0.78,
              weight: 2.5,
              color: '#1C1917'
            });
            rec.circle.bringToFront();
          } else {
            rec.circle.setStyle({
              fillOpacity: 0.22,
              weight: 1,
              color: '#FAF8F5'
            });
          }
        });

        allLabelElements.forEach(el => {
          el.classList.remove('is-active');
          el.classList.add('is-dimmed');
        });
        (labelElementsByLanguage[lang] || []).forEach(el => {
          el.classList.remove('is-dimmed');
          el.classList.add('is-active');
        });

        openDetailCard(props);
      }

      function resetSelection() {
        allAreaLayers.forEach(l => l.setStyle(defaultAreaStyle(l.feature)));
        circleRecords.forEach(rec => {
          rec.circle.setStyle({
            fillOpacity: 0.52,
            weight: 1.5,
            color: '#FAF8F5'
          });
        });
        allLabelElements.forEach(el => {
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

      // ===== 2. GEOGRAPHIC PROPORTIONAL CIRCLES + CENTERED LANGUAGE LABELS =====
      // Sort largest-to-smallest so smaller circles sit on top and stay clickable
const sortedPoints = [...pointFeatures].sort(
(a, b) => parseSpeakerCount(b.properties) - parseSpeakerCount(a.properties)
);
sortedPoints.forEach(feature => {
const coords = feature.geometry.coordinates;
const latlng = L.latLng(coords[1], coords[0]);
const props = feature.properties;
const lang = props.language || '';
const shortName = lang.replace(/\s*\(.*?\)\s*/g, '').trim();
const speakers = parseSpeakerCount(props);
const colors = getColors(props);
const isMajor = speakers >= 5000000 || Boolean(areaLayersByLanguage[lang]);
// True geographic circle (never warps into an oval)
const circle = L.circle(latlng, {
radius: getCircleMeters(speakers, map.getZoom()),
fillColor: colors.solid,
fillOpacity: 0.52,
color: '#FAF8F5',
weight: 1.5,
opacity: 0.9
}).addTo(map);
circleRecords.push({
lang: lang,
speakers: speakers,
circle: circle
});
circle.on('mouseover', () => {
circle.setStyle({ weight: 2.5, fillOpacity: 0.72 });
});
circle.on('mouseout', () => {
if (detailCard.classList.contains('hidden')) {
circle.setStyle({ weight: 1.5, fillOpacity: 0.52 });
}
});
circle.on('click', e => {
L.DomEvent.stopPropagation(e);
selectLanguage(lang, props);
});
// Centered text label that never clips long names like "Scottish Gaelic"
const labelEl = document.createElement('span');
labelEl.className = 'bubble-label ' + (isMajor ? 'is-major' : 'is-minor');
labelEl.textContent = shortName;
const labelMarker = L.marker(latlng, {
interactive: false,
icon: L.divIcon({
html: labelEl,
className: '',
iconSize: L.point(0, 0),
iconAnchor: L.point(0, 0)
})
}).addTo(map);
if (!labelElementsByLanguage[lang]) labelElementsByLanguage[lang] = [];
labelElementsByLanguage[lang].push(labelEl);
allLabelElements.push(labelEl);
});
// Keep circle scale balanced & declutter minor labels on zoom
function handleZoom() {
const z = map.getZoom();
if (z <= 3) {
mapContainer.classList.add('map-zoom-low');
} else {
mapContainer.classList.remove('map-zoom-low');
}
circleRecords.forEach(rec => {
rec.circle.setRadius(getCircleMeters(rec.speakers, z));
});
}
map.on('zoomend', handleZoom);
handleZoom();
// ===== 3. CLICK MAP BACKGROUND TO RESET =====
map.on('click', resetSelection);
})
.catch(err => console.error('GeoJSON load error:', err));
}).catch(err => console.error('Leaflet load error:', err));
