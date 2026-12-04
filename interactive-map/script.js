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

// 3. Parse speaker count from description (used as fallback when custom radius isn't set)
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

// 6. Use your custom "radius" (in km) if set in GeoJSON, otherwise calculate automatically
function getCircleMeters(props) {
  if (typeof props.radius === 'number' && props.radius > 0) {
    // Values <= 2000 are treated as kilometers (e.g., 120 -> 120,000 meters)
    return props.radius <= 2000 ? props.radius * 1000 : props.radius;
  }

  const speakers = parseSpeakerCount(props);
  const minMeters = 45000;
  const maxMeters = 580000;
  const scaled = Math.pow(Math.max(1000, speakers), 0.35) * 480;
  return Math.max(minMeters, Math.min(maxMeters, Math.round(scaled)));
}

// 7. Build rich detail rows from description + any extra GeoJSON fields
const reservedProps = new Set([
  'language', 'family', 'kind', 'description', 'color', 'radius', 'speakers'
]);

function formatPropLabel(key) {
  return key
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, char => char.toUpperCase());
}

function buildDetailRows(props) {
  const rows = [];
  const rawDesc = props.description || '';

  // Parse existing <br>-separated lines from description
  const lines = rawDesc
    .split(/<br\s*\/?>/i)
    .map(line => line.replace(/<[^>]*>/g, '').trim())
    .filter(Boolean);

  lines.forEach(line => {
    const colonIdx = line.indexOf(':');
    if (colonIdx !== -1) {
      const label = line.slice(0, colonIdx).trim();
      const value = line.slice(colonIdx + 1).replace(/^:\s*/, '').trim();
      if (label && value) rows.push({ label: label, value: value, isLong: value.length > 36 });
    } else {
      rows.push({ label: 'Overview', value: line, isLong: line.length > 36 });
    }
  });

  // Automatically include any extra custom fields you add to GeoJSON (status, dialects, sample_phrase, etc.)
  Object.keys(props).forEach(key => {
    if (!reservedProps.has(key) && props[key] !== null && props[key] !== '') {
      const val = String(props[key]).trim();
      rows.push({
        label: formatPropLabel(key),
        value: val,
        isLong: val.length > 36
      });
    }
  });

  if (rows.length === 0) {
    rows.push({ label: 'Family', value: props.family || 'Unknown', isLong: false });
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
      const pointInfoByLanguage = {};
      let activeLanguage = null;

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
        buildDetailRows(props).forEach(row => {
          const div = document.createElement('div');
          div.className = row.isLong ? 'detail-row is-stacked' : 'detail-row';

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
        activeLanguage = lang;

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
              fillOpacity: 0.82,
              weight: 2.5,
              color: '#1C1917'
            });
            rec.circle.bringToFront();
            rec.circle.openTooltip();
          } else {
            rec.circle.setStyle({
              fillOpacity: 0.22,
              weight: 1,
              color: '#FAF8F5'
            });
          }
        });

        openDetailCard(props);
      }

      function resetSelection() {
        activeLanguage = null;
        allAreaLayers.forEach(l => l.setStyle(defaultAreaStyle(l.feature)));
        circleRecords.forEach(rec => {
          rec.circle.setStyle({
            fillOpacity: 0.56,
            weight: 1.5,
            color: '#FAF8F5'
          });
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
// ===== 2. CUSTOM-SIZED GEOGRAPHIC CIRCLES + LOCKED CENTER LABELS =====
// Sort largest-to-smallest (by final meter radius) so smaller circles always sit on top
const sortedPoints = [...pointFeatures].sort(
(a, b) => getCircleMeters(b.properties) - getCircleMeters(a.properties)
);
sortedPoints.forEach(feature => {
const coords = feature.geometry.coordinates;
const latlng = L.latLng(coords[1], coords[0]);
const props = feature.properties;
const lang = props.language || '';
const shortName = lang.replace(/\s*\(.*?\)\s*/g, '').trim();
const radiusMeters = getCircleMeters(props);
const colors = getColors(props);
const isMajor = radiusMeters >= 180000 || Boolean(areaLayersByLanguage[lang]);
const circle = L.circle(latlng, {
radius: radiusMeters,
fillColor: colors.solid,
fillOpacity: 0.56,
color: '#FAF8F5',
weight: 1.5,
opacity: 0.95
}).addTo(map);
circle.bindTooltip(shortName, {
permanent: true,
direction: 'center',
className: 'circle-center-label ' + (isMajor ? 'is-major' : 'is-minor')
});
circleRecords.push({
lang: lang,
circle: circle
});
circle.on('mouseover', () => {
if (activeLanguage !== lang) {
circle.setStyle({ weight: 2.5, fillOpacity: 0.8 });
}
});
circle.on('mouseout', () => {
if (activeLanguage !== lang) {
circle.setStyle({
weight: activeLanguage ? 1 : 1.5,
fillOpacity: activeLanguage ? 0.22 : 0.56
});
}
});
circle.on('click', e => {
L.DomEvent.stopPropagation(e);
selectLanguage(lang, props);
});
});
function handleZoom() {
if (map.getZoom() <= 3) {
mapContainer.classList.add('map-zoom-low');
} else {
mapContainer.classList.remove('map-zoom-low');
}
}
map.on('zoomend', handleZoom);
handleZoom();
// ===== 3. CLICK MAP BACKGROUND TO RESET =====
map.on('click', resetSelection);
})
.catch(err => console.error('GeoJSON load error:', err));
}).catch(err => console.error('Leaflet load error:', err));
