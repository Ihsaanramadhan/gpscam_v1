/* ======== GPS Map Camera Online ======== */

// --- State ---
let lat = 0, lng = 0;
let uploadedImage = null;
let currentStyle = 'Rounded Black Glass';
let videoStream = null;
let zoomLevel = 1;
let currentFacingMode = 'environment';
let watchId = null;

const styles = [
  'Rounded Black Glass',
  'Rounded White Glass',
  'Modern Black',
  'Classic White',
  'Minimalist Text',
  'Separated Boxes',
];

// --- DOM refs ---
const $ = id => document.getElementById(id);
const previewCanvas = $('previewCanvas');
const ctx = previewCanvas.getContext('2d');
const video = $('cameraStream');
const shutter = $('shutterBtn');
const switchBtn = $('switchBtn');
const downloadBtn = $('downloadBtn');
const gallery = $('templateGallery');
const statusEl = $('statusMsg');
const photoInput = $('photoInput');
const placeholderText = $('placeholderText');
const searchInput = $('searchInput');
const projectName = $('projectName');
const placeName = $('placeName');
const latInput = $('latInput');
const lngInput = $('lngInput');
const dateTimeInput = $('dateTimeInput');
const zoomSlider = $('zoomSlider');
const zoomVal = $('zoomVal');
const compressEnable = $('compressEnable');
const qualitySlider = $('qualitySlider');
const qualityVal = $('qualityVal');
const compressOptions = $('compressOptions');

// --- Init ---
let map = L.map('map', { zoomControl: false }).setView([20, 0], 2);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19,
  attribution: '© OSM',
}).addTo(map);

let marker = L.marker([20, 0], { draggable: true }).addTo(map);

updateTimestamp();
fetchCurrentLocation();
initGallery();

// --- Theme ---
function toggleTheme() {
  const html = document.documentElement;
  const current = html.getAttribute('data-theme') || 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  localStorage.setItem('gps-theme', next);
  if (uploadedImage) generateAll();
}

(function () {
  const saved = localStorage.getItem('gps-theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
})();

// --- Secure context check ---
if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
  showStatus('GPS & Camera require HTTPS or localhost for full functionality. Use "Choose Photo" and set location manually.', '#f59e0b');
}

// --- Timestamp ---
function updateTimestamp() {
  const now = new Date();
  const d = String(now.getDate()).padStart(2, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const y = now.getFullYear();
  const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
  const tz = 'UTC' + (now.getTimezoneOffset() <= 0 ? '+' : '-') +
    String(Math.abs(Math.floor(now.getTimezoneOffset() / 60))).padStart(2, '0') + ':' +
    String(Math.abs(now.getTimezoneOffset() % 60)).padStart(2, '0');
  dateTimeInput.value = `${d}/${m}/${y}, ${time} (${tz})`;
}

// --- Status ---
function showStatus(text, color) {
  statusEl.textContent = text;
  statusEl.style.color = color || 'var(--primary)';
  statusEl.classList.add('show');
  setTimeout(() => statusEl.classList.remove('show'), 3500);
}

// --- Template Gallery ---
function initGallery() {
  gallery.innerHTML = '';
  styles.forEach(s => {
    const div = document.createElement('div');
    div.className = `template-thumb ${s === currentStyle ? 'active' : ''}`;
    div.id = 'thumb-' + s.replace(/\s+/g, '-');
    const c = document.createElement('canvas');
    c.width = 400;
    c.height = 90;
    div.appendChild(c);
    const name = document.createElement('div');
    name.className = 'template-name';
    name.textContent = s;
    div.appendChild(name);
    div.onclick = () => {
      currentStyle = s;
      document.querySelectorAll('.template-thumb').forEach(el => el.classList.remove('active'));
      div.classList.add('active');
      generateAll();
    };
    gallery.appendChild(div);
  });
}

// --- Marker drag ---
marker.on('dragend', () => {
  const pos = marker.getLatLng();
  lat = pos.lat;
  lng = pos.lng;
  updateInputs();
  reverseGeocode(lat, lng);
  if (uploadedImage) generateAll();
});

// --- Map click ---
map.on('click', e => {
  lat = e.latlng.lat;
  lng = e.latlng.lng;
  marker.setLatLng([lat, lng]);
  updateInputs();
  reverseGeocode(lat, lng);
  if (uploadedImage) generateAll();
});

// --- Search ---
let searchTimeout = null;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(doSearch, 500);
});

searchInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    clearTimeout(searchTimeout);
    doSearch();
  }
});

