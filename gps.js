(function () {
  const VILLA_LAT = 4.1420;
  const VILLA_LNG = -73.6350;

  function getTarifaCfg() {
    const min = Number(state.config?.tarifaMinima || 8000);
    const km = Number(state.config?.tarifaKm || 2050);
    const recargo = state.config?.recargoActivo ? Number(state.config?.recargoMonto || 0) : 0;
    const motivo = state.config?.recargoMotivo || 'Lluvia / Nocturno';
    return { min, km, recargo, motivo };
  }

  function redondearMil(valor, minBase) {
    const base = minBase || getTarifaCfg().min;
    return Math.max(base, Math.round(valor / 1000) * 1000);
  }

  // Motor de Audio Fuerte (Web Audio API) + Desbloqueo en primer toque
  let sharedAudioCtx = null;
  function getAudioCtx() {
    if (!sharedAudioCtx) sharedAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
    return sharedAudioCtx;
  }
  document.addEventListener('touchstart', () => { try { getAudioCtx(); } catch (e) {} }, { once: true });
  document.addEventListener('click', () => { try { getAudioCtx(); } catch (e) {} }, { once: true });

  // Tono LARGO, FUERTE y ÚNICO para el Domiciliario (~3 segundos)
  window.sonarAlertaDomiciliario = function () {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try { navigator.vibrate && navigator.vibrate([450, 150, 450, 150, 700]); } catch (e) {}
    try {
      const ctx = getAudioCtx(), t = ctx.currentTime;
      const notas = [880, 1175, 880, 1175, 1397, 1175, 1397, 1568, 880, 1397, 1568];
      notas.forEach((freq, i) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t + i * 0.26);
        gain.gain.setValueAtTime(0.32, t + i * 0.26);
        gain.gain.exponentialRampToValueAtTime(0.01, t + i * 0.26 + 0.24);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(t + i * 0.26); osc.stop(t + i * 0.26 + 0.25);
      });
    } catch (e) {}
  };

  // Tono SENCILLO pero FUERTE para el Gerente (Doble timbre de mostrador)
  window.sonarAlertaGerente = function () {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try { navigator.vibrate && navigator.vibrate([250, 120, 250]); } catch (e) {}
    try {
      const ctx = getAudioCtx(), t = ctx.currentTime;
      [1046, 1318, 1046, 1318].forEach((freq, i) => {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t + i * 0.28);
        gain.gain.setValueAtTime(0.45, t + i * 0.28);
        gain.gain.exponentialRampToValueAtTime(0.005, t + i * 0.28 + 0.26);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(t + i * 0.28); osc.stop(t + i * 0.28 + 0.27);
      });
    } catch (e) {}
  };

  // Reemplazar beep genérico para no pisar los tonos personalizados
  window.reproducirSonido = function (freq = 880) {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try {
      const ctx = getAudioCtx(), osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.3);
    } catch (e) {}
  };

  // Mantener pantalla despierta (Wake Lock) para repartidores
  let wakeLockObj = null;
  window.toggleWakeLockMoto = async function () {
    const btn = document.getElementById('btn-moto-wakelock');
    if (wakeLockObj) {
      try { await wakeLockObj.release(); } catch (e) {}
      wakeLockObj = null;
      if (btn) btn.textContent = '🌙 Pantalla Normal';
      toast('Pantalla en modo normal', 'info');
      return;
    }
    if (!('wakeLock' in navigator)) return toast('Tu navegador bloquea pantalla siempre activa', 'warning');
    try {
      wakeLockObj = await navigator.wakeLock.request('screen');
      if (btn) btn.textContent = '⚡ Pantalla Siempre Activa';
      toast('⚡ Radar activo: la pantalla no se apagará', 'success');
    } catch (e) { toast('No se pudo activar pantalla despierta', 'error'); }
  };

  const LUGARES_VILLA = [
    { nombre: 'C.C. Viva', lat: 4.1260, lng: -73.6373, dir: 'C.C. Viva Villavicencio, Cl. 7 #45-185' },
    { nombre: 'Unicentro', lat: 4.1419, lng: -73.6339, dir: 'C.C. Unicentro, Av. 40 #26C-10, Villavicencio' },
    { nombre: 'C.C. Único', lat: 4.1287, lng: -73.6245, dir: 'C.C. Único Outlet, Cra. 22 #8C-67, Villavicencio' },
    { nombre: 'Centro', lat: 4.1528, lng: -73.6371, dir: 'Centro, Villavicencio, Meta' }
  ];

  const css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  document.head.appendChild(css);

  const ljs = document.createElement('script');
  ljs.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  ljs.onload = () => { inicializarMapas(); };
  document.head.appendChild(ljs);

  const gpsState = {
    cli: { oLat: null, oLng: null, dLat: null, dLng: null, km: 0, min: 0, tarifa: 8000, mode: 'dest', servicio: 'tienda', devuelta: '', map: null, mO: null, mD: null, routeLayer: null },
    ger: { oLat: null, oLng: null, dLat: null, dLng: null, km: 0, min: 0, tarifa: 8000, mode: 'dest', servicio: 'mandado', devuelta: '', map: null, mO: null, mD: null, routeLayer: null }
  };
  let searchTimers = {};

  function normalizarDirCol(txt) {
    return txt.replace(/[#°º]/g, ' ').replace(/\b(no|num|nro)\.?\s*/gi, ' ')
      .replace(/\b(cra|kr|krr|cr)\.?\b/gi, 'Carrera').replace(/\b(cl|cll)\.?\b/gi, 'Calle')
      .replace(/\b(av|avda)\.?\b/gi, 'Avenida').replace(/\b(dg|diag)\.?\b/gi, 'Diagonal')
      .replace(/\b(tv|transv)\.?\b/gi, 'Transversal').replace(/\s+/g, ' ').trim();
  }

  function formatearFeaturePhoton(f) {
    const p = f.properties || {}, calle = [p.street, p.housenumber].filter(Boolean).join(' # ');
    const titulo = p.name && p.name !== p.street ? p.name : (calle || p.district || p.city || 'Villavicencio');
    const sub = [calle && p.name ? calle : '', p.district || p.suburb, p.city || p.town || 'Villavicencio'].filter(Boolean);
    return { titulo, subtitulo: [...new Set(sub)].join(', '), completo: [titulo, ...new Set(sub)].filter(Boolean).join(', '), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
  }

  async function reverseGeocode(lat, lng) {
    try {
      const r1 = await fetch(`https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}`), d1 = await r1.json();
      if (d1.features && d1.features[0]) { const txt = formatearFeaturePhoton(d1.features[0]).completo; if (txt) return txt; }
    } catch (e) {}
    try {
      const r2 = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`), d2 = await r2.json();
      if (d2.display_name) return d2.display_name.split(',').slice(0, 3).join(',').trim();
    } catch (e) {}
    return `Villavicencio (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371, rad = x => x * Math.PI / 180, dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  async function calcularRuta(ctxKey) {
    const s = gpsState[ctxKey], out = document.getElementById(`${ctxKey}-gps-resumen`), cfg = getTarifaCfg();
    dibujarEnMapa(ctxKey, null);
    if (!s.oLat || !s.dLat) {
      if (out) out.innerHTML = `<div class="flex justify-between items-center text-slate-500"><span>📍 Marca recogida y entrega en Villavicencio</span><strong class="text-slate-800">Mín. ${formatoPesos(cfg.min + cfg.recargo)}</strong></div>`;
      return;
    }

    let km = haversineKm(s.oLat, s.oLng, s.dLat, s.dLng) * 1.25, min = Math.max(5, Math.round(km * 3)), geo = null;
    try {
      const ctrl = new AbortController(); setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${s.oLng},${s.oLat};${s.dLng},${s.dLat}?overview=full&geometries=geojson`, { signal: ctrl.signal });
      const data = await res.json();
      if (data.routes && data.routes[0]) { km = data.routes[0].distance / 1000; min = Math.max(4, Math.round(data.routes[0].duration / 60)); geo = data.routes[0].geometry; }
    } catch (e) {}

    s.km = Math.max(0.1, Number(km.toFixed(2))); s.min = min;
    s.tarifa = redondearMil(s.km * cfg.km, cfg.min) + cfg.recargo;
    const fueraUrbano = haversineKm(s.dLat, s.dLng, VILLA_LAT, VILLA_LNG) > 16 || haversineKm(s.oLat, s.oLng, VILLA_LAT, VILLA_LNG) > 16;

    if (out) {
      out.innerHTML = `
        <div class="flex justify-between items-center">
          <div><p class="text-[11px] font-bold text-slate-500 uppercase">Recorrido Villavicencio</p><p class="text-sm font-black text-slate-900">🛣️ ${s.km} km <span class="font-normal text-xs text-slate-500">• ⏱️ ~${s.min} min</span></p></div>
          <div class="text-right"><p class="text-[10px] font-bold text-emerald-700 uppercase">Tarifa Domicilio</p><p class="text-lg font-black text-emerald-600">${formatoPesos(s.tarifa)}</p></div>
        </div>
        <p class="text-[10px] text-slate-500 mt-1 border-t pt-1">Mínima ${formatoPesos(cfg.min)} • ${formatoPesos(cfg.km)}/km ${cfg.recargo > 0 ? `• ⚡ +${formatoPesos(cfg.recargo)} (${escapeHtml(cfg.motivo)})` : ''}</p>
        ${fueraUrbano ? `<p class="text-[10px] font-bold text-amber-700 bg-amber-50 p-1.5 rounded-lg mt-1">⚠️ Uno de los puntos parece estar fuera del casco urbano.</p>` : ''}`;
    }

    if (ctxKey === 'cli') {
      const lbl = document.getElementById('cli-tarifa-fija-lbl'); if (lbl) lbl.textContent = formatoPesos(s.tarifa);
      const btn = document.getElementById('btn-pedir-cli'); if (btn) btn.textContent = `🚀 Confirmar Domicilio • ${formatoPesos(s.tarifa)} COP`;
    } else {
      const valGer = document.getElementById('gped-valor'); if (valGer && !valGer.dataset.manualEdit) valGer.value = s.tarifa;
    }
    dibujarEnMapa(ctxKey, geo);
          }
  function crearPinIcon(texto, bg) {
    return L.divIcon({ className: '', html: `<div style="background:${bg};color:#fff;font-weight:800;font-size:11px;padding:4px 9px;border-radius:999px;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.35);white-space:nowrap;transform:translate(-50%,-50%)">${texto}</div>`, iconSize: [0, 0] });
  }

  function dibujarEnMapa(ctxKey, geo) {
    const s = gpsState[ctxKey];
    if (!window.L || !s.map) return;
    if (s.mO) s.map.removeLayer(s.mO); if (s.mD) s.map.removeLayer(s.mD); if (s.routeLayer) s.map.removeLayer(s.routeLayer);
    const bounds = [];
    if (s.oLat && s.oLng) {
      s.mO = L.marker([s.oLat, s.oLng], { draggable: true, icon: crearPinIcon('📍 Recogida', '#2563eb') }).addTo(s.map);
      s.mO.on('dragend', async ev => {
        const ll = ev.target.getLatLng(); s.oLat = ll.lat; s.oLng = ll.lng;
        const inp = document.getElementById(`${ctxKey}-gps-orig-txt`); if (inp) inp.value = await reverseGeocode(ll.lat, ll.lng);
        calcularRuta(ctxKey);
      });
      bounds.push([s.oLat, s.oLng]);
    }
    if (s.dLat && s.dLng) {
      s.mD = L.marker([s.dLat, s.dLng], { draggable: true, icon: crearPinIcon('🏁 Entrega', '#059669') }).addTo(s.map);
      s.mD.on('dragend', async ev => {
        const ll = ev.target.getLatLng(); s.dLat = ll.lat; s.dLng = ll.lng;
        const inp = document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion'); if (inp) inp.value = await reverseGeocode(ll.lat, ll.lng);
        calcularRuta(ctxKey);
      });
      bounds.push([s.dLat, s.dLng]);
    }
    if (geo) s.routeLayer = L.geoJSON(geo, { style: { color: '#10b981', weight: 5, opacity: 0.9 } }).addTo(s.map);
    else if (bounds.length === 2) s.routeLayer = L.polyline(bounds, { color: '#10b981', weight: 4, dashArray: '6,6' }).addTo(s.map);
    if (bounds.length === 2) s.map.fitBounds(bounds, { padding: [38, 38] }); else if (bounds.length === 1) s.map.setView(bounds[0], 16);
  }

  function crearMapa(ctxKey, contId) {
    if (!window.L || gpsState[ctxKey].map) return;
    const el = document.getElementById(contId); if (!el) return;
    const map = L.map(contId).setView([VILLA_LAT, VILLA_LNG], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OSM Villavicencio' }).addTo(map);
    map.on('click', async ev => {
      const s = gpsState[ctxKey], { lat, lng } = ev.latlng, dirTxt = await reverseGeocode(lat, lng);
      if (s.mode === 'orig') { s.oLat = lat; s.oLng = lng; const i = document.getElementById(`${ctxKey}-gps-orig-txt`); if (i) i.value = dirTxt; toast('📍 Recogida ubicada', 'info'); }
      else { s.dLat = lat; s.dLng = lng; const i = document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion'); if (i) i.value = dirTxt; toast('🏁 Entrega ubicada', 'info'); }
      calcularRuta(ctxKey);
    });
    gpsState[ctxKey].map = map; dibujarEnMapa(ctxKey, null);
  }

  window.gpsUsarActual = function (ctxKey, tipo) {
    if (!navigator.geolocation) return toast('Tu navegador no soporta GPS', 'error');
    toast('Buscando tu ubicación exacta...', 'info');
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude, dirTxt = await reverseGeocode(lat, lng), s = gpsState[ctxKey];
      if (tipo === 'orig') { s.oLat = lat; s.oLng = lng; document.getElementById(`${ctxKey}-gps-orig-txt`).value = dirTxt; toast('📍 Ubicación actual puesta como Recogida', 'success'); }
      else { s.dLat = lat; s.dLng = lng; document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion').value = dirTxt; toast('🏁 Ubicación actual puesta como Entrega', 'success'); }
      calcularRuta(ctxKey);
    }, () => toast('Activa el GPS en Chrome o toca el mapa', 'error'), { enableHighAccuracy: true, timeout: 9000 });
  };

  window.gpsElegirSugerencia = function (ctxKey, tipo, lat, lng, texto) {
    const s = gpsState[ctxKey];
    if (tipo === 'orig') { s.oLat = lat; s.oLng = lng; document.getElementById(`${ctxKey}-gps-orig-txt`).value = texto; }
    else { s.dLat = lat; s.dLng = lng; document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion').value = texto; }
    document.getElementById(`${ctxKey}-sug-${tipo}`).classList.add('hidden');
    calcularRuta(ctxKey);
  };

  window.gpsQuickLugar = async function (ctxKey, idxOrBarrio) {
    const s = gpsState[ctxKey], tipo = s.mode === 'orig' ? 'orig' : 'dest';
    if (typeof idxOrBarrio === 'number') { const l = LUGARES_VILLA[idxOrBarrio]; gpsElegirSugerencia(ctxKey, tipo, l.lat, l.lng, l.dir); toast(`Ubicado: ${l.nombre}`, 'success'); return; }
    toast(`Buscando ${idxOrBarrio}...`, 'info');
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${encodeURIComponent(idxOrBarrio + ', Villavicencio, Meta, Colombia')}`);
      const arr = await res.json();
      if (arr && arr[0]) { gpsElegirSugerencia(ctxKey, tipo, Number(arr[0].lat), Number(arr[0].lon), `${idxOrBarrio}, Villavicencio`); toast(`Ubicado: ${idxOrBarrio}`, 'success'); }
    } catch (e) {}
  };

  window.gpsBuscarExacto = async function (ctxKey, tipo) {
    const inp = document.getElementById(tipo === 'orig' ? `${ctxKey}-gps-orig-txt` : (ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion'));
    let q = normalizarDirCol(inp?.value || '');
    if (q.length < 3) return toast('Escribe al menos 3 letras', 'warning');
    if (!q.toLowerCase().includes('villavicencio')) q += ', Villavicencio, Meta, Colombia';
    const box = document.getElementById(`${ctxKey}-sug-${tipo}`);
    box.innerHTML = `<div class="p-2.5 text-[11px] text-slate-400">Buscando en Villavicencio...</div>`; box.classList.remove('hidden');
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=5&q=${encodeURIComponent(q)}`);
      const arr = await res.json();
      if (!arr.length) { box.innerHTML = `<div class="p-2.5 text-[11px] text-amber-700">No se halló exacta. Toca el mapa.</div>`; return; }
      box.innerHTML = arr.map(item => { const nom = item.display_name.split(',').slice(0, 3).join(', '); return `<button type="button" onclick="gpsElegirSugerencia('${ctxKey}','${tipo}',${item.lat},${item.lon},'${escapeHtml(nom).replace(/'/g, '')}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b last:border-0 text-[11px]">📍 <strong>${escapeHtml(nom)}</strong></button>`; }).join('');
    } catch (e) { box.classList.add('hidden'); }
  };

  function conectarAutocompletado(ctxKey, tipo, inputId) {
    const inp = document.getElementById(inputId), box = document.getElementById(`${ctxKey}-sug-${tipo}`);
    if (!inp || !box || inp.dataset.gpsHook) return;
    inp.dataset.gpsHook = '1'; inp.setAttribute('autocomplete', 'off');
    inp.addEventListener('input', () => {
      clearTimeout(searchTimers[`${ctxKey}-${tipo}`]);
      const raw = inp.value.trim(); if (raw.length < 3) { box.classList.add('hidden'); return; }
      searchTimers[`${ctxKey}-${tipo}`] = setTimeout(async () => {
        let q = normalizarDirCol(raw); if (!q.toLowerCase().includes('villavicencio')) q += ' Villavicencio';
        try {
          const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=${VILLA_LAT}&lon=${VILLA_LNG}`), data = await res.json();
          const feats = (data.features || []).filter(f => !f.properties?.countrycode || f.properties.countrycode.toUpperCase() === 'CO');
          let html = feats.map(f => { const i = formatearFeaturePhoton(f); return `<button type="button" onclick="gpsElegirSugerencia('${ctxKey}','${tipo}',${i.lat},${i.lng},'${escapeHtml(i.completo).replace(/'/g, '')}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-xs"><div class="font-bold text-slate-800">📍 ${escapeHtml(i.titulo)}</div><div class="text-[10px] text-slate-500">${escapeHtml(i.subtitulo)}</div></button>`; }).join('');
          html += `<button type="button" onclick="gpsBuscarExacto('${ctxKey}','${tipo}')" class="w-full text-left px-3 py-2 bg-slate-50 hover:bg-blue-50 text-blue-700 font-bold text-[11px]">🔍 Búsqueda exacta en Villavicencio para "${escapeHtml(raw)}"</button>`;
          box.innerHTML = html; box.classList.remove('hidden');
        } catch (e) {}
      }, 320);
    });
    document.addEventListener('click', ev => { if (!box.contains(ev.target) && ev.target !== inp) box.classList.add('hidden'); });
  }

  window.gpsSetModo = function (ctxKey, mode) { gpsState[ctxKey].mode = mode; toast(mode === 'orig' ? 'Toca el mapa para mover 📍 Recogida' : 'Toca el mapa para mover 🏁 Entrega', 'info'); };
  window.gpsSetServicio = function (tipo) {
    gpsState.cli.servicio = tipo;
    ['tienda', 'mandado', 'compra'].forEach(t => { const b = document.getElementById(`cli-srv-${t}`); if (b) b.className = t === tipo ? 'py-2.5 px-2 rounded-xl text-[11px] font-black bg-slate-900 text-white shadow-sm' : 'py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600'; });
    const det = document.getElementById('ped-detalle');
    if (det) det.placeholder = tipo === 'tienda' ? '¿Qué deseas pedir de la tienda?' : (tipo === 'mandado' ? '¿Qué paquete o llaves deseas enviar?' : '¿Qué debemos comprar o diligenciar por ti?');
    if (tipo !== 'tienda') gpsSetModo('cli', 'orig');
  };
  window.gpsAddNota = function (txt) { const det = document.getElementById('ped-detalle'); if (det && !det.value.includes(txt)) det.value = det.value.trim() ? `${det.value.trim()} • ${txt}` : txt; };
  window.gpsSetDevuelta = function (val) { gpsState.cli.devuelta = val; toast(val ? `El domiciliario llevará devueltas de ${val}` : 'Pago exacto marcado', 'info'); };

  window.gpsGuardarTienda = function () {
    const emp = empresaActual(); if (!emp || !navigator.geolocation) return toast('Activa tu GPS primero', 'error');
    toast('Guardando ubicación GPS...', 'info');
    navigator.geolocation.getCurrentPosition(async pos => {
      const dir = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      await dbUpdate('empresas', emp.id, { gpsLat: pos.coords.latitude, gpsLng: pos.coords.longitude, gpsDir: dir });
      toast(`📍 Guardado: ${dir}`, 'success');
    }, () => toast('Permiso de ubicación denegado', 'error'), { enableHighAccuracy: true });
  };

  window.gpsRegistrarPagoMoto = async function (pedidoId) {
    const ped = state.pedidos.find(p => p.id === pedidoId); if (!ped) return;
    const monto = Math.max(0, Math.round(Number(document.getElementById(`moto-gasto-${pedidoId}`)?.value || 0)));
    const nota = (document.getElementById(`moto-nota-${pedidoId}`)?.value || '').trim();
    const tarifa = redondearMil(Number(ped.tarifaDomicilio || getTarifaCfg().min)), total = tarifa + monto;
    await dbUpdate('pedidos', pedidoId, { pagoDomiciliario: monto, notaPagoDomiciliario: nota, totalCobroFinal: total, valor: total });
    reproducirSonido(980);
    toast(monto > 0 ? `✅ Sumado ${formatoPesos(monto)}. Total cliente: ${formatoPesos(total)}` : `Cobro: ${formatoPesos(total)}`, 'success');
  };

  // COLA AUTOMÁTICA DE TURNOS (Quién Sigue)
  function obtenerColaTurnos(empresaId) {
    const motos = state.usuarios.filter(u => u.rol === 'moto' && u.empresaId === empresaId && u.activo !== false);
    const activosIds = new Set(state.pedidos.filter(p => p.empresaId === empresaId && ['asignado', 'en_camino'].includes(p.estado) && p.repartidorId).map(p => p.repartidorId));
    const libres = motos.filter(m => m.online && !activosIds.has(m.id))
      .sort((a, b) => (a.ultimoEntregaAt || a.createdAt || 0) - (b.ultimoEntregaAt || b.createdAt || 0));
    return { libres, enRuta: motos.filter(m => activosIds.has(m.id)), offline: motos.filter(m => !m.online && !activosIds.has(m.id)) };
  }
  window.gpsObtenerColaTurnos = obtenerColaTurnos;

  window.gpsAsignarSiguiente = async function (pedidoId) {
    const emp = empresaActual(); if (!emp) return;
    const cola = obtenerColaTurnos(emp.id);
    if (!cola.libres.length) return toast('No hay repartidores libres en línea en este momento', 'warning');
    const sig = cola.libres[0];
    await asignarRepartidor(pedidoId, sig.id);
  };

  function formatoWaColombia(tel) {
    const num = String(tel || '').replace(/\D/g, '');
    if (!num) return '';
    return num.length === 10 && num.startsWith('3') ? `57${num}` : num;
  }
  window.gpsFormatoWa = formatoWaColombia;

  window.gpsExportarCSV = function (soloEmpresaId = null) {
    const lista = soloEmpresaId ? state.pedidos.filter(p => p.empresaId === soloEmpresaId) : state.pedidos;
    if (!lista.length) return toast('No hay pedidos para exportar', 'warning');
    const filas = [['Codigo', 'Empresa', 'Cliente', 'Telefono', 'Direccion', 'KM', 'Domicilio', 'GastoExtra', 'TotalCobro', 'MetodoPago', 'Estado', 'Repartidor', 'Fecha']];
    lista.forEach(p => {
      filas.push([p.codigo, p.empresaNombre, p.clienteNombre, p.clienteTelefono, (p.direccion || '').replace(/,/g, ' '), p.distanciaKm || 0, p.tarifaDomicilio || p.valor || 0, p.pagoDomiciliario || 0, p.totalCobroFinal || p.valor || 0, p.pago, p.estado, p.repartidorNombre || 'Sin asignar', new Date(p.createdAt).toLocaleString('es-CO')]);
    });
    const csv = filas.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `reporte-domisaas-${Date.now()}.csv`; a.click();
    toast('📊 Reporte CSV descargado', 'success');
  };
  function widgetMapaHtml(k) {
    return `
      <div class="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2.5 text-xs">
        <div class="flex justify-between items-center">
          <span class="font-black text-slate-800">📍 Punto de Recogida (Villavicencio)</span>
          <div class="flex gap-1">
            <button type="button" onclick="gpsSetModo('${k}','orig')" class="bg-white border px-2 py-0.5 rounded-lg font-bold text-[10px]">Pin Recogida</button>
            <button type="button" onclick="gpsSetModo('${k}','dest')" class="bg-slate-900 text-white px-2 py-0.5 rounded-lg font-bold text-[10px]">Pin Entrega</button>
          </div>
        </div>
        <div class="relative">
          <div class="flex gap-1.5">
            <input id="${k}-gps-orig-txt" type="text" placeholder="🔍 Dirección o lugar de recogida..." class="flex-1 border rounded-xl p-2.5 text-xs bg-white">
            <button type="button" onclick="gpsUsarActual('${k}','orig')" class="bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 rounded-xl text-xs whitespace-nowrap">📍 Mi GPS</button>
          </div>
          <div id="${k}-sug-orig" class="hidden mt-1 bg-white border border-slate-300 rounded-2xl shadow-xl max-h-48 overflow-y-auto z-30 relative"></div>
        </div>
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button type="button" onclick="gpsQuickLugar('${k}',0)" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">🛍️ Viva</button>
          <button type="button" onclick="gpsQuickLugar('${k}',1)" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">🏬 Unicentro</button>
          <button type="button" onclick="gpsQuickLugar('${k}',2)" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">🏷️ Único</button>
          <button type="button" onclick="gpsQuickLugar('${k}',3)" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">🏛️ Centro</button>
          <button type="button" onclick="gpsQuickLugar('${k}','Barrio Barzal')" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">📍 Barzal</button>
          <button type="button" onclick="gpsQuickLugar('${k}','Barrio La Esperanza')" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">📍 Esperanza</button>
          <button type="button" onclick="gpsQuickLugar('${k}','Ciudad Porfía')" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">📍 Porfía</button>
        </div>
        <div id="${k}-mapa-gps" class="w-full h-52 rounded-2xl border border-slate-300 z-10 shadow-inner"></div>
        <p class="text-[10px] text-slate-400 text-center">💡 Toca el mapa o arrastra 📍 y 🏁 para ajustar la puerta exacta</p>
        <div id="${k}-gps-resumen" class="bg-white border-2 border-emerald-200 rounded-2xl p-3 shadow-sm">
          <div class="flex justify-between items-center text-slate-500"><span>📍 Marca recogida y entrega en Villavicencio</span><strong class="text-slate-800">Mín. ${formatoPesos(getTarifaCfg().min)}</strong></div>
        </div>
      </div>`;
  }

  function renderAnuncioGlobal(containerId) {
    const cont = document.getElementById(containerId);
    if (!cont) return;
    let box = cont.querySelector('.global-anuncio-box');
    const txt = (state.config?.anuncioGlobal || '').trim();
    const lluvia = state.config?.recargoActivo ? `🌧️ Tarifa ${state.config.recargoMotivo || 'Especial'} activa (+${formatoPesos(state.config.recargoMonto)})` : '';
    const msg = [lluvia, txt].filter(Boolean).join(' • ');
    if (!msg) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.className = 'global-anuncio-box bg-indigo-950 text-amber-300 px-4 py-2.5 rounded-2xl text-xs font-bold text-center shadow-sm'; cont.insertBefore(box, cont.firstChild); }
    box.textContent = `📢 ${msg}`;
  }

  function inyectarWidgets() {
    const cfg = getTarifaCfg();
    const cliCard = document.getElementById('cli-card-tienda');
    if (cliCard && !document.getElementById('cli-banner-villavo')) {
      const banner = document.createElement('div');
      banner.id = 'cli-banner-villavo';
      banner.className = 'mb-3 bg-gradient-to-r from-slate-900 to-emerald-950 text-white p-3.5 rounded-2xl flex justify-between items-center';
      banner.innerHTML = `<div><p class="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">🌿 Cobertura Urbana Exclusiva</p><p class="text-sm font-black">Villavicencio, Meta</p></div><div class="text-right text-[10px] bg-white/10 px-2.5 py-1.5 rounded-xl"><p id="cli-tar-min-lbl" class="font-bold text-emerald-300">Mínima: ${formatoPesos(cfg.min)}</p><p id="cli-tar-km-lbl" class="text-slate-300">${formatoPesos(cfg.km)} / km</p></div>`;
      cliCard.insertBefore(banner, cliCard.firstChild);

      const srvBox = document.createElement('div');
      srvBox.className = 'grid grid-cols-3 gap-1.5 mb-3';
      srvBox.innerHTML = `<button type="button" id="cli-srv-tienda" onclick="gpsSetServicio('tienda')" class="py-2.5 px-2 rounded-xl text-[11px] font-black bg-slate-900 text-white shadow-sm">🍔 De la Tienda</button><button type="button" id="cli-srv-mandado" onclick="gpsSetServicio('mandado')" class="py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600">📦 Mandado</button><button type="button" id="cli-srv-compra" onclick="gpsSetServicio('compra')" class="py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600">🛍️ Diligencia</button>`;
      cliCard.insertBefore(srvBox, document.getElementById('form-cliente-pedido'));
    } else if (document.getElementById('cli-tar-min-lbl')) {
      document.getElementById('cli-tar-min-lbl').textContent = `Mínima: ${formatoPesos(cfg.min + cfg.recargo)}`;
      document.getElementById('cli-tar-km-lbl').textContent = `${formatoPesos(cfg.km)} / km`;
    }

    const pedVal = document.getElementById('ped-valor');
    if (pedVal && !document.getElementById('cli-tarifa-lock')) {
      pedVal.type = 'hidden'; pedVal.value = cfg.min;
      const lockBox = document.createElement('div');
      lockBox.id = 'cli-tarifa-lock';
      lockBox.className = 'border border-emerald-200 bg-emerald-50 rounded-xl px-3 py-2 flex flex-col justify-center';
      lockBox.innerHTML = `<span class="text-[9px] font-bold uppercase text-emerald-700">🔒 Tarifa App (GPS)</span><strong id="cli-tarifa-fija-lbl" class="text-sm font-black text-emerald-800">${formatoPesos(cfg.min + cfg.recargo)}</strong>`;
      pedVal.parentNode.insertBefore(lockBox, pedVal);
    }

    const detCli = document.getElementById('ped-detalle');
    if (detCli && !document.getElementById('cli-chips-notas')) {
      const chips = document.createElement('div');
      chips.id = 'cli-chips-notas'; chips.className = 'flex gap-1.5 overflow-x-auto no-scrollbar py-1';
      chips.innerHTML = ['🏢 Portería', '🏠 Casa', '🚪 Tocar timbre', '📞 Llamar al llegar', '⚠️ Frágil'].map(t => `<button type="button" onclick="gpsAddNota('${t}')" class="bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap">+ ${t}</button>`).join('');
      detCli.parentNode.insertBefore(chips, detCli.nextSibling);

      const pagoSel = document.getElementById('ped-pago');
      if (pagoSel) {
        const devBox = document.createElement('div');
        devBox.id = 'cli-box-devuelta'; devBox.className = 'bg-amber-50 border border-amber-200 rounded-xl p-2 flex items-center justify-between gap-2 text-[11px]';
        devBox.innerHTML = `<span class="font-bold text-amber-900">💵 ¿Devueltas de?</span><select onchange="gpsSetDevuelta(this.value)" class="bg-white border rounded-lg px-2 py-1 text-xs font-bold"><option value="">Pago exacto</option><option value="$20.000">Billete $20.000</option><option value="$50.000">Billete $50.000</option><option value="$100.000">Billete $100.000</option></select>`;
        const nequiBox = document.createElement('div');
        nequiBox.id = 'cli-box-nequi'; nequiBox.className = 'hidden bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-[11px] text-blue-900 flex justify-between items-center';
        nequiBox.innerHTML = `<span>📱 Datos transferencia: <strong id="cli-nequi-txt"></strong></span><button type="button" onclick="copiarTexto(document.getElementById('cli-nequi-txt').textContent,'Copiado')" class="bg-blue-600 text-white px-2 py-1 rounded-lg text-[10px] font-bold">Copiar</button>`;
        pagoSel.parentNode.parentNode.insertBefore(devBox, pagoSel.parentNode.nextSibling);
        pagoSel.parentNode.parentNode.insertBefore(nequiBox, devBox.nextSibling);
        pagoSel.addEventListener('change', () => {
          devBox.classList.toggle('hidden', pagoSel.value !== 'Efectivo');
          const txtBanco = state.config?.datosBanco || 'Solicítalo en el chat';
          document.getElementById('cli-nequi-txt').textContent = txtBanco;
          nequiBox.classList.toggle('hidden', pagoSel.value !== 'Transferencia / Nequi');
        });
      }
    }

    [['cli', 'form-cliente-pedido', 'ped-direccion', 'btn-pedir-cli'], ['ger', 'gview-nuevo', 'gped-direccion', null]].forEach(([k, formId, dirId, btnId]) => {
      const form = document.getElementById(formId), dirInp = document.getElementById(dirId);
      if (!form || !dirInp || document.getElementById(`${k}-mapa-gps`)) return;
      const wrapDest = document.createElement('div'); wrapDest.className = 'relative space-y-1'; dirInp.parentNode.insertBefore(wrapDest, dirInp);
      const rowDest = document.createElement('div'); rowDest.className = 'flex gap-1.5';
      dirInp.className = 'flex-1 border rounded-xl p-3 text-sm bg-white'; dirInp.placeholder = '🏁 Dirección de entrega en Villavicencio...'; rowDest.appendChild(dirInp);
      const btnGpsDest = document.createElement('button'); btnGpsDest.type = 'button';
      btnGpsDest.className = 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 rounded-xl text-xs whitespace-nowrap shadow-sm';
      btnGpsDest.textContent = '🏁 Mi GPS'; btnGpsDest.onclick = () => gpsUsarActual(k, 'dest');
      rowDest.appendChild(btnGpsDest); wrapDest.appendChild(rowDest);
      const sugDest = document.createElement('div'); sugDest.id = `${k}-sug-dest`; sugDest.className = 'hidden bg-white border border-slate-300 rounded-2xl shadow-xl max-h-52 overflow-y-auto z-30 relative'; wrapDest.appendChild(sugDest);
      const box = document.createElement('div'); box.innerHTML = widgetMapaHtml(k);
      form.insertBefore(box, btnId ? document.getElementById(btnId) : form.querySelector('button[type="submit"]'));
      conectarAutocompletado(k, 'orig', `${k}-gps-orig-txt`); conectarAutocompletado(k, 'dest', dirId);
      if (k === 'ger') document.getElementById('gped-valor')?.addEventListener('input', e => e.target.dataset.manualEdit = '1');
    });

    // Panel Gerente: Tarjeta GPS + Periodo de Prueba + Cola de Turnos + Caja del Día + Probar Sonido
    const panelGer = document.getElementById('panel-gerente');
    if (panelGer && !document.getElementById('ger-card-ubicacion')) {
      const card = document.createElement('div');
      card.id = 'ger-card-ubicacion'; card.className = 'bg-white p-4 rounded-2xl border shadow-sm space-y-3 text-xs';
      card.innerHTML = `
        <div class="flex justify-between items-center gap-2">
          <div><p class="font-black text-slate-800">📍 GPS Recogida Tienda (Villavicencio)</p><p id="ger-gps-estado" class="text-[11px] text-slate-500">Guarda el punto exacto de tu negocio</p></div>
          <button type="button" onclick="gpsGuardarTienda()" class="bg-blue-600 text-white font-bold px-3 py-2 rounded-xl whitespace-nowrap">📡 Mi GPS</button>
        </div>
        <div id="ger-trial-banner" class="hidden bg-indigo-50 border border-indigo-200 text-indigo-900 p-2.5 rounded-xl font-bold flex justify-between items-center"></div>
        <div class="flex gap-2 pt-2 border-t">
          <button type="button" onclick="sonarAlertaGerente()" class="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold py-2 rounded-xl">🔔 Probar Tono Gerente</button>
          <button type="button" onclick="gpsExportarCSV(empresaActual()?.id)" class="flex-1 bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold py-2 rounded-xl">📊 Exportar Excel/CSV</button>
        </div>`;
      panelGer.insertBefore(card, panelGer.children[1]);

      const cajaDiv = document.createElement('div');
      cajaDiv.id = 'ger-caja-dia';
      cajaDiv.className = 'bg-white p-3.5 rounded-2xl border shadow-sm grid grid-cols-3 gap-2 text-center text-xs';
      panelGer.insertBefore(cajaDiv, document.getElementById('ger-kpi-pend').parentNode.nextSibling);

      const colaDiv = document.createElement('div');
      colaDiv.id = 'ger-cola-turnos';
      colaDiv.className = 'bg-white p-4 rounded-2xl border shadow-sm space-y-2 text-xs';
      const gviewPed = document.getElementById('gview-pedidos');
      gviewPed.insertBefore(colaDiv, gviewPed.firstChild);
    }

    // Panel Moto: Botón Tono + WakeLock + Tu Turno + Ganancias del Día
    const panelMoto = document.getElementById('panel-moto');
    if (panelMoto && !document.getElementById('moto-herramientas')) {
      const box = document.createElement('div');
      box.id = 'moto-herramientas'; box.className = 'space-y-3';
      box.innerHTML = `
        <div id="moto-turno-banner" class="bg-amber-50 border-2 border-amber-300 p-3.5 rounded-2xl text-xs font-bold text-amber-950 flex justify-between items-center"></div>
        <div id="moto-caja-dia" class="bg-white p-3.5 rounded-2xl border shadow-sm grid grid-cols-3 gap-2 text-center text-xs"></div>
        <div class="grid grid-cols-2 gap-2 text-xs">
          <button type="button" onclick="sonarAlertaDomiciliario()" class="bg-slate-900 text-amber-300 font-bold py-2.5 rounded-xl shadow-sm">🔊 Probar Tono Largo</button>
          <button type="button" id="btn-moto-wakelock" onclick="toggleWakeLockMoto()" class="bg-white border border-slate-300 text-slate-800 font-bold py-2.5 rounded-xl">🌙 Pantalla Normal</button>
        </div>`;
      panelMoto.insertBefore(box, panelMoto.children[1]);
    }
            }
  function inicializarMapas() { inyectarWidgets(); crearMapa('cli', 'cli-mapa-gps'); crearMapa('ger', 'ger-mapa-gps'); }

  function precargarOrigenEmpresa(ctxKey, emp) {
    const s = gpsState[ctxKey];
    if (emp && emp.gpsLat && emp.gpsLng && !s.oLat) {
      s.oLat = emp.gpsLat; s.oLng = emp.gpsLng;
      const inp = document.getElementById(`${ctxKey}-gps-orig-txt`);
      if (inp) inp.value = emp.gpsDir || `Tienda: ${emp.nombre} (Villavicencio)`;
      dibujarEnMapa(ctxKey, null);
    }
  }

  function enriquecerTarjetas(containerId, modo) {
    const cont = document.getElementById(containerId); if (!cont) return;
    Array.from(cont.children).forEach(card => {
      const ped = state.pedidos.find(p => card.textContent.includes(p.codigo));
      if (!ped || card.querySelector('.gps-badge-info')) return;

      // Corregir link WhatsApp con +57 Colombia
      card.querySelectorAll('a[href^="https://wa.me/"]').forEach(a => {
        const waNum = gpsFormatoWa(ped.clienteTelefono);
        if (waNum) a.href = `https://wa.me/${waNum}`;
      });

      const tarifa = redondearMil(Number(ped.tarifaDomicilio || getTarifaCfg().min));
      const extra = Number(ped.pagoDomiciliario || 0), total = tarifa + extra;
      const badge = document.createElement('div');
      badge.className = 'gps-badge-info mt-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-xs space-y-2';
      const urlO = ped.origenLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.origenLat},${ped.origenLng}` : null;
      const urlD = ped.destinoLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.destinoLat},${ped.destinoLng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ped.direccion + ', Villavicencio')}`;

      let extraHtml = '';
      if (extra > 0) {
        extraHtml = `<div class="bg-white/90 border border-emerald-200 rounded-xl p-2 space-y-0.5 text-[11px]"><div class="flex justify-between"><span>💵 Domicilio app:</span><strong>${formatoPesos(tarifa)}</strong></div><div class="flex justify-between text-amber-800"><span>🧾 Pagado por repartidor ${ped.notaPagoDomiciliario ? `(${escapeHtml(ped.notaPagoDomiciliario)})` : ''}:</span><strong>+${formatoPesos(extra)}</strong></div><div class="flex justify-between text-sm font-black text-slate-900 border-t pt-1 mt-1"><span>💰 TOTAL A COBRAR:</span><span class="text-emerald-700">${formatoPesos(total)}</span></div></div>`;
      }

      let motoFormHtml = '';
      if (modo === 'moto_activo') {
        motoFormHtml = `<div class="bg-amber-50 border-2 border-amber-300 rounded-xl p-2.5 space-y-2"><p class="text-[11px] font-black text-amber-900 leading-snug">⚠️ ¡ADVERTENCIA! Si pagaste algo en la recogida, regístralo aquí para sumarlo al cobro final del cliente:</p><div class="grid grid-cols-2 gap-1.5"><input id="moto-gasto-${ped.id}" type="number" min="0" step="500" value="${extra || ''}" placeholder="¿Cuánto pagaste? ($)" class="border border-amber-300 rounded-lg p-2 text-xs bg-white font-bold"><input id="moto-nota-${ped.id}" type="text" value="${escapeHtml(ped.notaPagoDomiciliario || '')}" placeholder="Ej: Factura / Compra" class="border border-amber-300 rounded-lg p-2 text-xs bg-white"></div><button type="button" onclick="gpsRegistrarPagoMoto('${ped.id}')" class="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-black py-2 rounded-lg text-[11px] shadow-sm">💾 Registrar Pago y Sumar al Cobro</button></div>`;
      }

      let asignaRapidoHtml = '';
      if (modo === 'gerente' && ped.estado === 'pendiente') {
        const cola = obtenerColaTurnos(ped.empresaId);
        if (cola.libres.length) {
          const sig = cola.libres[0];
          asignaRapidoHtml = `<button type="button" onclick="gpsAsignarSiguiente('${ped.id}')" class="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-2.5 rounded-xl text-xs shadow-sm">⚡ Asignar al Turno #1: ${escapeHtml(sig.nombre)}</button>`;
        }
      }

      const botonesGps = (modo !== 'cliente') ? `<div class="grid grid-cols-2 gap-1.5">${urlO ? `<a href="${urlO}" target="_blank" class="bg-blue-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">📍 GPS Recogida</a>` : `<span class="bg-slate-200 text-slate-600 font-bold py-2 rounded-lg text-center text-[11px]">📍 En Tienda</span>`}<a href="${urlD}" target="_blank" class="bg-emerald-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">🏁 GPS Entrega</a></div>` : '';

      badge.innerHTML = `<div class="flex justify-between items-center"><span>🛣️ <strong>${ped.distanciaKm || 0} km</strong> (Villavicencio)</span><span class="font-black text-emerald-700">💵 Domicilio: ${formatoPesos(tarifa)}</span></div>${ped.origenTexto ? `<p class="text-[11px] text-slate-600">📍 Recogida: ${escapeHtml(ped.origenTexto)}</p>` : ''}${extraHtml}${asignaRapidoHtml}${motoFormHtml}${botonesGps}`;
      card.appendChild(badge);
    });
  }

  // Sobrescribir registro de Gerente para dar 50 domicilios gratis de prueba
  window.registrarGerente = async function (e) {
    e.preventDefault();
    const negocio = document.getElementById('reg-g-negocio').value.trim(), nombre = document.getElementById('reg-g-nombre').value.trim();
    const clave = document.getElementById('reg-g-clave').value.trim().toUpperCase(), email = document.getElementById('reg-g-email').value.trim().toLowerCase(), pass = document.getElementById('reg-g-pass').value;
    if (state.empresas.some(emp => emp.claveEquipo.toUpperCase() === clave)) return toast("Esa clave de equipo ya está en uso", "error");
    let slug = slugify(negocio) || 'tienda';
    if (state.empresas.some(emp => emp.slug === slug)) slug = `${slug}-${Math.floor(100 + Math.random() * 899)}`;
    const comision = Number(state.config?.comisionPorPedido || 1000), saldoPrueba = 50 * comision;
    isRegistering = true;
    try {
      const cred = await auth.createUserWithEmailAndPassword(email, pass), uid = cred.user.uid, empId = generarId('emp'), now = Date.now(), batch = db.batch();
      batch.set(db.collection('empresas').doc(empId), { id: empId, slug, nombre: negocio, claveEquipo: clave, gerenteEmail: email, saldo: saldoPrueba, pruebaTotal: 50, enPrueba: true, abierta: true, activa: true, createdAt: now });
      batch.set(db.collection('usuarios').doc(uid), { id: uid, nombre, email, rol: 'gerente', empresaId: empId, telefono: '', online: true, activo: true, createdAt: now });
      await batch.commit(); e.target.reset(); isRegistering = false;
      toast("🎁 ¡Empresa creada con 50 domicilios GRATIS de prueba!", "success");
      await conectarSegunUsuario(cred.user);
    } catch (err) { isRegistering = false; toast(err.message, "error"); }
  };

  // Validar GPS obligatorio del cliente antes de enviar pedido
  const origEnviarCli = window.enviarPedidoCliente;
  window.enviarPedidoCliente = async function (e) {
    e.preventDefault();
    const s = gpsState.cli;
    if (!s.dLat) {
      const dir = normalizarDirCol(document.getElementById('ped-direccion')?.value || '');
      if (dir.length >= 4) {
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${encodeURIComponent(dir + ', Villavicencio, Meta, Colombia')}`);
          const arr = await res.json();
          if (arr && arr[0]) { s.dLat = Number(arr[0].lat); s.dLng = Number(arr[0].lon); await calcularRuta('cli'); }
        } catch (err) {}
      }
    }
    if (!s.dLat) return toast('📍 Por favor ubica tu entrega tocando "🏁 Mi GPS" o el mapa', 'warning');
    if (s.servicio !== 'tienda' && !s.oLat) return toast('📍 Marca el punto de recogida de tu mandado en el mapa', 'warning');
    return origEnviarCli(e);
  };

  const origDbSet = window.dbSet;
  window.dbSet = async function (col, id, data) {
    if (col === 'pedidos') {
      const esGer = !document.getElementById('panel-gerente').classList.contains('hidden');
      const k = esGer ? 'ger' : 'cli', s = gpsState[k];
      const tarifaFija = redondearMil(s.tarifa || getTarifaCfg().min);
      if (!esGer) {
        const tag = s.servicio === 'mandado' ? '[📦 Mandado] ' : (s.servicio === 'compra' ? '[🛍️ Diligencia] ' : '');
        const dev = (data.pago === 'Efectivo' && s.devuelta) ? ` • Devueltas de ${s.devuelta}` : '';
        data.detalle = `${tag}${data.detalle}${dev}`; data.valor = tarifaFija;
      } else if (!data.valor) { data.valor = tarifaFija; }
      data.origenLat = s.oLat; data.origenLng = s.oLng; data.origenTexto = document.getElementById(`${k}-gps-orig-txt`)?.value.trim() || '';
      data.destinoLat = s.dLat; data.destinoLng = s.dLng; data.distanciaKm = s.km || 0;
      data.tarifaDomicilio = tarifaFija; data.pagoDomiciliario = 0; data.notaPagoDomiciliario = ''; data.totalCobroFinal = tarifaFija;
    }
    return origDbSet(col, id, data);
  };

  // Confirmar entrega: advertencia de gasto + actualizar turno al final de la cola
  const origAvanzar = window.avanzarEstadoPedido;
  window.avanzarEstadoPedido = async function (pedidoId, nuevoEstado) {
    const ped = state.pedidos.find(p => p.id === pedidoId);
    if (nuevoEstado === 'entregado' && ped) {
      const tarifa = redondearMil(Number(ped.tarifaDomicilio || getTarifaCfg().min)), extra = Number(ped.pagoDomiciliario || 0), total = tarifa + extra;
      const msg = extra > 0
        ? `💰 RESUMEN DE COBRO FINAL:\n• Domicilio: ${formatoPesos(tarifa)}\n• Pagado por ti: ${formatoPesos(extra)} (${ped.notaPagoDomiciliario || 'Compra'})\n• TOTAL A COBRAR AL CLIENTE: ${formatoPesos(total)}\n\n¿Ya cobraste ${formatoPesos(total)} y vas a pedir el PIN?`
        : `⚠️ ¡ADVERTENCIA ANTES DE ENTREGAR!\n\n• Domicilio: ${formatoPesos(tarifa)}\n• Pagos extras registrados: $0\n• Total a cobrar: ${formatoPesos(total)}\n\n¿Pagaste algo en la recogida que olvidaste registrar?\n• CANCELAR = registrarlo primero.\n• ACEPTAR = solo cobras ${formatoPesos(tarifa)}.`;
      if (!confirm(msg)) return;
    }
    await origAvanzar(pedidoId, nuevoEstado);
    if (nuevoEstado === 'entregado' && currentUser) {
      try {
        const snap = await db.collection('pedidos').doc(pedidoId).get();
        if (snap.exists && snap.data().estado === 'entregado') {
          await dbUpdate('usuarios', currentUser.id, { ultimoEntregaAt: Date.now() });
        }
      } catch (e) {}
    }
  };

  // Al conectarse el repartidor, pasa al final de la cola activa
  const origToggleOnline = window.toggleOnlineMoto;
  window.toggleOnlineMoto = async function () {
    const ibaAEncender = currentUser && !currentUser.online;
    await origToggleOnline();
    if (ibaAEncender && currentUser) await dbUpdate('usuarios', currentUser.id, { ultimoEntregaAt: Date.now() });
  };

  // Alertas diferenciadas en tiempo real para Gerente y Moto
  let prevPendGer = -1, prevMotoRadar = -1, prevMotoMios = -1;
  setInterval(() => {
    if (!currentUser) return;
    if (currentUser.rol === 'gerente') {
      const pends = state.pedidos.filter(p => p.empresaId === currentUser.empresaId && p.estado === 'pendiente').length;
      if (pends > 0) sonarAlertaGerente();
    }
  }, 30000);

  const origRenderCli = window.renderCliente;
  window.renderCliente = function () {
    origRenderCli(); inyectarWidgets(); renderAnuncioGlobal('panel-cliente');
    const emp = state.empresas.find(e => e.slug === currentTiendaSlug) || state.empresas[0];
    precargarOrigenEmpresa('cli', emp); enriquecerTarjetas('lista-pedidos-cliente', 'cliente');
    setTimeout(() => gpsState.cli.map?.invalidateSize(), 200);
  };

  const origRenderGer = window.renderGerente;
  window.renderGerente = function () {
    origRenderGer(); inyectarWidgets(); renderAnuncioGlobal('panel-gerente');
    const emp = empresaActual(); if (!emp) return;
    const est = document.getElementById('ger-gps-estado');
    if (est) est.textContent = emp.gpsDir ? `📍 ${emp.gpsDir}` : (emp.gpsLat ? `✅ GPS guardado` : 'Sin GPS guardado aún');

    // Banner 50 domicilios prueba
    const tBox = document.getElementById('ger-trial-banner'), com = Number(state.config?.comisionPorPedido || 1000);
    if (tBox) {
      const rest = com > 0 ? Math.floor((emp.saldo || 0) / com) : 50;
      tBox.classList.remove('hidden');
      tBox.innerHTML = emp.enPrueba ? `<span>🎁 Periodo de Prueba: Te quedan <strong>${rest}</strong> de ${emp.pruebaTotal || 50} domicilios</span>` : `<span>💳 Domicilios disponibles con tu saldo: <strong>${rest}</strong></span>`;
    }

    // Arqueo del Día Gerente
    const hoy = new Date().toDateString(), entHoy = state.pedidos.filter(p => p.empresaId === emp.id && p.estado === 'entregado' && new Date(p.createdAt).toDateString() === hoy);
    const ef = entHoy.filter(p => p.pago === 'Efectivo').reduce((a, p) => a + Number(p.totalCobroFinal || p.tarifaDomicilio || p.valor || 0), 0);
    const tr = entHoy.filter(p => p.pago !== 'Efectivo').reduce((a, p) => a + Number(p.totalCobroFinal || p.tarifaDomicilio || p.valor || 0), 0);
    const cDiv = document.getElementById('ger-caja-dia');
    if (cDiv) cDiv.innerHTML = `<div><p class="text-[10px] text-slate-400 font-bold">💵 EFECTIVO HOY</p><p class="font-black text-emerald-600">${formatoPesos(ef)}</p></div><div><p class="text-[10px] text-slate-400 font-bold">📱 TRANSF. HOY</p><p class="font-black text-blue-600">${formatoPesos(tr)}</p></div><div><p class="text-[10px] text-slate-400 font-bold">📦 TOTAL HOY</p><p class="font-black text-slate-900">${formatoPesos(ef + tr)}</p></div>`;

    // Cola automática de turnos
    const cola = obtenerColaTurnos(emp.id), colaEl = document.getElementById('ger-cola-turnos');
    if (colaEl) {
      colaEl.innerHTML = `<div class="flex justify-between items-center"><span class="font-black text-slate-800">🚦 Cola Automática de Turnos (Quién sigue)</span><span class="text-[10px] text-slate-500">${cola.libres.length} libres</span></div>
        <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          ${cola.libres.map((m, i) => `<span class="px-2.5 py-1.5 rounded-xl font-bold whitespace-nowrap ${i === 0 ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-700'}">${i === 0 ? '🥇 #1 Sigue:' : `#${i + 1}`} ${escapeHtml(m.nombre)}</span>`).join('') || '<span class="text-slate-400">No hay repartidores libres en línea</span>'}
          ${cola.enRuta.map(m => `<span class="px-2.5 py-1.5 rounded-xl font-bold whitespace-nowrap bg-blue-50 text-blue-700 border border-blue-200">🏍️ En ruta: ${escapeHtml(m.nombre)}</span>`).join('')}
        </div>`;
    }

    const pends = state.pedidos.filter(p => p.empresaId === emp.id && p.estado === 'pendiente').length;
    if (prevPendGer !== -1 && pends > prevPendGer) sonarAlertaGerente();
    prevPendGer = pends;

    precargarOrigenEmpresa('ger', emp); enriquecerTarjetas('ger-lista-pedidos', 'gerente');
    setTimeout(() => gpsState.ger.map?.invalidateSize(), 200);
  };

  const origRenderMoto = window.renderMoto;
  window.renderMoto = function () {
    origRenderMoto(); inyectarWidgets(); renderAnuncioGlobal('panel-moto');
    const cola = obtenerColaTurnos(currentUser.empresaId), pos = cola.libres.findIndex(m => m.id === currentUser.id);
    const tBan = document.getElementById('moto-turno-banner');
    if (tBan) {
      tBan.innerHTML = pos === 0 ? `<span>🥇 ¡ERES EL TURNO #1 EN LA COLA! (Siguiente en recibir)</span>` : (pos > 0 ? `<span>🚦 Tu turno en la cola: <strong>#${pos + 1}</strong> de ${cola.libres.length}</span>` : `<span>${currentUser.online ? '🏍️ Estás en ruta o completando entrega' : '🔴 Conéctate para entrar en la cola'}</span>`);
    }

    const hoy = new Date().toDateString(), misEnt = state.pedidos.filter(p => p.repartidorId === currentUser.id && p.estado === 'entregado' && new Date(p.createdAt).toDateString() === hoy);
    const ganHoy = misEnt.reduce((a, p) => a + Number(p.tarifaDomicilio || p.valor || 0), 0);
    const efHoy = misEnt.filter(p => p.pago === 'Efectivo').reduce((a, p) => a + Number(p.totalCobroFinal || p.tarifaDomicilio || p.valor || 0), 0);
    const trHoy = misEnt.filter(p => p.pago !== 'Efectivo').reduce((a, p) => a + Number(p.totalCobroFinal || p.tarifaDomicilio || p.valor || 0), 0);
    const mCaja = document.getElementById('moto-caja-dia');
    if (mCaja) mCaja.innerHTML = `<div><p class="text-[10px] text-slate-400 font-bold">💰 DOMICILIOS HOY</p><p class="font-black text-emerald-600">${formatoPesos(ganHoy)}</p></div><div><p class="text-[10px] text-slate-400 font-bold">💵 EFECTIVO</p><p class="font-black text-slate-900">${formatoPesos(efHoy)}</p></div><div><p class="text-[10px] text-slate-400 font-bold">📱 TRANSF.</p><p class="font-black text-blue-600">${formatoPesos(trHoy)}</p></div>`;

    const radarCnt = state.pedidos.filter(p => p.empresaId === currentUser.empresaId && p.estado === 'pendiente').length;
    const miosCnt = state.pedidos.filter(p => p.repartidorId === currentUser.id && ['asignado', 'en_camino'].includes(p.estado)).length;
    if ((prevMotoRadar !== -1 && radarCnt > prevMotoRadar) || (prevMotoMios !== -1 && miosCnt > prevMotoMios)) sonarAlertaDomiciliario();
    prevMotoRadar = radarCnt; prevMotoMios = miosCnt;

    enriquecerTarjetas('moto-mis-pedidos', 'moto_activo');
    enriquecerTarjetas('moto-radar-pedidos', 'moto_radar');
  };

  // SUPER ADMIN PRO (Cerebro Admin mejorado)
  const origRenderAdmin = window.renderAdmin;
  window.renderAdmin = function () {
    origRenderAdmin();
    const cfg = getTarifaCfg(), movido = state.pedidos.filter(p => p.estado === 'entregado').reduce((a, p) => a + Number(p.tarifaDomicilio || p.valor || 0), 0);
    let extraBox = document.getElementById('adm-pro-tools');
    if (!extraBox) {
      extraBox = document.createElement('div'); extraBox.id = 'adm-pro-tools'; extraBox.className = 'bg-white p-4 rounded-3xl border shadow-sm space-y-3 text-xs';
      const panelAdm = document.getElementById('panel-admin');
      panelAdm.insertBefore(extraBox, panelAdm.children[1]);
    }
    extraBox.innerHTML = `
      <div class="flex flex-wrap justify-between items-center gap-2">
        <div><p class="font-black text-sm text-slate-900">⚡ Control Maestro Villavicencio</p><p class="text-[11px] text-slate-500">Total movido en entregas: <strong class="text-emerald-600">${formatoPesos(movido)}</strong></p></div>
        <div class="flex gap-1.5">
          <button type="button" onclick="admToggleRecargo()" class="px-3 py-2 rounded-xl font-bold ${cfg.recargo > 0 ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-white'}">${cfg.recargo > 0 ? `🌧️ Lluvia/Noche ON (+${formatoPesos(cfg.recargo)})` : '☀️ Tarifa Normal'}</button>
          <button type="button" onclick="gpsExportarCSV(null)" class="bg-emerald-600 text-white font-bold px-3 py-2 rounded-xl">📊 CSV Global</button>
        </div>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t">
        <div><label class="text-[10px] font-bold text-slate-500">Mínima ($)</label><input id="adm-tar-min" type="number" value="${cfg.min}" class="w-full border rounded-xl p-2 font-bold"></div>
        <div><label class="text-[10px] font-bold text-slate-500">Valor Km ($)</label><input id="adm-tar-km" type="number" value="${cfg.km}" class="w-full border rounded-xl p-2 font-bold"></div>
        <div class="col-span-2 sm:col-span-1 flex items-end"><button type="button" onclick="admGuardarTarifas()" class="w-full bg-indigo-600 text-white font-bold py-2.5 rounded-xl">💾 Aplicar Tarifas</button></div>
      </div>
      <div class="flex gap-1.5 pt-1">
        <input id="adm-anuncio-txt" type="text" value="${escapeHtml(state.config?.anuncioGlobal || '')}" placeholder="📢 Anuncio global en vivo para todos..." class="flex-1 border rounded-xl px-3 py-2">
        <button type="button" onclick="admGuardarAnuncio()" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl">Publicar</button>
      </div>`;

    // Mejorar tarjetas de empresas en Admin (+50 Prueba, Recarga Custom, Abrir Tienda)
    document.querySelectorAll('#aview-empresas > div').forEach
