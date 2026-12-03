// 1. Wire up the close button immediately so it always works
const closeAtlasNoteBtn = document.getElementById('closeAtlasNote');
const atlasNote = document.getElementById('atlasNote');
if (closeAtlasNoteBtn && atlasNote) {
  closeAtlasNoteBtn.addEventListener('click', () => {
    atlasNote.remove();
  });
}

// 2. Helper to inject CSS & JS safely without broken URLs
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
const tileHost = ['https://{s}.basemaps.cartocdn', '.com'].join('');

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
  // 3. Initialize the map once Leaflet is ready
  const bounds = [[-90, -180], [90, 180]];
  const map = L.map('map', {
    maxBounds: bounds,
    maxBoundsViscosity: 1.0,
    minZoom: 2
  }).setView([20, 0], 2);

  L.tileLayer(tileHost + '/light_all/{z}/{x}/{y}{r}.png', {
    attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
    subdomains: 'abcd',
    maxZoom: 19
  }).addTo(map);

  const defaultAreaStyle = feature => ({
    color: '#FAF8F5',
    weight: 1,
    fillColor: feature.properties.color || '#A8A29E',
    fillOpacity: 0.58
  });

  const dimmedAreaStyle = {
    fillOpacity: 0.25,
    color: '#FAF8F5',
    weight: 0.8
  };

  const activeAreaStyle = {
    fillOpacity: 0.82,
    color: '#1E4D3B',
    weight: 2
  };

  // 4. Load GeoJSON data
  fetch('data/languages.geojson')
    .then(res => res.json())
    .then(data => {
      const areaLayersByLanguage = {};
      const allAreaLayers = [];

      L.geoJSON(data, {
        filter: f => f.properties.kind === 'area',
        style: defaultAreaStyle,
        onEachFeature: (feature, layer) => {
          const lang = feature.properties.language;
          if (!areaLayersByLanguage[lang]) areaLayersByLanguage[lang] = [];
          areaLayersByLanguage[lang].push(layer);
          allAreaLayers.push(layer);
        }
      }).addTo(map);

      L.geoJSON(data, {
        filter: f => f.properties.kind === 'point',
        pointToLayer: (feature, latlng) => {
          const diamondSVG = `
            <svg width="16" height="16" viewBox="0 0 24 24">
              <polygon
                points="12,1 23,12 12,23 1,12"
                fill="#1C1917"
                stroke="#FAF8F5"
                stroke-width="2.5"
              />
            </svg>
          `;
          return L.marker(latlng, {
            icon: L.divIcon({
              html: diamondSVG,
              className: 'nyelva-diamond-marker',
              iconSize: L.point(16, 16),
              iconAnchor: L.point(8, 8),
              popupAnchor: L.point(0, -8)
            })
          });
        },
        onEachFeature: (feature, layer) => {
          const lang = feature.properties.language;
          const family = feature.properties.family || 'Language';
          const desc = feature.properties.description || '';

          layer.on('click', e => {
            L.DomEvent.stopPropagation(e);
            allAreaLayers.forEach(l => l.setStyle(dimmedAreaStyle));
            (areaLayersByLanguage[lang] || []).forEach(l => {
              l.setStyle(activeAreaStyle);
              l.bringToFront();
            });
          });

          layer.bindPopup(`
            <div>
              <span class="popup-eyebrow">${family}</span>
              <h3 class="popup-title">${lang}</h3>
              ${desc ? `<p class="popup-desc">${desc}</p>` : ''}
            </div>
          `, { maxWidth: 280 });
        }
      }).addTo(map);

      map.on('click', () => {
        allAreaLayers.forEach(l => l.setStyle(defaultAreaStyle(l.feature)));
      });
    })
    .catch(err => console.error('GeoJSON load error:', err));
}).catch(err => console.error('Leaflet load error:', err));