function doSearch() {
  const q = searchInput.value.trim();
  if (!q) return;
  fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&limit=5`)
    .then(r => r.json())
    .then(data => {
      if (data && data.length > 0) {
        const r = data[0];
        lat = parseFloat(r.lat);
        lng = parseFloat(r.lon);
        marker.setLatLng([lat, lng]);
        map.setView([lat, lng], 15);
        updateInputs();
        placeName.value = r.display_name || 'Address unavailable';
        if (uploadedImage) generateAll();
      } else {
        showStatus('Location not found', '#ef4444');
      }
    })
    .catch(() => showStatus('Search failed', '#ef4444'));
}

// --- Manual lat/lng edit ---
latInput.addEventListener('change', () => {
  const v = parseFloat(latInput.value);
  if (isNaN(v)) return;
  lat = v;
  marker.setLatLng([lat, lng]);
  map.setView([lat, lng], map.getZoom());
  reverseGeocode(lat, lng);
  if (uploadedImage) generateAll();
});

lngInput.addEventListener('change', () => {
  const v = parseFloat(lngInput.value);
  if (isNaN(v)) return;
  lng = v;
  marker.setLatLng([lat, lng]);
  map.setView([lat, lng], map.getZoom());
  reverseGeocode(lat, lng);
  if (uploadedImage) generateAll();
});

// --- Zoom ---
zoomSlider.addEventListener('input', () => {
  zoomLevel = parseFloat(zoomSlider.value);
  zoomVal.textContent = Math.round(zoomLevel * 100) + '%';
  if (uploadedImage) generateAll();
});

// --- Compression toggle ---
compressEnable.addEventListener('change', () => {
  compressOptions.style.display = compressEnable.checked ? 'block' : 'none';
});

qualitySlider.addEventListener('input', () => {
  qualityVal.textContent = Math.round(qualitySlider.value * 100) + '%';
});

// --- Geolocation ---
function fetchCurrentLocation() {
  if (!navigator.geolocation) {
    placeName.value = 'GPS not available over HTTP. Set location manually on map.';
    return;
  }
  placeName.value = 'Pinpointing your location...';
  navigator.geolocation.getCurrentPosition(
    pos => {
      lat = pos.coords.latitude;
      lng = pos.coords.longitude;
      marker.setLatLng([lat, lng]);
      map.setView([lat, lng], 15);
      updateInputs();
      updateTimestamp();
      reverseGeocode(lat, lng);
    },
    err => {
      let msg = 'GPS error. Set location manually on map.';
      if (err.code === 1) msg = 'Location permission denied. Set location manually.';
      else if (err.code === 2) msg = 'GPS unavailable. Set location manually on map.';
      else if (err.code === 3) msg = 'GPS request timed out. Try again or set manually.';
      placeName.value = msg;
      showStatus(msg, '#f59e0b');
      if (lat === 0 && lng === 0) {
        lat = 51.505;
        lng = -0.09;
        marker.setLatLng([lat, lng]);
        map.setView([lat, lng], 4);
        updateInputs();
      }
    },
    { enableHighAccuracy: false, timeout: 30000, maximumAge: 120000 }
  );

  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = navigator.geolocation.watchPosition(
    pos => {
      lat = pos.coords.latitude;
      lng = pos.coords.longitude;
      marker.setLatLng([lat, lng]);
      updateInputs();
      updateTimestamp();
      if (!placeName.value || placeName.value.startsWith('GPS') || placeName.value.startsWith('Location')) {
        reverseGeocode(lat, lng);
      }
      if (uploadedImage) generateAll();
    },
    () => {
      setTimeout(() => {
        navigator.geolocation.getCurrentPosition(
          pos => {
            lat = pos.coords.latitude;
            lng = pos.coords.longitude;
            marker.setLatLng([lat, lng]);
            updateInputs();
            updateTimestamp();
            reverseGeocode(lat, lng);
            if (uploadedImage) generateAll();
          },
          () => {},
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
        );
      }, 5000);
    },
    { enableHighAccuracy: false, timeout: 30000, maximumAge: 10000 }
  );
}

function reverseGeocode(lat, lng) {
  fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1`, {
    headers: { 'Accept-Language': 'en' }
  })
    .then(r => r.json())
    .then(data => {
      placeName.value = data.display_name || 'Address unavailable';
    })
    .catch(() => {
      placeName.value = `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
    });
}

function updateInputs() {
  latInput.value = lat.toFixed(6);
  lngInput.value = lng.toFixed(6);
}

// --- Camera ---
async function initCamera() {
  if (videoStream) {
    videoStream.getTracks().forEach(t => t.stop());
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showStatus('Camera not available on this connection. Use "Choose Photo" or set location manually.', '#f59e0b');
    return;
  }
  try {
    fetchCurrentLocation();
    videoStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: currentFacingMode },
      audio: false,
    });
    video.srcObject = videoStream;
    video.style.display = 'block';
    previewCanvas.style.display = 'none';
    shutter.style.display = 'flex';
    switchBtn.style.display = 'flex';
    placeholderText.style.display = 'none';
    downloadBtn.style.display = 'none';
    gallery.style.display = 'none';
    uploadedImage = null;
  } catch (e) {
    showStatus('Camera error: ' + e.message, '#ef4444');
  }
}

function switchCamera() {
  currentFacingMode = currentFacingMode === 'environment' ? 'user' : 'environment';
  initCamera();
}

function takePhoto() {
  if (!videoStream) return;
  const temp = document.createElement('canvas');
  temp.width = video.videoWidth || 1920;
  temp.height = video.videoHeight || 1080;
  temp.getContext('2d').drawImage(video, 0, 0);
  uploadedImage = new Image();
  uploadedImage.onload = () => {
    video.style.display = 'none';
    shutter.style.display = 'none';
    switchBtn.style.display = 'none';
    previewCanvas.style.display = 'block';
    downloadBtn.style.display = 'flex';
    gallery.style.display = 'grid';
    if (videoStream) {
      videoStream.getTracks().forEach(t => t.stop());
      videoStream = null;
    }
    generateAll(true);
  };
  uploadedImage.src = temp.toDataURL();
}

// --- Photo Upload ---
photoInput.addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  showStatus('Loading photo & fetching GPS...', '#f59e0b');
  if (navigator.geolocation) {
    placeName.value = 'Pinpointing your location...';
    navigator.geolocation.getCurrentPosition(
      pos => {
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
        marker.setLatLng([lat, lng]);
        map.setView([lat, lng], 15);
        updateInputs();
        updateTimestamp();
        reverseGeocode(lat, lng);
        if (uploadedImage) generateAll(true);
      },
      () => {
        if (lat === 0 && lng === 0) {
          showStatus('GPS unavailable. Set location manually on map.', '#f59e0b');
        }
      },
      { enableHighAccuracy: false, timeout: 30000, maximumAge: 120000 }
    );
  }
  const reader = new FileReader();
  reader.onload = ev => {
    uploadedImage = new Image();
    uploadedImage.onload = () => {
      placeholderText.style.display = 'none';
      gallery.style.display = 'grid';
      previewCanvas.style.display = 'block';
      downloadBtn.style.display = 'flex';
      video.style.display = 'none';
      shutter.style.display = 'none';
      switchBtn.style.display = 'none';
      if (videoStream) {
        videoStream.getTracks().forEach(t => t.stop());
        videoStream = null;
      }
      generateAll(true);
    };
    uploadedImage.src = ev.target.result;
  };
  reader.readAsDataURL(file);
});

// --- Stamp Engine ---
let mapTileCache = {};

function getTileURL(z, x, y) {
  const subdomains = ['a', 'b', 'c'];
  const s = subdomains[(x + y) % subdomains.length];
  return `https://${s}.tile.openstreetmap.org/${z}/${x}/${y}.png`;
}

function latLngToTile(lat, lng, zoom) {
  const n = Math.pow(2, zoom);
  const x = Math.floor((lng + 180) / 360 * n);
  const latRad = lat * Math.PI / 180;
  const y = Math.floor((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n);
  return { x, y, z: zoom };
}

async function loadMapTile(lat, lng, zoom = 15) {
  const { x, y, z } = latLngToTile(lat, lng, zoom);
  const key = `${z}/${x}/${y}`;
  if (mapTileCache[key]) return mapTileCache[key];
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      mapTileCache[key] = img;
      resolve(img);
    };
    img.onerror = reject;
    img.src = getTileURL(z, x, y);
  });
}

