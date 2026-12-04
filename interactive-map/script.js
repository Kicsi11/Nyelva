// 1. Wire up the close button immediately
const closeAtlasNoteBtn = document.getElementById('closeAtlasNote');
const atlasNote = document.getElementById('atlasNote');
if (closeAtlasNoteBtn && atlasNote) {
  closeAtlasNoteBtn.addEventListener('click', () => {
    atlasNote.remove();
  });
}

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
  if (!match) return 100000; // fallback if missing

  let num = parseFloat(match[1].replace(/,/g, ''));
  const unit = (match[2] || '').toLowerCase();

  if (unit === 'k') num *= 1_000;
  else if (unit === 'm' || unit === 'million') num *= 1_000_000;
  else if (unit === 'b' || unit === 'billion') num *= 1_000_000_000;

  return num;
}

// 4. Convert speaker count to a balanced visual radius (in pixels)
function getCircleRadius(speakers) {
  const minRadius = 5;
  const maxRadius = 34;
  // Square-root scale so circle area reflects speaker count cleanly
  const scaled = Math.sqrt(speakers / 100000) * 3.2;
  return Math.max(minRadius, Math.min(maxRadius, Math.round(scaled)));
}

// Color palette by language family (fallback if feature has no color)
const familyColors = {
  'Indo-European': '#2B5B84',
  'Germanic': '#2B5B84',
  'Slavic': '#4A6FA5',
  'Romance': '#3B7A57',
  'Sino-Tibetan': '#B85042',
  'Niger-Congo': '#C87D32',
  'Semitic': '#8C4A6E',
  'Mongolic': '#5C7650',
  'Iroquoian': '#9E5B40',
  'Chukotko-Kamchatkan': '#6B5B95',
  'Isolate': '#1E4D3B'
};

function getLanguageColor(props) {
  if (props.color) return props.color;
  const family = props.family || '';
  for (const key of Object.keys(familyColors)) {
    if (family.toLowerCase().includes(key.toLowerCase())) {
      return familyColors[key];
    }
  }
  return '#1E4D3B';
}

Promise.all([
  loadTag('link', {
    rel: 'stylesheet',
    href: cdnHost + '/leaflet@1.9.4/dist/leaflet.css'
  }),
  loadTag('link', {
    rel: 'stylesheet',
    href: fontHost + '/css2?family=Newsreader:wght@500;600&family=Plus+Jakarta+Sans:wght@400;500;600&display=swap'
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

  const defaultAreaStyle = feature => ({
    color: '#FAF8F5',
    weight: 1,
    fillColor: getLanguageColor(feature.properties),
    fillOpacity: 0.45
  });

  const dimmedAreaStyle = {
    fillOpacity: 0.18,
    color: '#FAF8F5',
    weight: 0.8
  };

  const activeAreaStyle = {
    fillOpacity: 0.78,
    color: '#1E4D3B',
    weight: 2
  };

  fetch('data/languages.geojson')
    .then(res => res.json())
    .then(data => {
      const areaLayersByLanguage = {};
      const allAreaLayers = [];
      const circleLayersByLanguage = {};
      const allCircleLayers = [];
      const pointInfoByLanguage = {};

      // Update the intro card count dynamically to match whatever GeoJSON is loaded
      const pointFeatures = data.features.filter(f => f.properties.kind === 'point');
      const countBadge = document.querySelector('.atlas-note-eyebrow');
      if (countBadge && pointFeatures.length > 0) {
        countBadge.textContent = `${pointFeatures.length} Languages Mapped`;
      }

      pointFeatures.forEach(f => {
        pointInfoByLanguage[f.properties.language] = f.properties;
      });

      function buildPopupHTML(props) {
        const lang = props.language || 'Unknown Language';
        const family = props.family || 'Language';
        const desc = props.description || '';
        return `
          <div>
            <span class="popup-eyebrow">${family}</span>
            <h3 class="popup-title">${lang}</h3>
            ${desc ? `<p class="popup-desc">${desc}</p>` : ''}
          </div>
        `;
      }

      function highlightLanguage(lang) {
        allAreaLayers.forEach(l => l.setStyle(dimmedAreaStyle));
        (areaLayersByLanguage[lang] || []).forEach(l => {
          l.setStyle(activeAreaStyle);
          l.bringToFront();
        });

        allCircleLayers.forEach(c => c.setStyle({ fillOpacity: 0.25, weight: 1 }));
        (circleLayersByLanguage[lang] || []).forEach(c => {
          c.setStyle({ fillOpacity: 0.85, weight: 2.5, color: '#1C1917' });
          c.bringToFront();
        });
      }

      function resetAllStyles() {
        allAreaLayers.forEach(l => l.setStyle(defaultAreaStyle(l.feature)));
        allCircleLayers.forEach(c => c.setStyle({
          fillOpacity: 0.55,
          weight: 1.5,
          color: '#FAF8F5'
        }));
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
          layer.bindPopup(buildPopupHTML(meta), { maxWidth: 280 });

          layer.on('click', e => {
            L.DomEvent.stopPropagation(e);
            highlightLanguage(lang);
            layer.openPopup(e.latlng);
          });
        }
      }).addTo(map);

      // ===== 2. PROPORTIONAL CIRCLES (Sorted largest -> smallest so small ones stay on top) =====
      const sortedPoints = {
        type: 'FeatureCollection',
        features: [...pointFeatures].sort(
          (a, b) => parseSpeakerCount(b.properties) - parseSpeakerCount(a.properties)
        )
      };

      L.geoJSON(sortedPoints, {
        pointToLayer: (feature, latlng) => {
          const speakers = parseSpeakerCount(feature.properties);
          const radius = getCircleRadius(speakers);
          const fill = getLanguageColor(feature.properties);

          return L.circleMarker(latlng, {
            radius: radius,
            fillColor: fill,
            color: '#FAF8F5',
            weight: 1.5,
            opacity: 0.9,
            fillOpacity: 0.55
          });
        },
        onEachFeature: (feature, layer) => {
          const lang = feature.properties.language;
          if (!circleLayersByLanguage[lang]) circleLayersByLanguage[lang] = [];
          circleLayersByLanguage[lang].push(layer);
          allCircleLayers.push(layer);

          // Subtle hover feedback
          layer.on('mouseover', () => {
            layer.setStyle({ weight: 2.5, fillOpacity: 0.78 });
          });
          layer.on('mouseout', () => {
            layer.setStyle({ weight: 1.5, fillOpacity: 0.55 });
          });

          layer.on('click', e => {
            L.DomEvent.stopPropagation(e);
            highlightLanguage(lang);
          });

          layer.bindPopup(buildPopupHTML(feature.properties), { maxWidth: 280 });
        }
      }).addTo(map);

      // ===== 3. CLICK MAP TO RESET =====
      map.on('click', resetAllStyles);
    })
    .catch(err => console.error('GeoJSON load error:', err));
}).catch(err => console.error('Leaflet load error:', err));
