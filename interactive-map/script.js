const closeAtlasNoteBtn = document.getElementById('closeAtlasNote');
const atlasNote = document.getElementById('atlasNote');
if (closeAtlasNoteBtn && atlasNote) {
  closeAtlasNoteBtn.addEventListener('click', () => atlasNote.remove());
}

const detailCard = document.getElementById('langDetailCard');
const closeDetailBtn = document.getElementById('closeDetailCard');
const detailZoomBtn = document.getElementById('detailZoomBtn');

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

function formatSpeakerShort(num) {
  if (num >= 1000000000) return (num / 1000000000).toFixed(1).replace(/\.0$/, '') + 'B Speakers';
  if (num >= 1000000) return (num / 1000000).toFixed(1).replace(/\.0$/, '') + 'M Speakers';
  if (num >= 1000) return Math.round(num / 1000) + 'k Speakers';
  return num.toLocaleString() + ' Speakers';
}

function normalizeFamilyKey(rawFamily) {
  return (rawFamily || 'Other')
    .replace(/\blanguages?\b/gi, '')
    .trim()
    .toLowerCase();
}

function buildFamilyColorMap(features) {
  const keys = Array.from(
    new Set(features.map(f => normalizeFamilyKey(f.properties.family)))
  ).sort();

  const colorMap = {};
  keys.forEach((key, index) => {
    const hue = Math.round((index * 137.508 + 18) % 360);
    const saturation = 54 + (index % 3) * 6;
    const lightness = 42 + (index % 2) * 5;
    colorMap[key] = 'hsl(' + hue + ', ' + saturation + '%, ' + lightness + '%)';
  });
  return colorMap;
}

function getCircleMeters(props) {
  if (typeof props.radius === 'number' && props.radius > 0) {
    return props.radius <= 2000 ? props.radius * 1000 : props.radius;
  }

  const speakers = parseSpeakerCount(props);
  const minMeters = 12000;   // ~12 km for small/island languages (Jèrriais, PNG, etc.)
  const maxMeters = 135000;  // ~135 km for global giants (English, Hindi, Mandarin)

  const logVal = Math.log10(Math.max(500, speakers)); // ~2.7 (500) to ~9 (1B)
  const normalized = Math.max(0, Math.min(1, (logVal - 2.7) / 6.3));
  return Math.round(minMeters + normalized * (maxMeters - minMeters));
}


// Extract native greeting without any English translation in parentheses
function getNativeSamplePhrase(props) {
  const raw = props.sample || props.sample_phrase || props.greeting || '';
  if (!raw) return '';
  return String(raw).replace(/\s*\(.*?\)\s*/g, '').trim();
}

