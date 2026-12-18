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

// Hand-drawn blob: a wobbly outline that is the same every time for a given language
function seeded(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) % 10000 / 10000; };
}
function blobLatLngs(center, meters, seed) {
  const R = seeded(seed);
  const ph = [R() * 6.28, R() * 6.28, R() * 6.28];
  const cosLat = Math.max(0.2, Math.cos(center.lat * Math.PI / 180));
  const pts = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * 2 * Math.PI;
    const r = meters * (1 + 0.14 * Math.sin(2 * a + ph[0]) + 0.09 * Math.sin(3 * a + ph[1]) +
      0.05 * Math.sin(5 * a + ph[2]) + (R() - 0.5) * 0.04);
    pts.push([center.lat + (r * Math.sin(a)) / 111320, center.lng + (r * Math.cos(a)) / (111320 * cosLat)]);
  }
  return pts;
}

const bounds = [[-90, -180], [90, 180]];
const map = L.map('map', { maxBounds: bounds, maxBoundsViscosity: 1.0, minZoom: 2, zoomSnap: 0.5, zoomDelta: 0.5, renderer: L.svg({ padding: 0.6 }) }).setView([20, 0], 2);

L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '&copy; OpenStreetMap contributors',
  maxZoom: 19
}).addTo(map);

// Hatched fills: one diagonal-line pattern per family color, so the shapes look pen-and-ink
const svgR = map.getRenderer({ options: {} });
const NS = 'http://www.w3.org/2000/svg';
const hatchDefs = document.createElementNS(NS, 'defs');
svgR._container.insertBefore(hatchDefs, svgR._container.firstChild);
const hatchIds = {};
function hatch(color) {
  if (!hatchIds[color]) {
    const id = 'hatch' + Object.keys(hatchIds).length;
    hatchIds[color] = id;
    const pat = document.createElementNS(NS, 'pattern');
    pat.setAttribute('id', id);
    pat.setAttribute('patternUnits', 'userSpaceOnUse');
    pat.setAttribute('width', 8);
    pat.setAttribute('height', 8);
    pat.setAttribute('patternTransform', 'rotate(40)');
    pat.innerHTML = '<rect width="8" height="8" fill="' + color + '" fill-opacity="0.14"/>' +
      '<line x1="0" y1="0" x2="0" y2="8" stroke="' + color + '" stroke-width="2.2" stroke-opacity="0.45"/>';
    hatchDefs.appendChild(pat);
  }
  return 'url(#' + hatchIds[color] + ')';
}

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
      if (window.gtag) gtag('event', 'select_language', { language_name: lang, page: 'map' });
      activeLanguage = lang;
      allAreaLayers.forEach(l => l.setStyle({ fillOpacity: 0.12, weight: 0.8 }));
      (areaLayersByLanguage[lang] || []).forEach(l => {
        l.setStyle({ fillColor: getLanguageColor(l.feature.properties), fillOpacity: 0.72, color: INK, weight: 2 });
        l.bringToFront();
      });
      circleRecords.forEach(rec => {
        if (rec.lang === lang) {
          rec.circle.setStyle({ fillOpacity: 1, weight: 2.8, color: INK });
          rec.inner.setStyle({ opacity: 1, color: INK });
          rec.circle.bringToFront();
          if (rec.svgText && rec.svgText.parentNode) {
            rec.svgText.parentNode.appendChild(rec.plate);
            rec.svgText.parentNode.appendChild(rec.svgText);
            rec.svgText.classList.add('is-active');
            rec.svgText.classList.remove('is-dimmed');
          }
        } else {
          rec.circle.setStyle({ fillOpacity: 0.25, weight: 1, color: PAPER });
          rec.inner.setStyle({ opacity: 0.15 });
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
        rec.circle.setStyle({ fillOpacity: 0.9, weight: 2, color: rec.color });
        rec.inner.setStyle({ opacity: 0.7, color: rec.color });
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

      const radiusMeters = getCircleMeters(props);
      const color = getLanguageColor(props);
      const circle = L.polygon(blobLatLngs(latlng, radiusMeters, lang), {
        fillColor: hatch(color),
        fillOpacity: 0.9,
        color: color,
        weight: 2,
        opacity: 0.95,
        className: 'lang-blob'
      }).addTo(map);
      // A second, dashed outline just inside the first, like a pen-drawn stamp
      const inner = L.polygon(blobLatLngs(latlng, radiusMeters * 0.84, lang + '~'), {
        fill: false, color: color, weight: 1, opacity: 0.7, dashArray: '4 3',
        interactive: false, className: 'lang-inner'
      }).addTo(map);

      circleRecords.push({ lang: lang, latlng: latlng, circle: circle, inner: inner, svgText: null, plate: null, radius: radiusMeters, color: color });

      circle.on('mouseover', () => {
        if (activeLanguage !== lang) circle.setStyle({ weight: 3, fillOpacity: 1 });
      });
      circle.on('mouseout', () => {
        if (activeLanguage !== lang) {
          circle.setStyle({ weight: activeLanguage ? 1 : 2, fillOpacity: activeLanguage ? 0.25 : 0.9 });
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
      const CHAR_W = 0.44; // average glyph width in em for the hand-lettered font

      // moves a label's lines to a point without rebuilding them
      function placeText(rec, x, y) {
        const fs = parseFloat(rec.svgText.style.fontSize);
        const n = rec.svgText.childNodes.length;
        rec.svgText.childNodes.forEach((t, i) => {
          t.setAttribute('x', x);
          t.setAttribute('y', y + (i - (n - 1) / 2) * fs * 0.95 + fs * 0.3);
        });
      }

      circleRecords.forEach(rec => {
        if (!rec.svgText) {
          rec.name = rec.lang.replace(/\s*\(.*?\)\s*/g, '').trim();
          rec.plate = document.createElementNS(svgNS, 'rect');
          rec.plate.setAttribute('class', 'label-plate');
          rec.plate.setAttribute('rx', 7);
          textGroup.appendChild(rec.plate);
          rec.svgText = document.createElementNS(svgNS, 'text');
          rec.svgText.setAttribute('text-anchor', 'middle');
          rec.svgText.setAttribute('class', 'svg-circle-label');
          textGroup.appendChild(rec.svgText);
        }
        const metersPerPixel =
          (40075016.686 * Math.abs(Math.cos((rec.latlng.lat * Math.PI) / 180))) / Math.pow(2, zoom + 8);
        const px = (rec.radius * 2) / metersPerPixel;
        const name = rec.name;

        // Fit the name to the blob: try one line, then every two-line split, keep the biggest
        let lines = [name];
        let fs = Math.min((px * 1.1) / (name.length * CHAR_W), px * 0.3);
        const words = name.split(' ');
        for (let i = 1; i < words.length; i++) {
          const a = words.slice(0, i).join(' ');
          const b = words.slice(i).join(' ');
          const f = Math.min((px * 1.1) / (Math.max(a.length, b.length) * CHAR_W), px * 0.24);
          if (f > fs * 1.15) { fs = f; lines = [a, b]; }
        }
        fs = Math.min(fs, 28);

        const active = activeLanguage === rec.lang;
        if (!active && fs < 6.5) { rec.svgText.style.display = 'none'; rec.plate.style.display = 'none'; return; }
        fs = Math.round(Math.max(fs, active ? 14 : 10.5) * 2) / 2;

        const pt = map.latLngToLayerPoint(rec.latlng);
        const key = lines.join('|') + '@' + fs;
        rec.svgText.style.display = '';
        if (rec.key !== key) {
          // only rebuild the lettering when the wording or size actually changes
          rec.key = key;
          rec.svgText.style.fontSize = fs + 'px';
          rec.svgText.textContent = '';
          lines.forEach(ln => {
            const t = document.createElementNS(svgNS, 'tspan');
            t.textContent = ln;
            rec.svgText.appendChild(t);
          });
          placeText(rec, 0, 0);
          const bb = rec.svgText.getBBox();
          rec.off = { x: bb.x - 6, y: bb.y - 1 };
          rec.plate.setAttribute('width', bb.width + 12);
          rec.plate.setAttribute('height', bb.height + 2);
        }
        placeText(rec, pt.x, pt.y);
        rec.plate.setAttribute('x', pt.x + rec.off.x);
        rec.plate.setAttribute('y', pt.y + rec.off.y);
        rec.plate.style.display = '';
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

    // 5. Search box
    const q = document.getElementById('q');
    const list = document.getElementById('names');
    if (q && list) {
      const keys = Object.keys(pointInfoByLanguage).sort();
      keys.forEach(n => { const o = document.createElement('option'); o.value = n; list.appendChild(o); });
      q.addEventListener('change', () => {
        const v = q.value.trim().toLowerCase();
        if (!v) return;
        const short = k => k.replace(/\s*\(.*?\)\s*/g, '').toLowerCase();
        const hit = keys.find(k => k.toLowerCase() === v) || keys.find(k => short(k) === v) ||
          keys.find(k => k.toLowerCase().includes(v));
        if (!hit) {
          q.classList.add('nf');
          setTimeout(() => q.classList.remove('nf'), 700);
          return;
        }
        selectLanguage(hit, pointInfoByLanguage[hit], coordsByLanguage[hit]);
        map.flyTo(coordsByLanguage[hit], Math.max(5, map.getZoom()), { duration: 0.8 });
        q.blur();
      });
    }
  })
  .catch(err => console.error('GeoJSON load error:', err));