async function generateAll(showNotify) {
  if (!uploadedImage) return;
  try {
    const mImg = await loadMapTile(lat, lng, 15);
    renderToCanvas(previewCanvas, currentStyle, mImg);
    styles.forEach(s => {
      const c = document.querySelector('#thumb-' + s.replace(/\s+/g, '-') + ' canvas');
      if (c) renderStampOnly(c, s, mImg);
    });
    if (showNotify) showStatus('Stamp updated successfully!', '#10b981');
  } catch (e) {
    // Map tile may fail; render without
    renderToCanvas(previewCanvas, currentStyle, null);
    styles.forEach(s => {
      const c = document.querySelector('#thumb-' + s.replace(/\s+/g, '-') + ' canvas');
      if (c) renderStampOnly(c, s, null);
    });
    if (showNotify) showStatus('Stamp updated (map unavailable)', '#f59e0b');
  }
}

function renderToCanvas(canvas, style, mapImg) {
  const iw = uploadedImage.naturalWidth;
  const ih = uploadedImage.naturalHeight;
  const cw = Math.round(iw * zoomLevel);
  const ch = Math.round(ih * zoomLevel);
  canvas.width = cw;
  canvas.height = ch;
  const c = canvas.getContext('2d');
  c.drawImage(uploadedImage, 0, 0, cw, ch);
  drawStamp(c, cw, ch, style, mapImg);
  canvas.style.width = '';
  canvas.style.height = '';
  canvas.style.maxWidth = '100%';
  canvas.style.maxHeight = '100%';
}