function buildDetailRows(props) {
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
      if (label && value && !/speakers/i.test(label)) {
        const displayLabel = /ancestry/i.test(label) ? 'Ancestry' : label;
        rows.push({
          label: displayLabel,
          value: value,
          isVitality: /vitality|status/i.test(label),
          isLong: value.length > 34
        });
      }
    }
  });

  // Add explicit Vitality / Status field (defaults to "Living / Safe" if not set yet)
  const hasVitalityRow = rows.some(r => r.isVitality);
  if (!hasVitalityRow) {
    const vitalityVal = props.vitality || props.status || 'Safe / Vigorous';
    rows.push({
      label: 'Vitality Status',
      value: String(vitalityVal).trim(),
      isVitality: true,
      isLong: false
    });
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

      function getLanguageColor(props) {
        if (props.color && typeof props.color === 'string') {
          return props.color.trim();
        }
        return familyColors[normalizeFamilyKey(props.family)] || '#1E4D3B';
      }

      const pointFeatures = data.features.filter(f => f.properties.kind === 'point');

      const rankedBySpeakers = [...pointFeatures].sort(
        (a, b) => parseSpeakerCount(b.properties) - parseSpeakerCount(a.properties)
      );
      const maxSpeakers = Math.max(
        ...rankedBySpeakers.map(f => parseSpeakerCount(f.properties)),
        1
      );
      const rankByLanguage = {};
      rankedBySpeakers.forEach((f, idx) => {
        rankByLanguage[f.properties.language] = idx + 1;
      });

      const countBadge = document.getElementById('langCountBadge');
      if (countBadge) {
        countBadge.textContent = pointFeatures.length + ' Languages Mapped';
      }

      const areaLayersByLanguage = {};
      const allAreaLayers = [];
      const circleRecords = [];
      const pointInfoByLanguage = {};
      const coordsByLanguage = {};
      let activeLanguage = null;
      let activeLatLng = null;

      pointFeatures.forEach(f => {
        const lang = f.properties.language;
        pointInfoByLanguage[lang] = f.properties;
        const c = f.geometry.coordinates;
        coordsByLanguage[lang] = L.latLng(c[1], c[0]);
      });

      const defaultAreaStyle = feature => ({
        color: '#FAF8F5',
        weight: 1,
        fillColor: getLanguageColor(feature.properties),
        fillOpacity: 0.34
      });

      function openDetailCard(props, latlng) {
        const fullName = props.language || 'Unknown Language';
        const shortName = fullName.replace(/\s*\(.*?\)\s*/g, '').trim();
        const nativeMatch = fullName.match(/\((.*?)\)/);
        const nativeName = nativeMatch ? nativeMatch[1] : '';
        const family = props.family || 'Language';
        const color = getLanguageColor(props);
        const speakers = parseSpeakerCount(props);
        const rank = rankByLanguage[fullName];

        document.getElementById('detailAccentBar').style.backgroundColor = color;
        const familyEl = document.getElementById('detailFamily');
        familyEl.textContent = family;
        familyEl.style.backgroundColor = '#FAF8F5';
        familyEl.style.color = color;
        familyEl.style.border = '1px solid ' + color;

        document.getElementById('detailTitle').textContent = shortName;
        document.getElementById('detailNative').textContent = nativeName;

        // Sample phrase ("Hi, how are you?" in native script only)
        const sampleBox = document.getElementById('detailSampleBox');
        const sampleText = document.getElementById('detailSampleText');
        const phrase = getNativeSamplePhrase(props);
        if (phrase) {
          sampleBox.style.borderLeftColor = color;
          sampleText.textContent = phrase;
          sampleBox.classList.remove('hidden');
        } else {
          sampleBox.classList.add('hidden');
        }

        // Speaker count + rank bar
        document.getElementById('detailSpeakerHeadline').textContent = formatSpeakerShort(speakers);
        document.getElementById('detailRankBadge').textContent = rank
          ? 'Rank #' + rank + ' of ' + pointFeatures.length
          : '';
        const pct = Math.max(6, Math.round(Math.pow(speakers / maxSpeakers, 0.32) * 100));
        const meterFill = document.getElementById('detailMeterFill');
        meterFill.style.width = '0%';
        meterFill.style.backgroundColor = color;
        requestAnimationFrame(() => {
          meterFill.style.width = pct + '%';
        });

        // Ancestry Branch, Script, Vitality Status
        const statsContainer = document.getElementById('detailStats');
        statsContainer.innerHTML = '';
        buildDetailRows(props).forEach(row => {
          const div = document.createElement('div');
          div.className = row.isLong ? 'detail-row is-stacked' : 'detail-row';

          const labelSpan = document.createElement('span');
          labelSpan.className = 'detail-label';
          labelSpan.textContent = row.label;

          const valueSpan = document.createElement('span');
          if (row.isVitality) {
            const pill = document.createElement('span');
            pill.className = 'vitality-pill';
            if (/endangered|extinct|critically|severely|moribund/i.test(row.value)) {
              pill.classList.add('is-endangered');
            } else if (/vulnerable|threatened|declining/i.test(row.value)) {
              pill.classList.add('is-vulnerable');
            }
            pill.textContent = row.value;
            valueSpan.appendChild(pill);
          } else {
            valueSpan.className = 'detail-value';
            valueSpan.textContent = row.value;
          }

div.appendChild(labelSpan);
div.appendChild(valueSpan);
statsContainer.appendChild(div);
});
activeLatLng = latlng || coordsByLanguage[fullName] || null;
detailZoomBtn.style.display = activeLatLng ? 'inline-block' : 'none';
detailCard.classList.remove('hidden');
detailCard.style.animation = 'none';
detailCard.offsetHeight;
detailCard.style.animation = '';
}
if (detailZoomBtn) {
detailZoomBtn.addEventListener('click', () => {
if (activeLatLng) {
map.flyTo(activeLatLng, Math.max(5, map.getZoom()), { duration: 0.7 });
}
});
}
function selectLanguage(lang, props, latlng) {
activeLanguage = lang;
allAreaLayers.forEach(l => l.setStyle({ fillOpacity: 0.12, weight: 0.8 }));
(areaLayersByLanguage[lang] || []).forEach(l => {
l.setStyle({
fillColor: getLanguageColor(l.feature.properties),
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
if (rec.svgText && rec.svgText.parentNode) {
rec.svgText.parentNode.appendChild(rec.svgText);
rec.svgText.classList.add('is-active');
rec.svgText.classList.remove('is-dimmed');
}
} else {
rec.circle.setStyle({
fillOpacity: 0.22,
weight: 1,
color: '#FAF8F5'
});
if (rec.svgText) {
rec.svgText.classList.remove('is-active');
rec.svgText.classList.add('is-dimmed');
}
}
});
openDetailCard(props, latlng);
}
function resetSelection() {
activeLanguage = null;
activeLatLng = null;
allAreaLayers.forEach(l => l.setStyle(defaultAreaStyle(l.feature)));
circleRecords.forEach(rec => {
rec.circle.setStyle({
fillOpacity: 0.56,
weight: 1.5,
color: '#FAF8F5'
});
if (rec.svgText) {
rec.svgText.classList.remove('is-active', 'is-dimmed');
}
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
selectLanguage(lang, meta, e.latlng);
});
}
}).addTo(map);
// ===== 2. GEOGRAPHIC CIRCLES WITH NATIVE SVG CENTERED TEXT =====
const sortedPoints = [...pointFeatures].sort(
(a, b) => getCircleMeters(b.properties) - getCircleMeters(a.properties)
);
sortedPoints.forEach(feature => {
const coords = feature.geometry.coordinates;
const latlng = L.latLng(coords[1], coords[0]);
const props = feature.properties;
const lang = props.language || '';
const radiusMeters = getCircleMeters(props);
const color = getLanguageColor(props);
const isMajor = radiusMeters >= 180000 || Boolean(areaLayersByLanguage[lang]);
const circle = L.circle(latlng, {
radius: radiusMeters,
fillColor: color,
fillOpacity: 0.56,
color: '#FAF8F5',
weight: 1.5,
opacity: 0.95
}).addTo(map);
const rec = {
lang: lang,
latlng: latlng,
isMajor: isMajor,
circle: circle,
svgText: null
};
circleRecords.push(rec);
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
selectLanguage(lang, props, latlng);
});
});
      function syncSvgLabels() {
        const svg = map.getPanes().overlayPane.querySelector('svg');
        if (!svg) return;

        const svgNS = ['http://', 'www.w3', '.org/2000/svg'].join('');

        let textGroup = svg.querySelector('#nyelva-label-layer');
        if (!textGroup) {
          textGroup = document.createElementNS(svgNS, 'g');
          textGroup.setAttribute('id', 'nyelva-label-layer');
          svg.appendChild(textGroup);
        } else {
          svg.appendChild(textGroup);
        }

        const zoom = map.getZoom();

        circleRecords.forEach(rec => {
          const shortName = rec.lang.replace(/\s*\(.*?\)\s*/g, '').trim();

          if (!rec.svgText) {
            const textEl = document.createElementNS(svgNS, 'text');
            textEl.textContent = shortName;
            textEl.setAttribute('text-anchor', 'middle');
            textEl.setAttribute('dominant-baseline', 'central');
            textEl.setAttribute('class', 'svg-circle-label');
            textGroup.appendChild(textEl);
            rec.svgText = textEl;
          }

          const pt = map.latLngToLayerPoint(rec.latlng);
          rec.svgText.setAttribute('x', pt.x);
          rec.svgText.setAttribute('y', pt.y);

          // Measure how wide this circle actually is on screen right now (in pixels)
          const radiusMeters = rec.circle.getRadius();
          const metersPerPixel =
            (40075016.686 * Math.abs(Math.cos((rec.latlng.lat * Math.PI) / 180))) /
            Math.pow(2, zoom + 8);
          const pixelDiameter = (radiusMeters * 2) / metersPerPixel;
          const approxTextWidth = shortName.length * 6.5;

          // Show label if clicked, OR if the circle is wide enough on screen to hold its name
          if (activeLanguage === rec.lang || pixelDiameter >= approxTextWidth * 0.72) {
            rec.svgText.style.display = '';
          } else {
            rec.svgText.style.display = 'none';
          }
        });
      }
map.on('viewreset moveend zoomend', syncSvgLabels);
syncSvgLabels();
// ===== 3. CLICK MAP BACKGROUND TO RESET =====
map.on('click', resetSelection);
})
.catch(err => console.error('GeoJSON load error:', err));
}).catch(err => console.error('Leaflet load error:', err));
