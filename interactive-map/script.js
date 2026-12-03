// Set map bounds
const bounds = [[-90, -180], [90, 180]];
const map = L.map('map', {
  maxBounds: bounds,
  maxBoundsViscosity: 1.0,
  minZoom: 2
}).setView([20, 0], 2);

// Muted cartographic basemap so language regions stand out cleanly
const tileUrl = 'https://{s}.basemaps.cartocdn.com' + '/light_all/{z}/{x}/{y}{r}.png';
L.tileLayer(tileUrl, {
  attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
  subdomains: 'abcd',
  maxZoom: 19
}).addTo(map);

// Dismissible Atlas Intro Card
const closeAtlasNoteBtn = document.getElementById('closeAtlasNote');
const atlasNote = document.getElementById('atlasNote');
if (closeAtlasNoteBtn && atlasNote) {
  closeAtlasNoteBtn.addEventListener('click', () => {
    atlasNote.classList.add('hidden');
  });
}

// Shared polygon styles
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

// Load GeoJSON
fetch('data/languages.geojson')
  .then(res => res.json())
  .then(data => {

    // ===== AREAS =====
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

    // ===== POINTS (REAL DIAMONDS) =====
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

          // Dim non-selected regions so the chosen language stands out
          allAreaLayers.forEach(l => l.setStyle(dimmedAreaStyle));

          // Highlight selected language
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

    // ===== CLICK MAP TO RESET =====
    map.on('click', () => {
      allAreaLayers.forEach(l => l.setStyle(defaultAreaStyle(l.feature)));
    });

  })
  .catch(err => console.error(err));