function renderStampOnly(canvas, style, mapImg) {
  const c = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  c.clearRect(0, 0, w, h);
  const isWhite = style.includes('White');
  c.fillStyle = isWhite ? '#f8fafc' : '#111827';
  c.fillRect(0, 0, w, h);
  drawStamp(c, w, h, style, mapImg, true);
}

function drawStamp(c, w, h, style, mapImg, isThumb) {
  const title = projectName.value.trim() || 'GPS MAP CAMERA';
  const addr = placeName.value || '';
  const ts = dateTimeInput.value || '';
  const coords = `${latInput.value || lat.toFixed(6)}N, ${lngInput.value || lng.toFixed(6)}E`;
  const showMap = mapImg && style !== 'Minimalist Text';

  const mapSize = isThumb ? 70 : 130;
  const pad = isThumb ? 8 : 14;
  const titleSize = isThumb ? 10 : 18;
  const labelSize = isThumb ? 7 : 11;
  const textSize = isThumb ? 8 : 14;
  const rowH = isThumb ? 14 : 24;
  const labelW = isThumb ? 28 : 52;

  let rows = 0;
  if (title) rows++;
  if (ts) rows++;
  if (coords) rows++;
  if (addr) rows++;

  if (rows === 0) return;

  const textAreaH = 6 + rows * rowH + 10;
  const mapH = showMap ? pad + mapSize + pad : 0;
  const cardH = Math.max(textAreaH + pad * 2, mapH + pad * 2, 50);
  const cardY = h - cardH;
  const textX = showMap ? pad + mapSize + pad + 8 : pad + 8;

  // Card background
  const cardBg = style.includes('White')
    ? 'rgba(255,255,255,0.85)'
    : style.includes('Separated')
      ? 'rgba(0,0,0,0.5)'
      : 'rgba(0,0,0,0.75)';

  if (style === 'Rounded Black Glass' || style === 'Rounded White Glass') {
    c.fillStyle = cardBg;
    roundRect(c, 8, cardY + 8, w - 16, cardH - 16, 12);
    c.fill();
  } else if (style === 'Modern Black' || style === 'Classic White') {
    c.fillStyle = style === 'Modern Black' ? 'rgba(0,0,0,0.8)' : 'rgba(255,255,255,0.9)';
    c.fillRect(0, cardY, w, cardH);
  } else if (style === 'Separated Boxes') {
    // Individual boxes drawn per row
  } else {
    c.fillStyle = 'rgba(0,0,0,0.7)';
    roundRect(c, 0, cardY, w, cardH, 0);
    c.fill();
  }

  // Map
  if (showMap && (style !== 'Separated Boxes')) {
    try {
      c.save();
      c.beginPath();
      roundRect(c, pad, cardY + pad, mapSize, mapSize, 8);
      c.clip();
      c.drawImage(mapImg, pad, cardY + pad, mapSize, mapSize);
      c.restore();
    } catch (_) {}
  }

  // Text rows
  if (style === 'Separated Boxes') {
    drawSeparatedBoxes(c, w, h, title, ts, coords, addr, pad, rowH, isThumb);
    return;
  }

  let y = cardY + pad + 6;

  if (title) {
    c.fillStyle = style.includes('White') ? '#1e293b' : '#ffffff';
    c.font = `bold ${titleSize}px -apple-system, sans-serif`;
    c.textBaseline = 'top';
    c.fillText(title.toUpperCase(), textX, y);
    y += rowH + 2;
  }

  if (ts) {
    const tColor = style.includes('White') ? '#475569' : 'rgba(255,255,255,0.7)';
    c.fillStyle = tColor;
    c.font = `bold ${labelSize}px -apple-system, sans-serif`;
    c.textBaseline = 'top';
    c.fillText('DATE', textX, y + 2);
    c.fillStyle = style.includes('White') ? '#1e293b' : '#ffffff';
    c.font = `${textSize}px -apple-system, sans-serif`;
    c.fillText(ts, textX + labelW, y);
    y += rowH;
  }

  if (coords) {
    const tColor = style.includes('White') ? '#475569' : 'rgba(255,255,255,0.7)';
    c.fillStyle = tColor;
    c.font = `bold ${labelSize}px -apple-system, sans-serif`;
    c.textBaseline = 'top';
    c.fillText('GPS', textX, y + 2);
    c.fillStyle = style.includes('White') ? '#1e293b' : '#ffffff';
    c.font = `${textSize}px -apple-system, sans-serif`;
    c.fillText(coords, textX + labelW, y);
    y += rowH;
  }

  if (addr) {
    const tColor = style.includes('White') ? '#475569' : 'rgba(255,255,255,0.7)';
    c.fillStyle = tColor;
    c.font = `bold ${labelSize}px -apple-system, sans-serif`;
    c.textBaseline = 'top';
    c.fillText('ADDR', textX, y + 2);
    c.fillStyle = style.includes('White') ? '#1e293b' : '#ffffff';
    c.font = `${textSize}px -apple-system, sans-serif`;
    const maxW = w - textX - labelW - 20;
    const txt = truncate(c, addr, maxW);
    c.fillText(txt, textX + labelW, y);
  }
}

