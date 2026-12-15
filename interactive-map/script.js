const PAPER = '#E4ECE8';
const INK = '#10283D';

const closeAtlasNoteBtn = document.getElementById('closeAtlasNote');
const atlasNote = document.getElementById('atlasNote');
if (closeAtlasNoteBtn && atlasNote) {
  closeAtlasNoteBtn.addEventListener('click', () => atlasNote.remove());
}

const detailCard = document.getElementById('langDetailCard');
const closeDetailBtn = document.getElementById('closeDetailCard');
const detailZoomBtn = document.getElementById('detailZoomBtn');
const detailForestBtn = document.getElementById('detailForestBtn');

function parseSpeakerCount(props) {
  if (typeof props.speakers === 'number') return props.speakers;
  const match = (props.description || '').match(/Speakers:\s*~?\s*([\d.,]+)\s*(k|m|million|b|billion)?/i);
  if (!match) return 100000;
  let num = parseFloat(match[1].replace(/,/g, ''));
  const unit = (match[2] || '').toLowerCase();
  if (unit === 'k') num *= 1e3;
  else if (unit === 'm' || unit === 'million') num *= 1e6;
  else if (unit === 'b' || unit === 'billion') num *= 1e9;
  return num;
}

function formatSpeakerShort(num) {
  if (num >= 1e9) return (num / 1e9).toFixed(1).replace(/\.0$/, '') + 'B speakers';
  if (num >= 1e6) return (num / 1e6).toFixed(1).replace(/\.0$/, '') + 'M speakers';
  if (num >= 1e3) return Math.round(num / 1e3) + 'k speakers';
  return num.toLocaleString() + ' speakers';
}

function normalizeFamilyKey(rawFamily) {
  return (rawFamily || 'Other').replace(/\blanguages?\b/gi, '').trim().toLowerCase();
}

function buildFamilyColorMap(features) {
  const keys = Array.from(new Set(features.map(f => normalizeFamilyKey(f.properties.family)))).sort();
  const colorMap = {};
  keys.forEach((key, i) => {
    const hue = Math.round((i * 137.508 + 18) % 360);
    colorMap[key] = 'hsl(' + hue + ', ' + (54 + (i % 3) * 6) + '%, ' + (42 + (i % 2) * 5) + '%)';
  });
  return colorMap;
}

function getCircleMeters(props) {
  if (typeof props.radius === 'number' && props.radius > 0) {
    return props.radius <= 2000 ? props.radius * 1000 : props.radius;
  }
  const minMeters = 12000;
  const maxMeters = 135000;
  const logVal = Math.log10(Math.max(500, parseSpeakerCount(props)));
  const normalized = Math.max(0, Math.min(1, (logVal - 2.7) / 6.3));
  return Math.round(minMeters + normalized * (maxMeters - minMeters));
}

function getNativeSamplePhrase(props) {
  const raw = props.sample || props.sample_phrase || props.greeting || '';
  return raw ? String(raw).replace(/\s*\(.*?\)\s*/g, '').trim() : '';
}

function buildDetailRows(props) {
  const rows = [];
  const lines = (props.description || '')
    .split(/<br\s*\/?>/i)
    .map(line => line.replace(/<[^>]*>/g, '').trim())
    .filter(Boolean);

  lines.forEach(line => {
    const i = line.indexOf(':');
    if (i === -1) return;
    const label = line.slice(0, i).trim();
    const value = line.slice(i + 1).replace(/^:\s*/, '').trim();
    if (label && value && !/speakers/i.test(label)) {
      rows.push({
        label: /ancestry/i.test(label) ? 'Ancestry' : label,
        value: value,
        isVitality: /vitality|status/i.test(label),
        isLong: value.length > 34
      });
    }
  });

  if (!rows.some(r => r.isVitality)) {
    rows.push({
      label: 'Vitality',
      value: String(props.vitality || props.status || 'Safe / Vigorous').trim(),
      isVitality: true,
      isLong: false
    });
  }
  return rows;
}