function drawSeparatedBoxes(c, w, h, title, ts, coords, addr, pad, rowH, isThumb) {
  const rows = [];
  if (title) rows.push({ label: '', value: title.toUpperCase(), big: true });
  if (ts) rows.push({ label: 'DATE', value: ts });
  if (coords) rows.push({ label: 'GPS', value: coords });
  if (addr) rows.push({ label: 'ADDR', value: addr });

  const boxW = w - pad * 2;
  const boxH = rowH + 10;
  const totalH = rows.length * (boxH + 4);
  let y = h - totalH - pad - 8;

  rows.forEach(row => {
    c.fillStyle = 'rgba(0,0,0,0.65)';
    roundRect(c, pad, y, boxW, boxH, 6);
    c.fill();

    if (row.big) {
      c.fillStyle = '#ffffff';
      c.font = `bold ${isThumb ? 10 : 16}px -apple-system, sans-serif`;
      c.textBaseline = 'middle';
      c.fillText(row.value, pad + 8, y + boxH / 2);
    } else {
      c.fillStyle = 'rgba(255,255,255,0.5)';
      c.font = `bold ${isThumb ? 6 : 10}px -apple-system, sans-serif`;
      c.textBaseline = 'middle';
      c.fillText(row.label, pad + 8, y + boxH / 2);
      c.fillStyle = '#ffffff';
      c.font = `${isThumb ? 7 : 13}px -apple-system, sans-serif`;
      const lw = isThumb ? 24 : 48;
      const maxW = boxW - lw - 16;
      c.fillText(truncate(c, row.value, maxW), pad + 12 + lw, y + boxH / 2);
    }
    y += boxH + 4;
  });
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

function truncate(c, text, maxW) {
  if (c.measureText(text).width <= maxW) return text;
  let t = text;
  while (c.measureText(t + '...').width > maxW && t.length > 0) {
    t = t.slice(0, -1);
  }
  return t + '...';
}

// --- Download ---
function downloadImage() {
  if (!uploadedImage) return;
  const compressed = compressEnable.checked;
  const quality = compressed ? parseFloat(qualitySlider.value) : 0.95;
  const mimeType = compressed ? 'image/jpeg' : 'image/png';
  const dataURL = previewCanvas.toDataURL(mimeType, quality);
  const link = document.createElement('a');
  link.download = `GPS_${Date.now()}.${compressed ? 'jpg' : 'png'}`;
  link.href = dataURL;
  link.click();
  showStatus('Photo downloaded!', '#10b981');
}

// --- Window resize ---
window.addEventListener('resize', () => {
  if (uploadedImage) generateAll();
});