const bounds = [[-90, -180], [90, 180]];
const map = L.map('map', { maxBounds: bounds, maxBoundsViscosity: 1.0, minZoom: 2 }).setView([20, 0], 2);

L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap contributors',
  maxZoom: 19
}).addTo(map);

fetch('data/languages.geojson')
  .then(res => res.json())
  .then(data => {
    const familyColors = buildFamilyColorMap(data.features);

    function getLanguageColor(props) {
      if (props.color && typeof props.color === 'string') return props.color.trim();
      return familyColors[normalizeFamilyKey(props.family)] || '#2A7F78';
    }

    const pointFeatures = data.features.filter(f => f.properties.kind === 'point');
    const rankedBySpeakers = [...pointFeatures].sort(
      (a, b) => parseSpeakerCount(b.properties) - parseSpeakerCount(a.properties)
    );
    const maxSpeakers = Math.max(...rankedBySpeakers.map(f => parseSpeakerCount(f.properties)), 1);
    const rankByLanguage = {};
    rankedBySpeakers.forEach((f, idx) => { rankByLanguage[f.properties.language] = idx + 1; });

    const countBadge = document.getElementById('langCountBadge');
    if (countBadge) countBadge.textContent = pointFeatures.length + ' languages mapped';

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
      color: PAPER,
      weight: 1,
      fillColor: getLanguageColor(feature.properties),
      fillOpacity: 0.34
    });

    function openDetailCard(props, latlng) {
      const fullName = props.language || 'Unknown language';
      const shortName = fullName.replace(/\s*\(.*?\)\s*/g, '').trim();
      const nativeMatch = fullName.match(/\((.*?)\)/);
      const family = props.family || 'Language';
      const color = getLanguageColor(props);
      const speakers = parseSpeakerCount(props);
      const rank = rankByLanguage[fullName];

      document.getElementById('detailAccentBar').style.backgroundColor = color;
      const familyEl = document.getElementById('detailFamily');
      familyEl.textContent = family;
      familyEl.style.backgroundColor = PAPER;
      familyEl.style.color = color;
      familyEl.style.border = '1px solid ' + color;

      document.getElementById('detailTitle').textContent = shortName;
      document.getElementById('detailNative').textContent = nativeMatch ? nativeMatch[1] : '';

      const sampleBox = document.getElementById('detailSampleBox');
      const phrase = getNativeSamplePhrase(props);
      if (phrase) {
        sampleBox.style.borderLeftColor = color;
        document.getElementById('detailSampleText').textContent = phrase;
        sampleBox.classList.remove('hidden');
      } else {
        sampleBox.classList.add('hidden');
      }

      document.getElementById('detailSpeakerHeadline').textContent = formatSpeakerShort(speakers);
      document.getElementById('detailRankBadge').textContent =
        rank ? 'Rank ' + rank + ' of ' + pointFeatures.length : '';
      const pct = Math.max(6, Math.round(Math.pow(speakers / maxSpeakers, 0.32) * 100));
      const meterFill = document.getElementById('detailMeterFill');
      meterFill.style.width = '0%';
      meterFill.style.backgroundColor = color;
      requestAnimationFrame(() => { meterFill.style.width = pct + '%'; });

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
          if (/endangered|extinct|critically|severely|moribund/i.test(row.value)) pill.classList.add('is-endangered');
          else if (/vulnerable|threatened|declining/i.test(row.value)) pill.classList.add('is-vulnerable');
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
      if (detailForestBtn) {
        detailForestBtn.href = '../language-tree/index.html#' + encodeURIComponent(fullName);
      }
      detailCard.classList.remove('hidden');
      detailCard.style.animation = 'none';
      detailCard.offsetHeight;
      detailCard.style.animation = '';
    }

    if (detailZoomBtn) {
      detailZoomBtn.addEventListener('click', () => {
        if (activeLatLng) map.flyTo(activeLatLng, Math.max(5, map.getZoom()), { duration: 0.7 });
      });
    }

    function selectLanguage(lang, props, latlng) {
      activeLanguage = lang;
      allAreaLayers.forEach(l => l.setStyle({ fillOpacity: 0.12, weight: 0.8 }));
      (areaLayersByLanguage[lang] || []).forEach(l => {
        l.setStyle({ fillColor: getLanguageColor(l.feature.properties), fillOpacity: 0.72, color: INK, weight: 2 });
        l.bringToFront();
      });
      circleRecords.forEach(rec => {
        if (rec.lang === lang) {
          rec.circle.setStyle({ fillOpacity: 0.82, weight: 2.5, color: INK });
          rec.circle.bringToFront();
          if (rec.svgText && rec.svgText.parentNode) {
            rec.svgText.parentNode.appendChild(rec.svgText);
            rec.svgText.classList.add('is-active');
            rec.svgText.classList.remove('is-dimmed');
          }
        } else {
          rec.circle.setStyle({ fillOpacity: 0.22, weight: 1, color: PAPER });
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
        rec.circle.setStyle({ fillOpacity: 0.56, weight: 1.5, color: PAPER });
        if (rec.svgText) rec.svgText.classList.remove('is-active', 'is-dimmed');
      });
      detailCard.classList.add('hidden');
      if (location.hash) history.replaceState(null, '', location.pathname);
    }

    if (closeDetailBtn) closeDetailBtn.addEventListener('click', resetSelection);

    // 1. Area polygons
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

    // 2. Circles (largest first so small ones stay clickable on top)
    const sortedPoints = [...pointFeatures].sort(
      (a, b) => getCircleMeters(b.properties) - getCircleMeters(a.properties)
    );
    sortedPoints.forEach(feature => {
      const coords = feature.geometry.coordinates;
      const latlng = L.latLng(coords[1], coords[0]);
      const props = feature.properties;
      const lang = props.language || '';

      const circle = L.circle(latlng, {
        radius: getCircleMeters(props),
        fillColor: getLanguageColor(props),
        fillOpacity: 0.56,
        color: PAPER,
        weight: 1.5,
        opacity: 0.95
      }).addTo(map);

      circleRecords.push({ lang: lang, latlng: latlng, circle: circle, svgText: null });

      circle.on('mouseover', () => {
        if (activeLanguage !== lang) circle.setStyle({ weight: 2.5, fillOpacity: 0.8 });
      });
      circle.on('mouseout', () => {
        if (activeLanguage !== lang) {
          circle.setStyle({ weight: activeLanguage ? 1 : 1.5, fillOpacity: activeLanguage ? 0.22 : 0.56 });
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
      const svgNS = 'http://www.w3.org/2000/svg';

      let textGroup = svg.querySelector('#nyelva-label-layer');
      if (!textGroup) {
        textGroup = document.createElementNS(svgNS, 'g');
        textGroup.setAttribute('id', 'nyelva-label-layer');
      }
      svg.appendChild(textGroup);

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

        const metersPerPixel =
          (40075016.686 * Math.abs(Math.cos((rec.latlng.lat * Math.PI) / 180))) / Math.pow(2, zoom + 8);
        const pixelDiameter = (rec.circle.getRadius() * 2) / metersPerPixel;
        const approxTextWidth = shortName.length * 6.5;
        rec.svgText.style.display =
          activeLanguage === rec.lang || pixelDiameter >= approxTextWidth * 0.72 ? '' : 'none';
      });
    }
    map.on('viewreset moveend zoomend', syncSvgLabels);
    syncSvgLabels();

    // 3. Click the map background to reset
    map.on('click', resetSelection);

    // 4. Open a language from a link such as map/index.html#Hungarian (Magyar)
    function jumpToHash() {
      const name = decodeURIComponent(location.hash.slice(1));
      if (!name || !pointInfoByLanguage[name]) return;
      selectLanguage(name, pointInfoByLanguage[name], coordsByLanguage[name]);
      map.flyTo(coordsByLanguage[name], 5, { duration: 0.8 });
    }
    jumpToHash();
    window.addEventListener('hashchange', jumpToHash);
  })
  .catch(err => console.error('GeoJSON load error:', err));
