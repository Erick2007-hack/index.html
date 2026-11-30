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

  function getPctGerente(emp, ped = null) {
    if (ped && typeof ped.pctGerente === 'number') return ped.pctGerente;
    if (emp && typeof emp.porcentajeGerente === 'number') return emp.porcentajeGerente;
    return 20;
  }

  function calcularDesglosePedido(p, emp) {
    const cfg = getTarifaCfg();
    const tarifa = redondearMil(Number(p.tarifaDomicilio || cfg.min));
    const extraMoto = Number(p.pagoDomiciliario || 0);
    const propina = Math.max(0, Number(p.propina || 0));
    const montoCompra = Math.max(0, Number(p.montoCompra || 0));
    const totalSinPropina = Number(p.totalCobroFinal || p.valor || tarifa);
    const mercancia = Math.max(0, totalSinPropina - tarifa - extraMoto);
    const pctGer = getPctGerente(emp, p);
    const comGer = Math.round(tarifa * (pctGer / 100));
    const ganMotoSinPropina = tarifa - comGer;
    const ganMotoConPropina = ganMotoSinPropina + propina;
    const pasarGerente = comGer + mercancia;
    const totalCobroCliente = totalSinPropina + propina;
    return {
      tarifa, extraMoto, montoCompra, mercancia, propina,
      totalSinPropina, totalCobroCliente, pctGer, comGer,
      ganMotoSinPropina, ganMotoConPropina, pasarGerente
    };
  }

  function iniciosPeriodo() {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth();
    const hoy = new Date(y, m, n.getDate()).getTime();
    const day = n.getDay() === 0 ? 7 : n.getDay();
    const semana = new Date(y, m, n.getDate() - (day - 1)).getTime();
    const quincena = new Date(y, m, n.getDate() <= 15 ? 1 : 16).getTime();
    const mes = new Date(y, m, 1).getTime();
    return { hoy, semana, quincena, mes };
  }

  let sharedAudioCtx = null;
  function getAudioCtx() {
    if (!sharedAudioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      sharedAudioCtx = new AC();
    }
    if (sharedAudioCtx.state === 'suspended') sharedAudioCtx.resume().catch(() => {});
    return sharedAudioCtx;
  }
  const unlockAudio = () => { try { getAudioCtx(); } catch (e) {} };
  document.addEventListener('touchstart', unlockAudio, { once: true });
  document.addEventListener('click', unlockAudio, { once: true });

  window.sonarAlertaDomiciliario = function () {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try { navigator.vibrate?.([450, 150, 450, 150, 700]); } catch (e) {}
    try {
      const ctx = getAudioCtx(), t = ctx.currentTime;
      [880, 1175, 880, 1175, 1397, 1175, 1397, 1568].forEach((f, i) => {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t + i * 0.3);
        g.gain.setValueAtTime(0.32, t + i * 0.3);
        g.gain.exponentialRampToValueAtTime(0.01, t + i * 0.3 + 0.28);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(t + i * 0.3); osc.stop(t + i * 0.3 + 0.29);
      });
    } catch (e) {}
  };

  window.sonarAlertaGerente = function () {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try { navigator.vibrate?.([250, 120, 250]); } catch (e) {}
    try {
      const ctx = getAudioCtx(), t = ctx.currentTime;
      [1046, 1318, 1046, 1318].forEach((f, i) => {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + i * 0.28);
        g.gain.setValueAtTime(0.45, t + i * 0.28);
        g.gain.exponentialRampToValueAtTime(0.005, t + i * 0.28 + 0.26);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(t + i * 0.28); osc.stop(t + i * 0.28 + 0.27);
      });
    } catch (e) {}
  };

  window.reproducirSonido = function (freq = 880) {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try {
      const ctx = getAudioCtx(), osc = ctx.createOscillator(), g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      g.gain.setValueAtTime(0.18, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.3);
    } catch (e) {}
  };

  let wakeLockObj = null;
  window.toggleWakeLockMoto = async function () {
    const btn = document.getElementById('btn-moto-wakelock');
    if (wakeLockObj) {
      try { await wakeLockObj.release(); } catch (e) {}
      wakeLockObj = null;
      if (btn) btn.textContent = '🌙 Pantalla Normal';
      return toast('Pantalla en modo normal', 'info');
    }
    if (!('wakeLock' in navigator)) return toast('Tu navegador no soporta pantalla fija', 'warning');
    try {
      wakeLockObj = await navigator.wakeLock.request('screen');
      if (btn) btn.textContent = '⚡ Pantalla Siempre Activa';
      toast('⚡ Radar activo: no se apagará', 'success');
    } catch (e) { toast('No se pudo activar pantalla despierta', 'error'); }
  };

  const LUGARES_VILLA = [
    { nombre: 'C.C. Viva', lat: 4.1260, lng: -73.6373, dir: 'C.C. Viva Villavicencio, Cl. 7 #45-185' },
    { nombre: 'Unicentro', lat: 4.1419, lng: -73.6339, dir: 'C.C. Unicentro, Av. 40 #26C-10, Villavicencio' },
    { nombre: 'C.C. Único', lat: 4.1287, lng: -73.6245, dir: 'C.C. Único Outlet, Cra. 22 #8C-67, Villavicencio' },
    { nombre: 'Centro', lat: 4.1528, lng: -73.6371, dir: 'Centro, Villavicencio, Meta' }
  ];

  const css = document.createElement('link');
  css.rel = 'stylesheet';
  css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  document.head.appendChild(css);

  const ljs = document.createElement('script');
  ljs.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  ljs.onload = () => { inicializarMapas(); };
  document.head.appendChild(ljs);

  const baseCtx = () => ({
    oLat: null, oLng: null, dLat: null, dLng: null,
    km: 0, min: 0, tarifa: 8000, propina: 0,
    mode: 'dest', servicio: 'tienda', devuelta: '',
    map: null, mO: null, mD: null, routeLayer: null
  });
  const gpsState = { cli: baseCtx(), ger: baseCtx() };
  let searchTimers = {};

  function normalizarDirCol(txt) {
    return txt.replace(/[#°º]/g, ' ')
      .replace(/\b(no|num|nro)\.?\s*/gi, ' ')
      .replace(/\b(cra|kr|krr|cr)\.?\b/gi, 'Carrera')
      .replace(/\b(cl|cll)\.?\b/gi, 'Calle')
      .replace(/\b(av|avda)\.?\b/gi, 'Avenida')
      .replace(/\b(dg|diag)\.?\b/gi, 'Diagonal')
      .replace(/\b(tv|transv)\.?\b/gi, 'Transversal')
      .replace(/\s+/g, ' ').trim();
  }

  function formatearFeaturePhoton(f) {
    const p = f.properties || {};
    const calle = [p.street, p.housenumber].filter(Boolean).join(' # ');
    const titulo = p.name && p.name !== p.street ? p.name : (calle || p.district || p.city || 'Villavicencio');
    const sub = [...new Set([calle && p.name ? calle : '', p.district || p.suburb, p.city || p.town || 'Villavicencio'].filter(Boolean))];
    return {
      titulo,
      subtitulo: sub.join(', '),
      completo: [titulo, ...sub].filter(Boolean).join(', '),
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0]
    };
  }

  async function reverseGeocode(lat, lng) {
    try {
      const r1 = await fetch(`https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}`);
      const d1 = await r1.json();
      if (d1.features?.[0]) {
        const txt = formatearFeaturePhoton(d1.features[0]).completo;
        if (txt) return txt;
      }
    } catch (e) {}
    try {
      const r2 = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
      const d2 = await r2.json();
      if (d2.display_name) return d2.display_name.split(',').slice(0, 3).join(',').trim();
    } catch (e) {}
    return `Villavicencio (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371, rad = x => x * Math.PI / 180;
    const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function actualizarBotonCliente() {
    const s = gpsState.cli;
    const btn = document.getElementById('btn-pedir-cli');
    const lbl = document.getElementById('cli-tarifa-fija-lbl');
    const total = s.tarifa + (s.propina || 0);
    if (lbl) lbl.textContent = s.propina > 0 ? `${formatoPesos(s.tarifa)} + ${formatoPesos(s.propina)} prop.` : formatoPesos(s.tarifa);
    if (btn) btn.textContent = s.dLat ? `🚀 Confirmar Domicilio • ${formatoPesos(total)} COP` : '🚀 Solicitar Domicilio Ahora';
  }

  async function calcularRuta(ctxKey) {
    const s = gpsState[ctxKey], cfg = getTarifaCfg();
    const out = document.getElementById(`${ctxKey}-gps-resumen`);
    dibujarEnMapa(ctxKey, null);
    if (!s.oLat || !s.dLat) {
      if (out) {
        out.innerHTML = `<div class="flex justify-between text-slate-500"><span>📍 Marca recogida y entrega en Villavicencio</span><strong>Mín. ${formatoPesos(cfg.min + cfg.recargo)}</strong></div>`;
      }
      if (ctxKey === 'cli') actualizarBotonCliente();
      return;
    }

    let km = haversineKm(s.oLat, s.oLng, s.dLat, s.dLng) * 1.25;
    let min = Math.max(5, Math.round(km * 3)), geo = null;
    try {
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(), 4500);
      const url = `https://router.project-osrm.org/route/v1/driving/${s.oLng},${s.oLat};${s.dLng},${s.dLat}?overview=full&geometries=geojson`;
      const res = await fetch(url, { signal: ctrl.signal });
      const data = await res.json();
      if (data.routes?.[0]) {
        km = data.routes[0].distance / 1000;
        min = Math.max(4, Math.round(data.routes[0].duration / 60));
        geo = data.routes[0].geometry;
      }
    } catch (e) {}

    s.km = Math.max(0.1, Number(km.toFixed(2)));
    s.min = min;
    s.tarifa = redondearMil(s.km * cfg.km, cfg.min) + cfg.recargo;
    const fuera = haversineKm(s.dLat, s.dLng, VILLA_LAT, VILLA_LNG) > 16 || haversineKm(s.oLat, s.oLng, VILLA_LAT, VILLA_LNG) > 16;

    if (out) {
      out.innerHTML = `
        <div class="flex justify-between items-center">
          <div>
            <p class="text-[11px] font-bold text-slate-500 uppercase">Recorrido</p>
            <p class="text-sm font-black text-slate-900">🛣️ ${s.km} km <span class="text-xs font-normal text-slate-500">• ~${s.min} min</span></p>
          </div>
          <div class="text-right">
            <p class="text-[10px] font-bold text-emerald-700 uppercase">Tarifa</p>
            <p class="text-lg font-black text-emerald-600">${formatoPesos(s.tarifa)}</p>
          </div>
        </div>
        <p class="text-[10px] text-slate-500 mt-1 border-t pt-1">Mín. ${formatoPesos(cfg.min)} • ${formatoPesos(cfg.km)}/km${cfg.recargo > 0 ? ` • ⚡ +${formatoPesos(cfg.recargo)}` : ''}</p>
        ${fuera ? '<p class="text-[10px] font-bold text-amber-700 mt-1">⚠️ Fuera del casco urbano.</p>' : ''}`;
    }
    if (ctxKey === 'cli') actualizarBotonCliente();
    else {
      const vg = document.getElementById('gped-valor');
      if (vg && !vg.dataset.manualEdit) vg.value = s.tarifa;
    }
    dibujarEnMapa(ctxKey, geo);
  }

  function crearPinIcon(texto, bg) {
    const html = `<div style="background:${bg};color:#fff;font-weight:800;font-size:11px;padding:4px 9px;border-radius:999px;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.35);white-space:nowrap;transform:translate(-50%,-50%)">${texto}</div>`;
    return L.divIcon({ className: '', html, iconSize: [0, 0] });
  }

  function dibujarEnMapa(ctxKey, geo) {
    const s = gpsState[ctxKey];
    if (!window.L || !s.map) return;
    if (s.mO) s.map.removeLayer(s.mO);
    if (s.mD) s.map.removeLayer(s.mD);
    if (s.routeLayer) s.map.removeLayer(s.routeLayer);
    const bounds = [];
    if (s.oLat && s.oLng) {
      s.mO = L.marker([s.oLat, s.oLng], { draggable: true, icon: crearPinIcon('📍 Recogida', '#2563eb') }).addTo(s.map);
      s.mO.on('dragend', async ev => {
        const ll = ev.target.getLatLng();
        s.oLat = ll.lat; s.oLng = ll.lng;
        const inp = document.getElementById(`${ctxKey}-gps-orig-txt`);
        if (inp) inp.value = await reverseGeocode(ll.lat, ll.lng);
        calcularRuta(ctxKey);
      });
      bounds.push([s.oLat, s.oLng]);
    }
    if (s.dLat && s.dLng) {
      s.mD = L.marker([s.dLat, s.dLng], { draggable: true, icon: crearPinIcon('🏁 Entrega', '#059669') }).addTo(s.map);
      s.mD.on('dragend', async ev => {
        const ll = ev.target.getLatLng();
        s.dLat = ll.lat; s.dLng = ll.lng;
        const inp = document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion');
        if (inp) inp.value = await reverseGeocode(ll.lat, ll.lng);
        calcularRuta(ctxKey);
      });
      bounds.push([s.dLat, s.dLng]);
    }
    if (geo) s.routeLayer = L.geoJSON(geo, { style: { color: '#10b981', weight: 5, opacity: 0.9 } }).addTo(s.map);
    else if (bounds.length === 2) s.routeLayer = L.polyline(bounds, { color: '#10b981', weight: 4, dashArray: '6,6' }).addTo(s.map);
    if (bounds.length === 2) s.map.fitBounds(bounds, { padding: [38, 38] });
    else if (bounds.length === 1) s.map.setView(bounds[0], 16);
  }

  function crearMapa(ctxKey, contId) {
    if (!window.L || gpsState[ctxKey].map) return;
    const el = document.getElementById(contId);
    if (!el) return;
    const map = L.map(contId).setView([VILLA_LAT, VILLA_LNG], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OSM Villavicencio' }).addTo(map);
    map.on('click', async ev => {
      const s = gpsState[ctxKey], { lat, lng } = ev.latlng, dirTxt = await reverseGeocode(lat, lng);
      if (s.mode === 'orig') {
        s.oLat = lat; s.oLng = lng;
        const i = document.getElementById(`${ctxKey}-gps-orig-txt`);
        if (i) i.value = dirTxt;
        toast('📍 Recogida ubicada', 'info');
      } else {
        s.dLat = lat; s.dLng = lng;
        const i = document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion');
        if (i) i.value = dirTxt;
        toast('🏁 Entrega ubicada', 'info');
      }
      calcularRuta(ctxKey);
    });
    gpsState[ctxKey].map = map;
    dibujarEnMapa(ctxKey, null);
  }

  window.gpsLimpiarRuta = function (ctxKey) {
    const s = gpsState[ctxKey], cfg = getTarifaCfg();
    s.dLat = null; s.dLng = null; s.km = 0; s.min = 0;
    s.tarifa = cfg.min + cfg.recargo; s.propina = 0; s.devuelta = '';
    if (ctxKey === 'cli') {
      const dv = document.querySelector('#cli-box-devuelta select'); if (dv) dv.value = '';
      const mc = document.getElementById('cli-monto-compra'); if (mc) mc.value = '';
      gpsSetPropina(0);
    } else {
      const v = document.getElementById('gped-valor'); if (v) delete v.dataset.manualEdit;
      const mc = document.getElementById('ger-monto-compra'); if (mc) mc.value = '';
    }
    calcularRuta(ctxKey);
  };

  window.gpsSetPropina = function (monto) {
    if (monto === 'custom') {
      const inp = prompt('¿Propina para el domiciliario? ($)', '4000');
      if (inp === null) return;
      monto = Math.max(0, Math.round(Number(inp) / 500) * 500);
    }
    gpsState.cli.propina = Math.max(0, Number(monto || 0));
    const onC = 'py-1.5 px-2 rounded-xl text-[11px] font-black bg-emerald-600 text-white shadow-sm';
    const offC = 'py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white border border-emerald-200 text-emerald-800';
    [0, 2000, 3000, 5000].forEach(v => {
      const b = document.getElementById(`cli-prop-${v}`);
      if (b) b.className = gpsState.cli.propina === v ? onC : offC;
    });
    const bC = document.getElementById('cli-prop-custom');
    if (bC) {
      const otro = ![0, 2000, 3000, 5000].includes(gpsState.cli.propina);
      bC.className = otro ? onC : offC;
      bC.textContent = otro ? formatoPesos(gpsState.cli.propina) : 'Otro $';
    }
    actualizarBotonCliente();
  };

  window.gpsUsarActual = function (ctxKey, tipo) {
    if (!navigator.geolocation) return toast('Sin soporte GPS', 'error');
    toast('Buscando tu ubicación exacta...', 'info');
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude;
      const dirTxt = await reverseGeocode(lat, lng), s = gpsState[ctxKey];
      if (tipo === 'orig') {
        s.oLat = lat; s.oLng = lng;
        document.getElementById(`${ctxKey}-gps-orig-txt`).value = dirTxt;
        toast('📍 Ubicación actual puesta en Recogida', 'success');
      } else {
        s.dLat = lat; s.dLng = lng;
        document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion').value = dirTxt;
        toast('🏁 Ubicación actual puesta en Entrega', 'success');
      }
      calcularRuta(ctxKey);
    }, () => toast('Activa el GPS o toca el mapa', 'error'), { enableHighAccuracy: true, timeout: 9000 });
  };

  window.gpsElegirSugerencia = function (ctxKey, tipo, lat, lng, texto) {
    const s = gpsState[ctxKey];
    if (tipo === 'orig') {
      s.oLat = lat; s.oLng = lng;
      document.getElementById(`${ctxKey}-gps-orig-txt`).value = texto;
    } else {
      s.dLat = lat; s.dLng = lng;
      document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion').value = texto;
    }
    document.getElementById(`${ctxKey}-sug-${tipo}`).classList.add('hidden');
    calcularRuta(ctxKey);
  };

  window.gpsQuickLugar = async function (ctxKey, idxOrBarrio) {
    const s = gpsState[ctxKey], tipo = s.mode === 'orig' ? 'orig' : 'dest';
    if (typeof idxOrBarrio === 'number') {
      const l = LUGARES_VILLA[idxOrBarrio];
      gpsElegirSugerencia(ctxKey, tipo, l.lat, l.lng, l.dir);
      return toast(`Ubicado: ${l.nombre}`, 'success');
    }
    toast(`Buscando ${idxOrBarrio}...`, 'info');
    try {
      const q = encodeURIComponent(`${idxOrBarrio}, Villavicencio, Meta`);
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${q}`);
      const arr = await res.json();
      if (arr?.[0]) {
        gpsElegirSugerencia(ctxKey, tipo, +arr[0].lat, +arr[0].lon, `${idxOrBarrio}, Villavicencio`);
        toast(`Ubicado: ${idxOrBarrio}`, 'success');
      }
    } catch (e) {}
  };

  window.gpsBuscarExacto = async function (ctxKey, tipo) {
    const id = tipo === 'orig' ? `${ctxKey}-gps-orig-txt` : (ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion');
    let q = normalizarDirCol(document.getElementById(id)?.value || '');
    if (q.length < 3) return toast('Escribe al menos 3 letras', 'warning');
    if (!q.toLowerCase().includes('villavicencio')) q += ', Villavicencio, Meta, Colombia';
    const box = document.getElementById(`${ctxKey}-sug-${tipo}`);
    box.innerHTML = '<div class="p-2 text-[11px] text-slate-400">Buscando...</div>';
    box.classList.remove('hidden');
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=5&q=${encodeURIComponent(q)}`);
      const arr = await res.json();
      if (!arr.length) { box.innerHTML = '<div class="p-2 text-[11px] text-amber-700">Toca el mapa.</div>'; return; }
      box.innerHTML = arr.map(it => {
        const nom = it.display_name.split(',').slice(0, 3).join(', '), sf = escapeHtml(nom).replace(/'/g, '');
        return `<button type="button" onclick="gpsElegirSugerencia('${ctxKey}','${tipo}',${it.lat},${it.lon},'${sf}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-[11px]">📍 <strong>${escapeHtml(nom)}</strong></button>`;
      }).join('');
    } catch (e) { box.classList.add('hidden'); }
  };

  function conectarAutocompletado(ctxKey, tipo, inputId) {
    const inp = document.getElementById(inputId), box = document.getElementById(`${ctxKey}-sug-${tipo}`);
    if (!inp || !box || inp.dataset.gpsHook) return;
    inp.dataset.gpsHook = '1'; inp.setAttribute('autocomplete', 'off');
    inp.addEventListener('input', () => {
      clearTimeout(searchTimers[`${ctxKey}-${tipo}`]);
      const raw = inp.value.trim();
      if (raw.length < 3) { box.classList.add('hidden'); return; }
      searchTimers[`${ctxKey}-${tipo}`] = setTimeout(async () => {
        let q = normalizarDirCol(raw);
        if (!q.toLowerCase().includes('villavicencio')) q += ' Villavicencio';
        try {
          const res = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=${VILLA_LAT}&lon=${VILLA_LNG}`);
          const data = await res.json();
          const feats = (data.features || []).filter(f => !f.properties?.countrycode || f.properties.countrycode.toUpperCase() === 'CO');
          let h = feats.map(f => {
            const i = formatearFeaturePhoton(f), sf = escapeHtml(i.completo).replace(/'/g, '');
            return `<button type="button" onclick="gpsElegirSugerencia('${ctxKey}','${tipo}',${i.lat},${i.lng},'${sf}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-xs"><div class="font-bold text-slate-800">📍 ${escapeHtml(i.titulo)}</div><div class="text-[10px] text-slate-500">${escapeHtml(i.subtitulo)}</div></button>`;
          }).join('');
          h += `<button type="button" onclick="gpsBuscarExacto('${ctxKey}','${tipo}')" class="w-full text-left px-3 py-2 bg-slate-50 text-blue-700 font-bold text-[11px]">🔍 Búsqueda exacta en Villavicencio</button>`;
          box.innerHTML = h; box.classList.remove('hidden');
        } catch (e) {}
      }, 320);
    });
    document.addEventListener('click', ev => { if (!box.contains(ev.target) && ev.target !== inp) box.classList.add('hidden'); });
  }

  window.gpsSetModo = function (ctxKey, mode) {
    gpsState[ctxKey].mode = mode;
    toast(mode === 'orig' ? 'Toca el mapa para 📍 Recogida' : 'Toca el mapa para 🏁 Entrega', 'info');
  };

  window.gpsSetServicio = function (tipo) {
    gpsState.cli.servicio = tipo;
    const on = 'py-2.5 px-2 rounded-xl text-[11px] font-black bg-slate-900 text-white';
    const off = 'py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600';
    ['tienda', 'mandado', 'compra'].forEach(t => {
      const b = document.getElementById(`cli-srv-${t}`);
      if (b) b.className = t === tipo ? on : off;
    });
    const det = document.getElementById('ped-detalle');
    if (det) det.placeholder = tipo === 'tienda' ? '¿Qué deseas pedir del restaurante?' : (tipo === 'mandado' ? '¿Qué paquete envías?' : '¿Qué compramos por ti?');
    if (tipo !== 'tienda') gpsSetModo('cli', 'orig');
  };

  window.gpsAddNota = function (txt) {
    const det = document.getElementById('ped-detalle');
    if (det && !det.value.includes(txt)) det.value = det.value.trim() ? `${det.value.trim()} • ${txt}` : txt;
  };

  window.gpsSetDevuelta = function (val) { gpsState.cli.devuelta = val; toast(val ? `Devueltas de ${val}` : 'Pago exacto', 'info'); };

  window.gpsGuardarTienda = function () {
    const emp = empresaActual();
    if (!emp || !navigator.geolocation) return toast('Activa tu GPS', 'error');
    toast('Guardando ubicación GPS...', 'info');
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude, dir = await reverseGeocode(lat, lng);
      await dbUpdate('empresas', emp.id, { gpsLat: lat, gpsLng: lng, gpsDir: dir });
      toast(`📍 Guardado: ${dir}`, 'success');
    }, () => toast('Permiso de ubicación denegado', 'error'), { enableHighAccuracy: true });
  };

  window.gpsGuardarPorcentaje = async function () {
    const emp = empresaActual(); if (!emp) return;
    const pct = Math.min(90, Math.max(0, Math.round(Number(document.getElementById('ger-pct-input')?.value || 0))));
    await dbUpdate('empresas', emp.id, { porcentajeGerente: pct });
    toast(`🤝 Acuerdo: Gerente ${pct}% • Moto ${100 - pct}%`, 'success');
  };

  window.gpsCompartirTiendaWA = function () {
    const emp = empresaActual(); if (!emp) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(`¡Pide tu domicilio directo en *${emp.nombre}* (Villavicencio)! 🚀\n${obtenerUrlTienda(emp.slug)}`)}`, '_blank');
  };

  window.gpsAsignarHorarioMoto = async function (motoId) {
    const m = state.usuarios.find(u => u.id === motoId); if (!m) return;
    const hor = prompt(`Horario para ${m.nombre}:`, m.horarioEntrada || '8:00 AM - 6:00 PM');
    if (hor !== null) { await dbUpdate('usuarios', motoId, { horarioEntrada: hor.trim() }); toast('🕒 Horario guardado', 'success'); }
  };

  window.gpsReportarBaseMoto = async function () {
    if (!currentUser) return;
    const val = Math.max(0, Math.round(Number(document.getElementById('moto-base-input')?.value || 0)));
    await dbUpdate('usuarios', currentUser.id, { baseEfectivo: val, sinBaseAlerta: val <= 0, soloSinCompra: false, baseReportadaAt: Date.now() });
    toast(val > 0 ? `💵 Base: ${formatoPesos(val)}` : '⚠️ SIN BASE ($0) — Avisado al gerente', val > 0 ? 'success' : 'warning');
  };

  window.gpsPrestarBaseGerente = async function (motoId) {
    const m = state.usuarios.find(u => u.id === motoId); if (!m) return;
    const inp = prompt(`¿Cuánta base prestas hoy a ${m.nombre}? ($)\n(Para devolver al corte)`, '30000');
    if (inp === null) return;
    const monto = Math.max(0, Math.round(Number(inp)));
    await dbUpdate('usuarios', motoId, { baseEfectivo: monto, basePrestadaGerente: monto, sinBaseAlerta: monto <= 0, soloSinCompra: false, baseReportadaAt: Date.now() });
    toast(`💵 Base de ${formatoPesos(monto)} asignada`, 'success');
  };

  window.gpsMarcarSoloSinCompra = async function (motoId) {
    const m = state.usuarios.find(u => u.id === motoId); if (!m) return;
    const nuevo = !m.soloSinCompra;
    await dbUpdate('usuarios', motoId, { soloSinCompra: nuevo, sinBaseAlerta: false });
    toast(nuevo ? '🏷️ Solo sin compra' : '🔄 Pedidos normales', 'info');
  };

  window.gpsRegistrarPagoMoto = async function (pedidoId) {
    const ped = state.pedidos.find(p => p.id === pedidoId); if (!ped) return;
    const monto = Math.max(0, Math.round(Number(document.getElementById(`moto-gasto-${pedidoId}`)?.value || 0)));
    const nota = (document.getElementById(`moto-nota-${pedidoId}`)?.value || '').trim();
    const tarifa = redondearMil(Number(ped.tarifaDomicilio || getTarifaCfg().min)), total = tarifa + monto;
    await dbUpdate('pedidos', pedidoId, { pagoDomiciliario: monto, notaPagoDomiciliario: nota, totalCobroFinal: total, valor: total });
    reproducirSonido(980);
    toast(`✅ Cobro actualizado: ${formatoPesos(total)}`, 'success');
  };

  window.gpsCopiarTicket = function (pedidoId) {
    const p = state.pedidos.find(x => x.id === pedidoId); if (!p) return;
    const emp = state.empresas.find(e => e.id === p.empresaId), d = calcularDesglosePedido(p, emp);
    const tk = [
      `⚡ *${p.empresaNombre}* • *${p.codigo}*`,
      `👤 ${p.clienteNombre} • 📦 ${p.detalle}`,
      `📍 Recogida: ${p.origenTexto || p.empresaNombre}`,
      `🏁 Entrega: ${p.direccion} (${p.distanciaKm || 0} km)`,
      `💵 Domicilio: ${formatoPesos(d.tarifa)}`,
      d.montoCompra > 0 ? `🛒 Compra: ${formatoPesos(d.montoCompra)}` : '',
      d.extraMoto > 0 ? `🧾 Pagado moto: ${formatoPesos(d.extraMoto)}` : '',
      `💰 *TOTAL: ${formatoPesos(d.totalSinPropina)}* (${p.pago})`,
      `🤝 Ger ${d.pctGer}% (${formatoPesos(d.comGer)}) • Moto ${100 - d.pctGer}% (${formatoPesos(d.ganMotoSinPropina)})`,
      `🔐 PIN: *${p.pin}*`
    ].filter(Boolean).join('\n');
    copiarTexto(tk, '📋 Ticket copiado');
  };

  window.gpsCopiarCorte = function () {
    const emp = empresaActual(); if (!emp) return;
    const { hoy } = iniciosPeriodo();
    const ent = state.pedidos.filter(p => p.empresaId === emp.id && p.estado === 'entregado' && p.createdAt >= hoy);
    const motos = state.usuarios.filter(u => u.rol === 'moto' && u.empresaId === emp.id);
    if (!ent.length && !motos.some(m => m.basePrestadaGerente > 0)) return toast('Sin movimientos hoy', 'warning');
    const pct = getPctGerente(emp), porM = {};
    ent.forEach(p => {
      const k = p.repartidorNombre || 'Sin asignar', d = calcularDesglosePedido(p, emp);
      if (!porM[k]) porM[k] = { cnt: 0, pasar: 0, queda: 0, prest: 0 };
      porM[k].cnt++; porM[k].pasar += d.pasarGerente; porM[k].queda += d.ganMotoSinPropina;
    });
    motos.forEach(m => {
      if (m.basePrestadaGerente > 0 && new Date(m.baseReportadaAt || 0).getTime() >= hoy) {
        if (!porM[m.nombre]) porM[m.nombre] = { cnt: 0, pasar: 0, queda: 0, prest: 0 };
        porM[m.nombre].prest = Number(m.basePrestadaGerente || 0);
      }
    });
    let txt = `💼 *CORTE HOY - ${emp.nombre}* (${pct}%/${100 - pct}%)\n\n`;
    Object.entries(porM).forEach(([n, v]) => {
      txt += `🏍️ *${n}* (${v.cnt})\n  • Pasar Gerente: *${formatoPesos(v.pasar + v.prest)}*${v.prest > 0 ? ` (incl. ${formatoPesos(v.prest)} base)` : ''}\n  • Queda Moto: ${formatoPesos(v.queda)}\n`;
    });
    copiarTexto(txt, '📋 Corte copiado');
  };

  function obtenerColaTurnos(empresaId) {
    const motos = state.usuarios.filter(u => u.rol === 'moto' && u.empresaId === empresaId && u.activo !== false);
    const actIds = new Set(state.pedidos.filter(p => p.empresaId === empresaId && ['asignado', 'en_camino'].includes(p.estado) && p.repartidorId).map(p => p.repartidorId));
    const libres = motos.filter(m => m.online && !actIds.has(m.id)).sort((a, b) => (a.ultimoEntregaAt || a.createdAt || 0) - (b.ultimoEntregaAt || b.createdAt || 0));
    return { libres, enRuta: motos.filter(m => actIds.has(m.id)) };
  }
  window.gpsObtenerColaTurnos = obtenerColaTurnos;

  window.gpsAsignarSiguiente = async function (pedidoId) {
    const emp = empresaActual(); if (!emp) return;
    const cola = obtenerColaTurnos(emp.id);
    if (!cola.libres.length) return toast('No hay repartidores libres', 'warning');
    await asignarRepartidor(pedidoId, cola.libres[0].id);
  };

  function formatoWaColombia(tel) { const n = String(tel || '').replace(/\D/g, ''); return (n.length === 10 && n.startsWith('3')) ? `57${n}` : n; }
  window.gpsFormatoWa = formatoWaColombia;

  function gpsTiempoBadge(ped) {
    if (!['pendiente', 'asignado', 'en_camino'].includes(ped.estado)) return '';
    const m = Math.max(0, Math.floor((Date.now() - Number(ped.createdAt || Date.now())) / 60000));
    if (m >= 20) return `<span class="bg-red-600 text-white px-2 py-0.5 rounded-full text-[10px] font-black animate-pulse">🔴 ${m} min</span>`;
    if (m >= 10) return `<span class="bg-amber-400 text-slate-950 px-2 py-0.5 rounded-full text-[10px] font-black">🟡 ${m} min</span>`;
    return `<span class="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full text-[10px] font-bold">🟢 ${m} min</span>`;
  }
  window.gpsTiempoBadge = gpsTiempoBadge;

  window.gpsFiltrarLista = function (contId, txt) {
    const q = (txt || '').trim().toLowerCase(), c = document.getElementById(contId);
    if (c) Array.from(c.children).forEach(el => { el.style.display = (!q || el.textContent.toLowerCase().includes(q)) ? '' : 'none'; });
  };

  window.gpsExportarCSV = function (soloEmpId = null) {
    const list = soloEmpId ? state.pedidos.filter(p => p.empresaId === soloEmpId) : state.pedidos;
    if (!list.length) return toast('Sin pedidos', 'warning');
    const esAdm = !soloEmpId;
    const rows = [esAdm ? ['Cod','Emp','Cli','Dir','KM','Dom','Compra','Propina','Extra','Total','ComGer','GanMoto','Est','Moto','Fecha']
      : ['Cod','Emp','Cli','Dir','KM','Dom','Compra','Extra','Total','ComGer','GanMoto','Est','Moto','Fecha']];
    list.forEach(p => {
      const e = state.empresas.find(x => x.id === p.empresaId), d = calcularDesglosePedido(p, e);
      const dir = (p.direccion || '').replace(/,/g, ' '), f = new Date(p.createdAt).toLocaleString('es-CO');
      rows.push(esAdm ? [p.codigo,p.empresaNombre,p.clienteNombre,dir,p.distanciaKm||0,d.tarifa,d.montoCompra,d.propina,d.extraMoto,d.totalCobroCliente,d.comGer,d.ganMotoConPropina,p.estado,p.repartidorNombre||'',f]
        : [p.codigo,p.empresaNombre,p.clienteNombre,dir,p.distanciaKm||0,d.tarifa,d.montoCompra,d.extraMoto,d.totalSinPropina,d.comGer,d.ganMotoSinPropina,p.estado,p.repartidorNombre||'',f]);
    });
    const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `reporte-${Date.now()}.csv`; a.click();
    toast('📊 CSV descargado', 'success');
  };

  async function crearCuentaSecundaria(email, pass, userDocData) {
    const secApp = firebase.apps.find(a => a.name === 'SecCreator') || firebase.initializeApp(FIREBASE_CONFIG, 'SecCreator');
    const secAuth = secApp.auth();
    try {
      const cred = await secAuth.createUserWithEmailAndPassword(email, pass), uid = cred.user.uid;
      userDocData.id = uid;
      await secApp.firestore().collection('usuarios').doc(uid).set(userDocData);
      return uid;
    } finally { try { await secAuth.signOut(); } catch (e) {} }
  }

  window.admCrearEmpresa = async function (e) {
    e.preventDefault();
    if (currentUser?.rol !== 'admin') return;
    const neg = document.getElementById('adm-ne-negocio').value.trim(), nom = document.getElementById('adm-ne-gerente').value.trim();
    const clv = document.getElementById('adm-ne-clave').value.trim().toUpperCase(), em = document.getElementById('adm-ne-email').value.trim().toLowerCase(), ps = document.getElementById('adm-ne-pass').value;
    if (state.empresas.some(x => x.claveEquipo.toUpperCase() === clv)) return toast('Clave de equipo ya existe', 'error');
    let slug = slugify(neg) || 'tienda';
    if (state.empresas.some(x => x.slug === slug)) slug += '-' + Math.floor(100 + Math.random() * 899);
    const com = Number(state.config?.comisionPorPedido || 1000), empId = generarId('emp'), now = Date.now();
    try {
      await crearCuentaSecundaria(em, ps, { nombre: nom, email: em, rol: 'gerente', empresaId: empId, telefono: '', online: true, activo: true, createdAt: now });
      await dbSet('empresas', empId, { id: empId, slug, nombre: neg, claveEquipo: clv, gerenteEmail: em, saldo: 50 * com, pruebaTotal: 50, enPrueba: true, porcentajeGerente: 20, abierta: true, activa: true, createdAt: now });
      e.target.reset(); toast(`🏢 Empresa ${neg} creada (+50 prueba) ✅`, 'success');
    } catch (err) { toast(err.message, 'error'); }
  };

  window.gerCrearDomiciliario = async function (e) {
    e.preventDefault();
    const emp = empresaActual();
    if (!emp || currentUser?.rol !== 'gerente') return;
    const nom = document.getElementById('ger-nm-nombre').value.trim(), tel = document.getElementById('ger-nm-tel').value.trim();
    const hor = document.getElementById('ger-nm-horario').value.trim(), em = document.getElementById('ger-nm-email').value.trim().toLowerCase(), ps = document.getElementById('ger-nm-pass').value;
    try {
      await crearCuentaSecundaria(em, ps, { nombre: nom, email: em, rol: 'moto', empresaId: emp.id, telefono: tel, horarioEntrada: hor || '8:00 AM - 6:00 PM', baseEfectivo: 0, sinBaseAlerta: false, online: false, activo: true, entregas: 0, createdAt: Date.now() });
      e.target.reset(); toast(`🏍️ Domiciliario ${nom} creado ✅`, 'success');
    } catch (err) { toast(err.message, 'error'); }
  };

  window.admCrearCajero = async function (e) {
    e.preventDefault();
    if (currentUser?.rol !== 'admin') return;
    const nom = document.getElementById('adm-nc-nombre').value.trim(), cta = document.getElementById('adm-nc-cuenta').value.trim();
    const em = document.getElementById('adm-nc-email').value.trim().toLowerCase(), ps = document.getElementById('adm-nc-pass').value;
    try {
      await crearCuentaSecundaria(em, ps, { nombre: nom, email: em, rol: 'cajero', empresaId: null, cuentaBanco: cta, telefono: '', online: true, activo: true, createdAt: Date.now() });
      e.target.reset(); toast(`👷 Cajero ${nom} creado ✅`, 'success');
    } catch (err) { toast(err.message, 'error'); }
  };

  window.cajeroSumarSaldo = async function (empId, montoFijo = null, recOrigenId = null) {
    if (currentUser?.rol !== 'cajero') return;
    const emp = state.empresas.find(e => e.id === empId); if (!emp) return;
    let m = montoFijo;
    if (!m) { const inp = prompt(`¿Cuánto dinero recibiste para SUMAR a ${emp.nombre}? ($):`, '20000'); if (inp === null) return; m = Math.round(Number(inp)); }
    if (!m || m <= 0) return toast('❌ Solo puedes SUMAR montos mayores a $0', 'error');
    const ref = prompt(`Referencia del pago (${currentUser.cuentaBanco || 'Asignada'}):`, 'REC-' + Math.floor(1000 + Math.random() * 8999));
    if (!ref || !ref.trim()) return toast('Anota la referencia', 'warning');
    await dbUpdate('empresas', empId, { saldo: Number(emp.saldo || 0) + m, enPrueba: false });
    const movId = generarId('caj');
    await dbSet('recargas', movId, { id: movId, tipo: 'movimiento_cajero', cajeroId: currentUser.id, cajeroNombre: currentUser.nombre, cuentaAsignada: currentUser.cuentaBanco || '', empresaId: emp.id, empresaNombre: emp.nombre, gerenteEmail: emp.gerenteEmail || '', monto: m, referencia: ref.trim(), recargaOrigenId: recOrigenId || null, estado: 'aplicada_cajero', liquidada: false, createdAt: Date.now() });
    reproducirSonido(960); toast(`✅ Sumado ${formatoPesos(m)} a ${emp.nombre}`, 'success');
  };

  window.admLiquidarCajero = async function (cajeroId) {
    if (currentUser?.rol !== 'admin') return;
    const p = state.recargas.filter(r => r.cajeroId === cajeroId && r.tipo === 'movimiento_cajero' && !r.liquidada);
    if (!p.length) return toast('Sin saldo pendiente', 'info');
    const tot = p.reduce((a, r) => a + Number(r.monto || 0), 0);
    if (!confirm(`¿Confirmas que ya recibiste ${formatoPesos(tot)}?`)) return;
    const batch = db.batch();
    p.forEach(r => batch.update(db.collection('recargas').doc(r.id), { liquidada: true, liquidadaAt: Date.now() }));
    await batch.commit(); toast(`✅ Corte de ${formatoPesos(tot)} liquidado`, 'success');
  };

  window.admAsignarCuentaCobro = async function (cta) {
    if (currentUser?.rol === 'admin') { await dbUpdate('saas_config', 'global', { datosBanco: cta }); toast(`🏦 Cuenta activa: ${cta}`, 'success'); }
  };

  window.admEditarCuentaCajero = async function (cajeroId) {
    const u = state.usuarios.find(x => x.id === cajeroId); if (!u) return;
    const c = prompt(`Nueva cuenta para ${u.nombre}:`, u.cuentaBanco || '');
    if (c !== null && c.trim()) { await dbUpdate('usuarios', cajeroId, { cuentaBanco: c.trim() }); toast('Cuenta actualizada ✅', 'success'); }
  };

  function widgetMapaHtml(k) {
    return `
      <div class="bg-slate-50 border rounded-2xl p-3 space-y-2 text-xs">
        <div class="flex justify-between items-center">
          <span class="font-black text-slate-800">📍 Recogida (Villavicencio)</span>
          <div class="flex gap-1">
            <button type="button" onclick="gpsSetModo('${k}','orig')" class="bg-white border px-2 py-0.5 rounded-lg font-bold text-[10px]">Pin Recogida</button>
            <button type="button" onclick="gpsSetModo('${k}','dest')" class="bg-slate-900 text-white px-2 py-0.5 rounded-lg font-bold text-[10px]">Pin Entrega</button>
          </div>
        </div>
        <div class="relative">
          <div class="flex gap-1.5">
            <input id="${k}-gps-orig-txt" type="text" placeholder="🔍 Dirección recogida..." class="flex-1 border rounded-xl p-2.5 text-xs bg-white">
            <button type="button" onclick="gpsUsarActual('${k}','orig')" class="bg-blue-600 text-white font-bold px-3 rounded-xl text-xs">📍 Mi GPS</button>
          </div>
          <div id="${k}-sug-orig" class="hidden mt-1 bg-white border rounded-2xl shadow-xl max-h-48 overflow-y-auto z-30 relative"></div>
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
        <div id="${k}-mapa-gps" class="w-full h-52 rounded-2xl border z-10"></div>
        <div id="${k}-gps-resumen" class="bg-white border-2 border-emerald-200 rounded-2xl p-3">
          <div class="flex justify-between text-slate-500"><span>📍 Marca recogida y entrega</span><strong>Mín. ${formatoPesos(getTarifaCfg().min)}</strong></div>
        </div>
      </div>`;
  }

  function renderAnuncioGlobal(contId) {
    const c = document.getElementById(contId); if (!c) return;
    let b = c.querySelector('.global-anuncio-box');
    const txt = (state.config?.anuncioGlobal || '').trim();
    const ll = state.config?.recargoActivo ? `🌧️ Tarifa Especial (+${formatoPesos(state.config.recargoMonto)})` : '';
    const msg = [ll, txt].filter(Boolean).join(' • ');
    if (!msg) { b?.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'global-anuncio-box bg-indigo-950 text-amber-300 px-4 py-2.5 rounded-2xl text-xs font-bold text-center'; c.insertBefore(b, c.firstChild); }
    b.textContent = `📢 ${msg}`;
  }

  function inyectarCliExtra(cfg) {
    const cliCard = document.getElementById('cli-card-tienda');
    if (cliCard && !document.getElementById('cli-banner-villavo')) {
      const b = document.createElement('div'); b.id = 'cli-banner-villavo';
      b.className = 'mb-3 bg-gradient-to-r from-slate-900 to-emerald-950 text-white p-3.5 rounded-2xl flex justify-between items-center';
      b.innerHTML = `<div><p class="text-[10px] uppercase text-emerald-300 font-bold">🌿 Cobertura Urbana</p><p class="text-sm font-black">Villavicencio, Meta</p></div><div class="text-right text-[10px] bg-white/10 px-2.5 py-1.5 rounded-xl"><p id="cli-tar-min-lbl" class="font-bold text-emerald-300">Mín: ${formatoPesos(cfg.min)}</p><p id="cli-tar-km-lbl" class="text-slate-300">${formatoPesos(cfg.km)}/km</p></div>`;
      cliCard.insertBefore(b, cliCard.firstChild);
      const srv = document.createElement('div'); srv.className = 'grid grid-cols-3 gap-1.5 mb-3';
      srv.innerHTML = `<button type="button" id="cli-srv-tienda" onclick="gpsSetServicio('tienda')" class="py-2.5 px-2 rounded-xl text-[11px] font-black bg-slate-900 text-white">🍔 Restaurante</button><button type="button" id="cli-srv-mandado" onclick="gpsSetServicio('mandado')" class="py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600">📦 Mandado</button><button type="button" id="cli-srv-compra" onclick="gpsSetServicio('compra')" class="py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600">🛍️ Compra</button>`;
      cliCard.insertBefore(srv, document.getElementById('form-cliente-pedido'));
      const cN = safeGet('domisaas_cli_nom'), cT = safeGet('domisaas_cli_tel');
      if (cN && document.getElementById('ped-cliente')) document.getElementById('ped-cliente').value = cN;
      if (cT && document.getElementById('ped-telefono')) document.getElementById('ped-telefono').value = cT;
    }
    const pedVal = document.getElementById('ped-valor');
    if (pedVal && !document.getElementById('cli-tarifa-lock')) {
      pedVal.type = 'hidden'; pedVal.value = cfg.min;
      const l = document.createElement('div'); l.id = 'cli-tarifa-lock';
      l.className = 'border border-emerald-200 bg-emerald-50 rounded-xl px-3 py-2 flex flex-col justify-center';
      l.innerHTML = `<span class="text-[9px] font-bold uppercase text-emerald-700">🔒 Tarifa GPS</span><strong id="cli-tarifa-fija-lbl" class="text-sm font-black text-emerald-800">${formatoPesos(cfg.min + cfg.recargo)}</strong>`;
      pedVal.parentNode.insertBefore(l, pedVal);
    }
    const detCli = document.getElementById('ped-detalle');
    if (detCli && !document.getElementById('cli-chips-notas')) {
      const ch = document.createElement('div'); ch.id = 'cli-chips-notas'; ch.className = 'flex gap-1.5 overflow-x-auto no-scrollbar py-1';
      ch.innerHTML = ['🏢 Portería','🏠 Casa','🚪 Timbre','📞 Llamar','⚠️ Frágil'].map(t => `<button type="button" onclick="gpsAddNota('${t}')" class="bg-slate-100 text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap">+ ${t}</button>`).join('');
      detCli.parentNode.insertBefore(ch, detCli.nextSibling);
      const cb = document.createElement('div'); cb.className = 'bg-blue-50 border border-blue-200 rounded-xl p-2.5 space-y-1 text-xs';
      cb.innerHTML = `<label class="block font-bold text-blue-900 text-[11px]">💵 ¿El moto paga pedido en tienda/restaurante? ($)</label><input id="cli-monto-compra" type="number" min="0" step="1000" placeholder="Ej: 50000 (Vacío si ya pagaste)" class="w-full border rounded-lg p-2 text-xs bg-white font-bold">`;
      ch.parentNode.insertBefore(cb, ch.nextSibling);
      const pSel = document.getElementById('ped-pago');
      if (pSel) {
        const dv = document.createElement('div'); dv.id = 'cli-box-devuelta'; dv.className = 'bg-amber-50 border border-amber-200 rounded-xl p-2 flex justify-between items-center text-[11px]';
        dv.innerHTML = `<span class="font-bold text-amber-900">💵 ¿Devueltas de?</span><select onchange="gpsSetDevuelta(this.value)" class="bg-white border rounded-lg px-2 py-1 text-xs font-bold"><option value="">Exacto</option><option value="$20.000">$20.000</option><option value="$50.000">$50.000</option><option value="$100.000">$100.000</option></select>`;
        const pr = document.createElement('div'); pr.id = 'cli-box-propina'; pr.className = 'bg-emerald-50 border border-emerald-200 rounded-2xl p-2.5 space-y-1.5 text-xs';
        pr.innerHTML = `<div class="flex justify-between"><span class="font-black text-emerald-900">🎁 Propina domiciliario (100% suya)</span></div><div class="grid grid-cols-5 gap-1"><button type="button" id="cli-prop-0" onclick="gpsSetPropina(0)" class="py-1.5 rounded-xl text-[11px] font-black bg-emerald-600 text-white">$0</button><button type="button" id="cli-prop-2000" onclick="gpsSetPropina(2000)" class="py-1.5 rounded-xl text-[11px] font-bold bg-white border text-emerald-800">+$2k</button><button type="button" id="cli-prop-3000" onclick="gpsSetPropina(3000)" class="py-1.5 rounded-xl text-[11px] font-bold bg-white border text-emerald-800">+$3k</button><button type="button" id="cli-prop-5000" onclick="gpsSetPropina(5000)" class="py-1.5 rounded-xl text-[11px] font-bold bg-white border text-emerald-800">+$5k</button><button type="button" id="cli-prop-custom" onclick="gpsSetPropina('custom')" class="py-1.5 rounded-xl text-[11px] font-bold bg-white border text-emerald-800">Otro $</button></div>`;
        pSel.parentNode.parentNode.insertBefore(dv, pSel.parentNode.nextSibling);
        pSel.parentNode.parentNode.insertBefore(pr, dv.nextSibling);
        pSel.addEventListener('change', () => dv.classList.toggle('hidden', pSel.value !== 'Efectivo'));
      }
    }
  }

  function inyectarWidgets() {
    const tabG = document.getElementById('tab-reg-gerente'), tabM = document.getElementById('tab-reg-moto'), tabL = document.getElementById('tab-login');
    if (tabG && !tabG.classList.contains('hidden')) {
      tabG.classList.add('hidden'); tabM?.classList.add('hidden');
      if (tabL?.parentNode) tabL.parentNode.className = 'grid grid-cols-1 border-b text-xs font-bold bg-slate-50';
      document.getElementById('form-reg-gerente')?.classList.add('hidden');
      document.getElementById('form-reg-moto')?.classList.add('hidden');
      document.getElementById('form-login')?.classList.remove('hidden');
    }
    if (!document.getElementById('panel-cajero')) {
      const s = document.createElement('section'); s.id = 'panel-cajero';
      s.className = 'hidden max-w-2xl mx-auto p-4 space-y-4 animate-fade'; document.body.appendChild(s);
    }

    inyectarCliExtra(getTarifaCfg());

    const gerDet = document.getElementById('gped-detalle');
    if (gerDet && !document.getElementById('ger-monto-compra')) {
      const gc = document.createElement('input'); gc.id = 'ger-monto-compra'; gc.type = 'number'; gc.min = '0'; gc.step = '1000';
      gc.placeholder = '💵 ¿Cuánto debe pagar el moto en tienda/restaurante? ($)';
      gc.className = 'w-full border border-blue-200 bg-blue-50 rounded-xl p-3 text-xs font-bold';
      gerDet.parentNode.insertBefore(gc, gerDet.nextSibling);
    }

    [['cli','form-cliente-pedido','ped-direccion','btn-pedir-cli'],['ger','gview-nuevo','gped-direccion',null]].forEach(([k, fId, dId, bId]) => {
      const form = document.getElementById(fId), dir = document.getElementById(dId);
      if (!form || !dir || document.getElementById(`${k}-mapa-gps`)) return;
      const w = document.createElement('div'); w.className = 'relative space-y-1'; dir.parentNode.insertBefore(w, dir);
      const r = document.createElement('div'); r.className = 'flex gap-1.5';
      dir.className = 'flex-1 border rounded-xl p-3 text-sm bg-white'; dir.placeholder = '🏁 Dirección entrega Villavicencio...'; r.appendChild(dir);
      const bg = document.createElement('button'); bg.type = 'button'; bg.className = 'bg-emerald-600 text-white font-bold px-3 rounded-xl text-xs';
      bg.textContent = '🏁 Mi GPS'; bg.onclick = () => gpsUsarActual(k, 'dest'); r.appendChild(bg); w.appendChild(r);
      const sg = document.createElement('div'); sg.id = `${k}-sug-dest`; sg.className = 'hidden bg-white border rounded-2xl shadow-xl max-h-52 overflow-y-auto z-30 relative'; w.appendChild(sg);
      const bx = document.createElement('div'); bx.innerHTML = widgetMapaHtml(k);
      form.insertBefore(bx, bId ? document.getElementById(bId) : form.querySelector('button[type="submit"]'));
      conectarAutocompletado(k, 'orig', `${k}-gps-orig-txt`); conectarAutocompletado(k, 'dest', dId);
      if (k === 'ger') document.getElementById('gped-valor')?.addEventListener('input', e => e.target.dataset.manualEdit = '1');
    });

    const pGer = document.getElementById('panel-gerente');
    if (pGer && !document.getElementById('ger-card-ubicacion')) {
      const card = document.createElement('div'); card.id = 'ger-card-ubicacion'; card.className = 'bg-white p-4 rounded-3xl border space-y-3 text-xs';
      card.innerHTML = `<div class="flex justify-between items-center"><div><p class="font-black">📍 GPS Tienda</p><p id="ger-gps-estado" class="text-[11px] text-slate-500">Sin GPS</p></div><button type="button" onclick="gpsGuardarTienda()" class="bg-blue-600 text-white font-bold px-3 py-2 rounded-xl">📡 Mi GPS</button></div>
        <div class="bg-slate-50 border rounded-2xl p-3 space-y-2"><div class="flex justify-between"><span class="font-black">🤝 Acuerdo %</span><span id="ger-pct-moto-lbl" class="font-bold text-emerald-700">Moto: 80%</span></div><div class="flex gap-2 items-center"><label class="font-bold">Tu %:</label><input id="ger-pct-input" type="number" min="0" max="90" value="20" oninput="document.getElementById('ger-pct-moto-lbl').textContent='Moto: '+(100-Math.min(90,Math.max(0,Number(this.value||0))))+'%'" class="w-20 border rounded-xl p-2 text-center font-black bg-white"><button type="button" onclick="gpsGuardarPorcentaje()" class="flex-1 bg-slate-900 text-white font-bold py-2 rounded-xl">💾 Guardar</button></div></div>
        <div id="ger-trial-banner" class="hidden bg-indigo-50 border border-indigo-200 text-indigo-900 p-2.5 rounded-xl font-bold flex justify-between"></div>
        <div class="grid grid-cols-3 gap-1.5"><button type="button" onclick="gpsCompartirTiendaWA()" class="bg-green-50 text-green-700 border font-bold py-2 rounded-xl">📲 WA</button><button type="button" onclick="sonarAlertaGerente()" class="bg-slate-100 font-bold py-2 rounded-xl">🔔 Tono</button><button type="button" onclick="gpsExportarCSV(empresaActual()?.id)" class="bg-emerald-50 text-emerald-700 border font-bold py-2 rounded-xl">📊 CSV</button></div>`;
      pGer.insertBefore(card, pGer.children[1]);
      const gan = document.createElement('div'); gan.id = 'ger-ganancias-pro'; gan.className = 'bg-gradient-to-br from-slate-900 to-emerald-950 text-white p-4 rounded-3xl space-y-3 text-xs'; pGer.insertBefore(gan, card.nextSibling);
      const cor = document.createElement('div'); cor.id = 'ger-corte-motos'; cor.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs'; pGer.insertBefore(cor, gan.nextSibling);
      const alB = document.createElement('div'); alB.id = 'ger-alerta-bases'; alB.className = 'hidden bg-red-50 border-2 border-red-300 p-4 rounded-3xl space-y-2 text-xs'; pGer.insertBefore(alB, cor.nextSibling);
      const cola = document.createElement('div'); cola.id = 'ger-cola-turnos'; cola.className = 'bg-white p-4 rounded-2xl border space-y-2 text-xs';
      const busq = document.createElement('input'); busq.id = 'ger-buscar-txt'; busq.type = 'text'; busq.placeholder = '🔎 Buscar pedido...'; busq.className = 'w-full border rounded-2xl px-3.5 py-2.5 text-xs bg-white'; busq.oninput = () => gpsFiltrarLista('ger-lista-pedidos', busq.value);
      const gvP = document.getElementById('gview-pedidos'); gvP.insertBefore(busq, gvP.firstChild); gvP.insertBefore(cola, busq);
      const gvF = document.getElementById('gview-flota');
      if (gvF && !document.getElementById('ger-form-nuevo-moto')) {
        const fm = document.createElement('form'); fm.id = 'ger-form-nuevo-moto'; fm.onsubmit = e => gerCrearDomiciliario(e); fm.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs';
        fm.innerHTML = `<h4 class="font-black text-sm">➕ Contratar Domiciliario</h4><div class="grid grid-cols-2 gap-2"><input id="ger-nm-nombre" required placeholder="Nombre y Moto" class="border rounded-xl p-2.5"><input id="ger-nm-tel" required placeholder="WhatsApp" class="border rounded-xl p-2.5"></div><input id="ger-nm-horario" required placeholder="Horario (Ej: 8 AM - 6 PM)" class="w-full border rounded-xl p-2.5"><div class="grid grid-cols-2 gap-2"><input id="ger-nm-email" type="email" required placeholder="Correo" class="border rounded-xl p-2.5"><input id="ger-nm-pass" type="password" required minlength="6" placeholder="Contraseña" class="border rounded-xl p-2.5"></div><button type="submit" class="w-full bg-amber-500 text-slate-950 font-black py-2.5 rounded-xl">Crear Domiciliario</button>`;
        gvF.insertBefore(fm, gvF.firstChild);
        const cDir = document.createElement('div'); cDir.id = 'ger-clientes-frecuentes'; cDir.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs mt-3'; gvF.appendChild(cDir);
      }
    }

    const pMoto = document.getElementById('panel-moto');
    if (pMoto && !document.getElementById('moto-herramientas')) {
      const box = document.createElement('div'); box.id = 'moto-herramientas'; box.className = 'space-y-3';
      box.innerHTML = `<div id="moto-horario-base-box" class="bg-white p-4 rounded-3xl border space-y-2.5 text-xs"></div><div id="moto-turno-banner" class="bg-amber-50 border-2 border-amber-300 p-3.5 rounded-2xl text-xs font-bold"></div><div id="moto-caja-dia" class="bg-white p-3.5 rounded-2xl border space-y-2 text-xs"></div><div id="moto-ganancias-pro" class="bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-4 rounded-3xl space-y-2 text-xs"></div><div class="grid grid-cols-2 gap-2 text-xs"><button type="button" onclick="sonarAlertaDomiciliario()" class="bg-slate-900 text-amber-300 font-bold py-2.5 rounded-xl">🔊 Tono Largo</button><button type="button" id="btn-moto-wakelock" onclick="toggleWakeLockMoto()" class="bg-white border font-bold py-2.5 rounded-xl">🌙 Pantalla Normal</button></div>`;
      pMoto.insertBefore(box, pMoto.children[1]);
    }
  }

  window.gpsEnviarRapido = async function (pedidoId, rol, nombre, texto) {
    const ped = state.pedidos.find(p => p.id === pedidoId); if (!ped) return;
    await dbSet('mensajes', generarId('msg'), { id: generarId('msg'), pedidoId, empresaId: ped.empresaId, autorNombre: nombre, autorRol: rol, texto, createdAt: Date.now() });
    reproducirSonido(740);
  };
  function inicializarMapas() { inyectarWidgets(); crearMapa('cli', 'cli-mapa-gps'); crearMapa('ger', 'ger-mapa-gps'); }
  function precargarOrigenEmpresa(ctxKey, emp) {
    const s = gpsState[ctxKey];
    if (emp && emp.gpsLat && emp.gpsLng && !s.oLat) {
      s.oLat = emp.gpsLat; s.oLng = emp.gpsLng;
      const inp = document.getElementById(`${ctxKey}-gps-orig-txt`);
      if (inp) inp.value = emp.gpsDir || `Tienda: ${emp.nombre}`;
      dibujarEnMapa(ctxKey, null);
    }
  }

  function enriquecerTarjetas(containerId, modo) {
    const cont = document.getElementById(containerId); if (!cont) return;
    Array.from(cont.children).forEach(card => {
      const ped = state.pedidos.find(p => card.textContent.includes(p.codigo));
      if (!ped || card.querySelector('.gps-badge-info')) return;
      if (modo === 'moto_activo' || modo === 'moto_radar') {
        card.querySelectorAll('a[href*="wa.me"]').forEach(a => {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'bg-emerald-50 text-emerald-700 font-bold py-2.5 rounded-xl text-xs border border-emerald-200'; b.textContent = '💬 Chat en Vivo';
          b.onclick = () => { const i = document.getElementById(`chat-inp-${ped.id}-moto`); i?.scrollIntoView({ behavior: 'smooth', block: 'center' }); i?.focus(); };
          a.replaceWith(b);
        });
      } else {
        card.querySelectorAll('a[href^="https://wa.me/"]').forEach(a => { const w = gpsFormatoWa(ped.clienteTelefono); if (w) a.href = `https://wa.me/${w}`; });
      }
      const emp = state.empresas.find(e => e.id === ped.empresaId), d = calcularDesglosePedido(ped, emp), verP = modo === 'cliente' || modo === 'moto_activo' || modo === 'moto_radar';
      const badge = document.createElement('div'); badge.className = 'gps-badge-info mt-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-xs space-y-2';
      const urlO = ped.origenLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.origenLat},${ped.origenLng}` : null;
      const urlD = ped.destinoLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.destinoLat},${ped.destinoLng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ped.direccion + ', Villavicencio')}`;

      let alC = '';
      if (d.montoCompra > 0) {
        if (modo === 'moto_radar' || modo === 'moto_activo') {
          const mb = Number(currentUser?.baseEfectivo || 0);
          alC = mb < d.montoCompra ? `<div class="bg-red-600 text-white p-2 rounded-xl font-black text-[11px] animate-pulse">🚨 ¡NO ALCANZA TU BASE! Pagar ${formatoPesos(d.montoCompra)}, tienes ${formatoPesos(mb)} (Faltan ${formatoPesos(d.montoCompra - mb)}). ¡Avisa!</div>`
            : `<div class="bg-blue-100 text-blue-900 p-2 rounded-xl font-bold text-[11px]">💵 Compra: ${formatoPesos(d.montoCompra)} • ✅ Base alcanza</div>`;
        } else if (modo === 'gerente' && ped.estado === 'pendiente') {
          const cola = obtenerColaTurnos(ped.empresaId), t1 = cola.libres[0], ok = cola.libres.filter(m => Number(m.baseEfectivo || 0) >= d.montoCompra);
          alC = (t1 && Number(t1.baseEfectivo || 0) < d.montoCompra) ? `<div class="bg-red-100 border border-red-300 text-red-900 p-2 rounded-xl font-bold text-[11px]">⚠️ NO ALCANZA BASE DE ${escapeHtml(t1.nombre)} ($${t1.baseEfectivo || 0} vs $${d.montoCompra}). ${ok.length ? '✅ Alcanza a: ' + ok.map(x => escapeHtml(x.nombre)).join(', ') : '🚨 Ninguno tiene base.'}</div>`
            : `<div class="bg-blue-100 text-blue-900 p-2 rounded-xl font-bold text-[11px]">🛒 Compra: ${formatoPesos(d.montoCompra)}</div>`;
        } else { alC = `<div class="bg-blue-50 text-blue-900 p-2 rounded-xl font-bold text-[11px]">🛒 Compra: ${formatoPesos(d.montoCompra)}</div>`; }
      }

      let spl = '';
      if (modo === 'gerente') spl = `<div class="bg-white/90 border rounded-xl p-2 flex justify-between text-[11px]"><span>🏢 Ger (${d.pctGer}%): <strong>${formatoPesos(d.comGer)}</strong></span><span>🏍️ Moto: <strong class="text-emerald-700">${formatoPesos(d.ganMotoSinPropina)}</strong></span></div>`;
      else if (modo === 'moto_activo' || modo === 'moto_radar') spl = `<div class="bg-white/90 border rounded-xl p-2 space-y-1 text-[11px]"><div class="flex justify-between"><span>🏍️ Tu envío: <strong class="text-emerald-700">${formatoPesos(d.ganMotoSinPropina)}</strong></span><span>🏢 Ger: <strong>${formatoPesos(d.comGer)}</strong></span></div>${d.propina > 0 ? `<div class="bg-amber-100 font-black px-2 py-1 rounded-lg text-center">🎁 PROPINA 100% TUYA: +${formatoPesos(d.propina)}</div>` : ''}</div>`;
      else if (modo === 'cliente' && d.propina > 0) spl = `<div class="bg-white/90 border rounded-xl p-2 text-[11px] flex justify-between"><span>🎁 Propina moto:</span><strong class="text-emerald-700">+${formatoPesos(d.propina)}</strong></div>`;

      const totM = verP ? d.totalCobroCliente : d.totalSinPropina;
      const extH = (d.extraMoto > 0 || d.mercancia > 0 || (verP && d.propina > 0)) ? `<div class="bg-white/90 border rounded-xl p-2 space-y-0.5 text-[11px]"><div class="flex justify-between"><span>💵 Dom:</span><strong>${formatoPesos(d.tarifa)}</strong></div>${d.mercancia > 0 ? `<div class="flex justify-between text-blue-800"><span>🛍️ Merc:</span><strong>${formatoPesos(d.mercancia)}</strong></div>` : ''}${d.extraMoto > 0 ? `<div class="flex justify-between text-amber-800"><span>🧾 Pagó moto:</span><strong>+${formatoPesos(d.extraMoto)}</strong></div>` : ''}${verP && d.propina > 0 ? `<div class="flex justify-between text-emerald-700"><span>🎁 Propina:</span><strong>+${formatoPesos(d.propina)}</strong></div>` : ''}<div class="flex justify-between text-sm font-black border-t pt-1"><span>💰 TOTAL:</span><span class="text-emerald-700">${formatoPesos(totM)}</span></div></div>` : '';

      let mf = '';
      if (modo === 'moto_activo') {
        const nm = escapeHtml(currentUser?.nombre || 'Moto').replace(/'/g, ''), ch = ['🏍️ Voy en camino','📍 Ya estoy afuera','🏢 En portería','⏳ Llego en 5 min'].map(t => `<button type="button" onclick="gpsEnviarRapido('${ped.id}','moto','${nm}','${t}')" class="bg-white border font-bold px-2.5 py-1 rounded-full text-[10px] whitespace-nowrap">${t}</button>`).join('');
        mf = `<div class="bg-slate-900 text-slate-200 rounded-xl p-2 text-[10px] font-bold text-center">🔒 Solo Chat en Vivo</div><div class="flex gap-1 overflow-x-auto no-scrollbar">${ch}</div><div class="bg-amber-50 border-2 border-amber-300 rounded-xl p-2.5 space-y-2"><p class="text-[11px] font-black text-amber-900">⚠️ Si pagaste algo, regístralo aquí:</p><div class="grid grid-cols-2 gap-1.5"><input id="moto-gasto-${ped.id}" type="number" min="0" step="500" value="${d.extraMoto || ''}" placeholder="Pagado ($)" class="border rounded-lg p-2 text-xs bg-white font-bold"><input id="moto-nota-${ped.id}" type="text" value="${escapeHtml(ped.notaPagoDomiciliario || '')}" placeholder="Nota" class="border rounded-lg p-2 text-xs bg-white"></div><button type="button" onclick="gpsRegistrarPagoMoto('${ped.id}')" class="w-full bg-amber-500 text-slate-950 font-black py-2 rounded-lg text-[11px]">💾 Registrar Pago</button></div>`;
      }
      let gt = '';
      if (modo === 'gerente') {
        const cola = obtenerColaTurnos(ped.empresaId), b1 = (ped.estado === 'pendiente' && cola.libres.length) ? `<button type="button" onclick="gpsAsignarSiguiente('${ped.id}')" class="flex-1 bg-blue-600 text-white font-black py-2 rounded-xl text-[11px]">⚡ Turno #1: ${escapeHtml(cola.libres[0].nombre)}</button>` : '';
        gt = `<div class="flex gap-1.5">${b1}<button type="button" onclick="gpsCopiarTicket('${ped.id}')" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl text-[11px]">📋 Ticket</button></div>`;
      }
      const btns = modo !== 'cliente' ? `<div class="grid grid-cols-2 gap-1.5">${urlO ? `<a href="${urlO}" target="_blank" class="bg-blue-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">📍 GPS Recogida</a>` : '<span class="bg-slate-200 text-slate-600 font-bold py-2 rounded-lg text-center text-[11px]">📍 En Tienda</span>'}<a href="${urlD}" target="_blank" class="bg-emerald-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">🏁 GPS Entrega</a></div>` : '';
      badge.innerHTML = `<div class="flex justify-between items-center flex-wrap"><span>🛣️ <strong>${ped.distanciaKm || 0} km</strong> ${gpsTiempoBadge(ped)}</span><span class="font-black text-emerald-700">💵 ${formatoPesos(d.tarifa)}</span></div>${ped.origenTexto ? `<p class="text-[11px] text-slate-600">📍 ${escapeHtml(ped.origenTexto)}</p>` : ''}${alC}${spl}${extH}${gt}${mf}${btns}`;
      card.appendChild(badge);
    });
  }

  const origMostrarSolo = window.mostrarSoloPantalla;
  window.mostrarSoloPantalla = function (id) { inyectarWidgets(); origMostrarSolo(id); document.getElementById('panel-cajero')?.classList.toggle('hidden', id !== 'panel-cajero'); };
  window.mostrarPanelPorRol = function () {
    if (!currentUser) return;
    const b = document.getElementById('header-rol-badge');
    if (currentUser.rol === 'gerente') { b.textContent = 'Gerente'; mostrarSoloPantalla('panel-gerente'); }
    else if (currentUser.rol === 'moto') { b.textContent = 'Repartidor'; mostrarSoloPantalla('panel-moto'); }
    else if (currentUser.rol === 'admin') { b.textContent = 'Cerebro Admin'; mostrarSoloPantalla('panel-admin'); }
    else if (currentUser.rol === 'cajero') { b.textContent = 'Cajero'; mostrarSoloPantalla('panel-cajero'); }
    renderAll();
  };
  const origRenderAll = window.renderAll;
  window.renderAll = function () { origRenderAll(); const pc = document.getElementById('panel-cajero'); if (pc && !pc.classList.contains('hidden')) renderCajero(); };
  window.registrarGerente = async function (e) { e.preventDefault(); toast('⛔ Solo el SuperAdmin crea empresas.', 'error'); };

  const origEnviarCli = window.enviarPedidoCliente;
  window.enviarPedidoCliente = async function (e) {
    e.preventDefault();
    const nom = document.getElementById('ped-cliente')?.value.trim(), tel = document.getElementById('ped-telefono')?.value.trim();
    if (nom) safeSet('domisaas_cli_nom', nom); if (tel) safeSet('domisaas_cli_tel', tel);
    const s = gpsState.cli;
    if (!s.dLat) {
      const dir = normalizarDirCol(document.getElementById('ped-direccion')?.value || '');
      if (dir.length >= 4) {
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${encodeURIComponent(dir + ', Villavicencio, Meta, Colombia')}`);
          const a = await r.json(); if (a?.[0]) { s.dLat = +a[0].lat; s.dLng = +a[0].lon; await calcularRuta('cli'); }
        } catch (err) {}
      }
    }
    if (!s.dLat) return toast('📍 Ubica tu entrega con "🏁 Mi GPS" o en el mapa', 'warning');
    if (s.servicio !== 'tienda' && !s.oLat) return toast('📍 Marca recogida', 'warning');
    await origEnviarCli(e);
    if (!document.getElementById('ped-direccion')?.value) { gpsLimpiarRuta('cli'); if (nom) document.getElementById('ped-cliente').value = nom; if (tel) document.getElementById('ped-telefono').value = tel; }
  };
  const origCrearGer = window.crearPedidoGerente;
  window.crearPedidoGerente = async function (e) { await origCrearGer(e); if (!document.getElementById('gped-direccion')?.value) gpsLimpiarRuta('ger'); };
  const origDbSet = window.dbSet;
  window.dbSet = async function (col, id, data) {
    if (col === 'pedidos') {
      const esG = !document.getElementById('panel-gerente').classList.contains('hidden'), k = esG ? 'ger' : 'cli', s = gpsState[k];
      const tf = redondearMil(s.tarifa || getTarifaCfg().min), emp = state.empresas.find(e => e.id === data.empresaId);
      const mc = Math.max(0, Math.round(Number(document.getElementById(esG ? 'ger-monto-compra' : 'cli-monto-compra')?.value || 0)));
      if (!esG) {
        const tg = s.servicio === 'mandado' ? '[📦 Mandado] ' : (s.servicio === 'compra' ? '[🛍️ Compra] ' : '');
        const dv = (data.pago === 'Efectivo' && s.devuelta) ? ` • Devueltas de ${s.devuelta}` : '';
        data.detalle = `${tg}${data.detalle}${dv}`; data.valor = tf; data.propina = Number(s.propina || 0);
      } else { if (!data.valor) data.valor = tf; data.propina = 0; }
      data.montoCompra = mc; data.origenLat = s.oLat; data.origenLng = s.oLng;
      data.origenTexto = document.getElementById(`${k}-gps-orig-txt`)?.value.trim() || '';
      data.destinoLat = s.dLat; data.destinoLng = s.dLng; data.distanciaKm = s.km || 0;
      data.tarifaDomicilio = tf; data.pagoDomiciliario = 0; data.notaPagoDomiciliario = '';
      data.totalCobroFinal = Number(data.valor || tf); data.pctGerente = getPctGerente(emp);
    }
    return origDbSet(col, id, data);
  };

  const origAceptarMoto = window.aceptarPedidoMoto;
  window.aceptarPedidoMoto = async function (pId) {
    const p = state.pedidos.find(x => x.id === pId);
    if (p && p.montoCompra > 0 && Number(currentUser?.baseEfectivo || 0) < p.montoCompra) {
      if (!confirm(`🚨 NO ALCANZA TU BASE (Pagar ${formatoPesos(p.montoCompra)} vs Base ${formatoPesos(currentUser?.baseEfectivo || 0)}). ¿Aceptar?`)) return;
    }
    return origAceptarMoto(pId);
  };
  const origAvanzar = window.avanzarEstadoPedido;
  window.avanzarEstadoPedido = async function (pId, est) {
    const p = state.pedidos.find(x => x.id === pId);
    if (est === 'entregado' && p) {
      const emp = state.empresas.find(e => e.id === p.empresaId), d = calcularDesglosePedido(p, emp);
      const m = `💰 CORTE:\n• Cobrar: ${formatoPesos(d.totalCobroCliente)}\n• Pasar Gerente (${d.pctGer}%): ${formatoPesos(d.pasarGerente)}\n• Te quedas: ${formatoPesos(d.ganMotoSinPropina)}` +
        (d.propina > 0 ? `\n• 🎁 Propina: +${formatoPesos(d.propina)}` : '') +
        (d.extraMoto > 0 ? `\n• Reembolso: +${formatoPesos(d.extraMoto)}` : '\n⚠️ Si pagaste algo, CANCELAR y regístralo.') + '\n¿Pedir PIN?';
      if (!confirm(m)) return;
    }
    await origAvanzar(pId, est);
    if (est === 'entregado' && currentUser) {
      try {
        const snap = await db.collection('pedidos').doc(pId).get();
        if (snap.exists && snap.data().estado === 'entregado') {
          const emp = state.empresas.find(e => e.id === p.empresaId);
          if (typeof snap.data().pctGerente !== 'number') await dbUpdate('pedidos', pId, { pctGerente: getPctGerente(emp) });
          await dbUpdate('usuarios', currentUser.id, { ultimoEntregaAt: Date.now() });
        }
      } catch (e) {}
    }
  };
  const origToggleOn = window.toggleOnlineMoto;
  window.toggleOnlineMoto = async function () {
    const on = currentUser && !currentUser.online; let b = null;
    if (on) {
      const hoy = new Date().toDateString(), rep = currentUser.baseReportadaAt && new Date(currentUser.baseReportadaAt).toDateString() === hoy;
      const r = prompt('💵 ¿Con cuánta BASE en efectivo arrancas hoy? (0 si no tienes)', rep ? String(currentUser.baseEfectivo || 0) : '0');
      if (r === null) return; b = Math.max(0, Math.round(Number(r || 0)));
    }
    await origToggleOn();
    if (on && currentUser) await dbUpdate('usuarios', currentUser.id, { ultimoEntregaAt: Date.now(), baseEfectivo: b, sinBaseAlerta: b <= 0, baseReportadaAt: Date.now() });
  };

  let prevPendGer = -1, prevMotoRadar = -1, prevMotoMios = -1, prevSinBaseCnt = -1;
  setInterval(() => {
    if (currentUser?.rol === 'gerente' && state.pedidos.some(p => p.empresaId === currentUser.empresaId && p.estado === 'pendiente')) sonarAlertaGerente();
    if (currentUser && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) renderAll();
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
    const pct = getPctGerente(emp), pI = document.getElementById('ger-pct-input'), pL = document.getElementById('ger-pct-moto-lbl');
    if (pI && document.activeElement !== pI) pI.value = pct; if (pL) pL.textContent = `Moto: ${100 - pct}%`;
    const est = document.getElementById('ger-gps-estado'); if (est) est.textContent = emp.gpsDir ? `📍 ${emp.gpsDir}` : (emp.gpsLat ? '✅ GPS guardado' : 'Sin GPS');
    const tB = document.getElementById('ger-trial-banner'), com = Number(state.config?.comisionPorPedido || 1000);
    if (tB) { const rs = com > 0 ? Math.floor((emp.saldo || 0) / com) : 50; tB.classList.remove('hidden'); tB.innerHTML = emp.enPrueba ? `<span>🎁 Prueba: ${rs}/${emp.pruebaTotal || 50}</span>` : `<span>💳 Cupos: ${rs}</span>`; }

    const per = iniciosPeriodo(), eAll = state.pedidos.filter(p => p.empresaId === emp.id && p.estado === 'entregado');
    const sG = d => eAll.filter(p => p.createdAt >= d).reduce((a, p) => a + calcularDesglosePedido(p, emp).comGer, 0);
    const cD = d => eAll.filter(p => p.createdAt >= d).length, gD = document.getElementById('ger-ganancias-pro');
    if (gD) gD.innerHTML = `<div class="flex justify-between"><p class="text-[10px] uppercase text-emerald-300 font-bold">💎 Tus Ganancias (${pct}%)</p><span class="bg-white/10 px-2 py-0.5 rounded-xl text-[10px]">${eAll.length} tot.</span></div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center"><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Hoy (${cD(per.hoy)})</p><p class="text-sm font-black text-emerald-400">${formatoPesos(sG(per.hoy))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Semana (${cD(per.semana)})</p><p class="text-sm font-black text-amber-300">${formatoPesos(sG(per.semana))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Quincena (${cD(per.quincena)})</p><p class="text-sm font-black text-blue-300">${formatoPesos(sG(per.quincena))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Mes (${cD(per.mes)})</p><p class="text-sm font-black text-white">${formatoPesos(sG(per.mes))}</p></div></div>`;

    const fl = state.usuarios.filter(u => u.rol === 'moto' && u.empresaId === emp.id && u.activo !== false), eH = eAll.filter(p => p.createdAt >= per.hoy), pM = {};
    eH.forEach(p => { const k = p.repartidorNombre || 'Sin asignar', d = calcularDesglosePedido(p, emp); if (!pM[k]) pM[k] = { cnt:0, pasar:0, queda:0, doms:0, prest:0 }; pM[k].cnt++; pM[k].pasar += d.pasarGerente; pM[k].queda += d.ganMotoSinPropina; pM[k].doms += d.tarifa; });
    fl.forEach(m => { if (m.basePrestadaGerente > 0 && new Date(m.baseReportadaAt || 0).getTime() >= per.hoy) { if (!pM[m.nombre]) pM[m.nombre] = { cnt:0, pasar:0, queda:0, doms:0, prest:0 }; pM[m.nombre].prest = +m.basePrestadaGerente; } });
    const totP = Object.values(pM).reduce((a, v) => a + v.pasar + v.prest, 0), cDiv = document.getElementById('ger-corte-motos');
    if (cDiv) cDiv.innerHTML = `<div class="flex justify-between items-center"><span class="font-black">💼 Corte Hoy</span><div class="flex items-center gap-2"><strong class="text-emerald-700">${formatoPesos(totP)}</strong><button type="button" onclick="gpsCopiarCorte()" class="bg-slate-900 text-white text-[10px] font-bold px-2.5 py-1 rounded-lg">📋 Copiar</button></div></div>` + (Object.entries(pM).map(([n, v]) => `<div class="bg-slate-50 border p-2.5 rounded-2xl space-y-1"><div class="flex justify-between font-bold"><span>🏍️ ${escapeHtml(n)} (${v.cnt})</span><span>Dom: ${formatoPesos(v.doms)}</span></div><div class="flex justify-between text-[11px]"><span class="text-emerald-700 font-black">🏢 Te pasa: ${formatoPesos(v.pasar + v.prest)}${v.prest > 0 ? ` (+${formatoPesos(v.prest)} base)` : ''}</span><span class="text-blue-700 font-bold">🏍️ Queda: ${formatoPesos(v.queda)}</span></div></div>`).join('') || '<p class="text-[11px] text-slate-400">Sin entregas hoy.</p>');

    const sinB = fl.filter(m => m.online && !m.soloSinCompra && (Number(m.baseEfectivo || 0) <= 0 || m.sinBaseAlerta)), alD = document.getElementById('ger-alerta-bases');
    if (alD) {
      alD.classList.toggle('hidden', !sinB.length);
      if (sinB.length) alD.innerHTML = `<p class="font-black text-red-800">🚨 Repartidores SIN BASE hoy:</p>` + sinB.map(m => `<div class="bg-white border border-red-200 rounded-2xl p-2.5 space-y-2"><div class="flex justify-between"><strong>🏍️ ${escapeHtml(m.nombre)}</strong><span class="text-red-600 font-bold">$0 • ${escapeHtml(m.horarioEntrada || '')}</span></div><div class="grid grid-cols-2 gap-1.5"><button type="button" onclick="gpsPrestarBaseGerente('${m.id}')" class="bg-emerald-600 text-white font-bold py-1.5 rounded-xl">💵 Prestar Base</button><button type="button" onclick="gpsMarcarSoloSinCompra('${m.id}')" class="bg-amber-500 font-bold py-1.5 rounded-xl">🏷️ Sin Compra</button></div></div>`).join('');
      if (prevSinBaseCnt !== -1 && sinB.length > prevSinBaseCnt) sonarAlertaGerente(); prevSinBaseCnt = sinB.length;
    }

    document.querySelectorAll('#ger-lista-flota > div').forEach((card, i) => {
      const m = fl[i]; if (!m || card.querySelector('.ger-flota-extra')) return;
      const b = document.createElement('div'); b.className = 'ger-flota-extra w-full mt-2 pt-2 border-t text-[11px] space-y-1.5'; const bn = Number(m.baseEfectivo || 0);
      b.innerHTML = `<div class="flex justify-between"><span>🕒 ${escapeHtml(m.horarioEntrada || 'Sin horario')}</span><span class="${bn > 0 ? 'text-emerald-700' : 'text-red-600'} font-black">💵 Base: ${formatoPesos(bn)}</span></div><div class="flex flex-wrap gap-1.5"><button type="button" onclick="gpsAsignarHorarioMoto('${m.id}')" class="bg-slate-900 text-white font-bold px-2.5 py-1 rounded-lg">🕒 Horario</button><button type="button" onclick="gpsPrestarBaseGerente('${m.id}')" class="bg-blue-600 text-white font-bold px-2.5 py-1 rounded-lg">💵 Base</button><button type="button" onclick="gpsMarcarSoloSinCompra('${m.id}')" class="bg-amber-100 font-bold px-2.5 py-1 rounded-lg">${m.soloSinCompra ? 'Normal' : '🏷️ Sin compra'}</button></div>`;
      card.classList.add('flex-wrap'); card.appendChild(b);
    });

    const cliD = document.getElementById('ger-clientes-frecuentes');
    if (cliD) {
      const cm = {}; state.pedidos.filter(p => p.empresaId === emp.id).forEach(p => { const k = (p.clienteTelefono || p.clienteNombre || '').trim(); if (!k) return; if (!cm[k]) cm[k] = { nom: p.clienteNombre, tel: p.clienteTelefono, dir: p.direccion, cnt: 0 }; cm[k].cnt++; });
      const lc = Object.values(cm).slice(0, 15);
      cliD.innerHTML = `<h4 class="font-black text-sm">👥 Clientes (${lc.length})</h4>` + (lc.map(c => `<div class="bg-slate-50 p-2 rounded-xl"><strong>${escapeHtml(c.nom)}</strong> (${c.cnt})<p class="text-[10px] text-slate-500">📞 ${escapeHtml(c.tel)} • ${escapeHtml(c.dir)}</p></div>`).join('') || '<p class="text-slate-400">Vacío.</p>');
    }

    const cola = obtenerColaTurnos(emp.id), cEl = document.getElementById('ger-cola-turnos');
    if (cEl) cEl.innerHTML = `<div class="flex justify-between"><span class="font-black">🚦 Cola Turnos</span><span>${cola.libres.length} libres</span></div><div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">${cola.libres.map((m, i) => `<span class="px-2.5 py-1.5 rounded-xl font-bold whitespace-nowrap ${i === 0 ? 'bg-emerald-600 text-white' : 'bg-slate-100'}">${i === 0 ? '🥇 #1:' : `#${i + 1}`} ${escapeHtml(m.nombre)} (${formatoPesos(m.baseEfectivo || 0)})</span>`).join('') || '<span class="text-slate-400">Sin libres</span>'}${cola.enRuta.map(m => `<span class="px-2.5 py-1.5 rounded-xl font-bold whitespace-nowrap bg-blue-50 text-blue-700">🏍️ ${escapeHtml(m.nombre)}</span>`).join('')}</div>`;
    const pends = state.pedidos.filter(p => p.empresaId === emp.id && p.estado === 'pendiente').length;
    if (prevPendGer !== -1 && pends > prevPendGer) sonarAlertaGerente(); prevPendGer = pends;
    precargarOrigenEmpresa('ger', emp); enriquecerTarjetas('ger-lista-pedidos', 'gerente');
    const bq = document.getElementById('ger-buscar-txt'); if (bq?.value) gpsFiltrarLista('ger-lista-pedidos', bq.value);
    setTimeout(() => gpsState.ger.map?.invalidateSize(), 200);
  };

  const origRenderMoto = window.renderMoto;
  window.renderMoto = function () {
    origRenderMoto(); inyectarWidgets(); renderAnuncioGlobal('panel-moto');
    const emp = empresaActual(), pct = getPctGerente(emp), hb = document.getElementById('moto-horario-base-box');
    if (hb) {
      const bA = Number(currentUser.baseEfectivo || 0), pr = Number(currentUser.basePrestadaGerente || 0), vT = document.activeElement?.id === 'moto-base-input' ? document.activeElement.value : bA;
      hb.innerHTML = `<div class="flex justify-between"><span>🕒 <strong>${escapeHtml(currentUser.horarioEntrada || 'Sin horario')}</strong></span>${currentUser.soloSinCompra ? '<span class="bg-amber-100 px-2 rounded-full font-bold text-[10px]">🏷️ Sin compra</span>' : ''}</div><div class="flex gap-1.5 items-center pt-1 border-t"><label class="text-[11px] font-bold">💵 Base:</label><input id="moto-base-input" type="number" min="0" step="5000" value="${vT}" class="flex-1 border rounded-xl p-2 font-black bg-slate-50"><button type="button" onclick="gpsReportarBaseMoto()" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl">Guardar</button></div>${bA <= 0 && !currentUser.soloSinCompra ? '<p class="text-[11px] font-bold text-red-600">⚠️ Base $0 — Avisado al gerente</p>' : ''}${pr > 0 ? `<p class="text-[11px] font-bold text-blue-700">💼 Base prestada: ${formatoPesos(pr)}</p>` : ''}`;
    }
    const cola = obtenerColaTurnos(currentUser.empresaId), pos = cola.libres.findIndex(m => m.id === currentUser.id), tB = document.getElementById('moto-turno-banner');
    if (tB) tB.textContent = pos === 0 ? `🥇 ¡TURNO #1! (${100 - pct}% / ${pct}%)` : (pos > 0 ? `🚦 Turno #${pos + 1} de ${cola.libres.length} • ${100 - pct}%` : (currentUser.online ? `🏍️ En ruta • ${100 - pct}%` : '🔴 Conéctate'));
    const per = iniciosPeriodo(), misE = state.pedidos.filter(p => p.repartidorId === currentUser.id && p.estado === 'entregado'), entH = misE.filter(p => p.createdAt >= per.hoy);
    const pasH = entH.reduce((a, p) => a + calcularDesglosePedido(p, emp).pasarGerente, 0) + (new Date(currentUser.baseReportadaAt || 0).getTime() >= per.hoy ? Number(currentUser.basePrestadaGerente || 0) : 0);
    const queH = entH.reduce((a, p) => a + calcularDesglosePedido(p, emp).ganMotoConPropina, 0), proH = entH.reduce((a, p) => a + calcularDesglosePedido(p, emp).propina, 0);
    const mc = document.getElementById('moto-caja-dia');
    if (mc) mc.innerHTML = `<div class="flex justify-between font-black"><span>💼 Corte Hoy (${entH.length})</span><span>${100 - pct}% / ${pct}%</span></div><div class="grid grid-cols-3 gap-2 text-center pt-1"><div class="bg-emerald-50 p-2 rounded-xl"><p class="text-[9px] font-bold">🏍️ QUEDAS</p><p class="font-black text-emerald-700">${formatoPesos(queH)}</p></div><div class="bg-blue-50 p-2 rounded-xl"><p class="text-[9px] font-bold">🏢 AL GERENTE</p><p class="font-black text-blue-700">${formatoPesos(pasH)}</p></div><div class="bg-amber-50 p-2 rounded-xl"><p class="text-[9px] font-bold">🎁 PROPINAS</p><p class="font-black text-amber-700">${formatoPesos(proH)}</p></div></div>`;
    const sumM = d => misE.filter(p => p.createdAt >= d).reduce((a, p) => a + calcularDesglosePedido(p, emp).ganMotoConPropina, 0), mg = document.getElementById('moto-ganancias-pro');
    if (mg) mg.innerHTML = `<p class="text-[10px] uppercase text-amber-300 font-bold">💰 Tus Ganancias (${100 - pct}% + Propinas)</p><div class="grid grid-cols-3 gap-2 text-center"><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Semana</p><p class="text-sm font-black text-emerald-400">${formatoPesos(sumM(per.semana))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Quincena</p><p class="text-sm font-black text-amber-300">${formatoPesos(sumM(per.quincena))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Mes</p><p class="text-sm font-black text-white">${formatoPesos(sumM(per.mes))}</p></div></div>`;
    const rc = state.pedidos.filter(p => p.empresaId === currentUser.empresaId && p.estado === 'pendiente').length, mc2 = state.pedidos.filter(p => p.repartidorId === currentUser.id && ['asignado', 'en_camino'].includes(p.estado)).length;
    if ((prevMotoRadar !== -1 && rc > prevMotoRadar) || (prevMotoMios !== -1 && mc2 > prevMotoMios)) sonarAlertaDomiciliario(); prevMotoRadar = rc; prevMotoMios = mc2;
    enriquecerTarjetas('moto-mis-pedidos', 'moto_activo'); enriquecerTarjetas('moto-radar-pedidos', 'moto_radar');
  };

  window.renderCajero = function () {
    const pc = document.getElementById('panel-cajero'); if (!pc || !currentUser) return;
    const movs = state.recargas.filter(r => r.cajeroId === currentUser.id && r.tipo === 'movimiento_cajero'), debo = movs.filter(r => !r.liquidada).reduce((a, r) => a + Number(r.monto || 0), 0);
    const apIds = new Set(state.recargas.filter(r => r.recargaOrigenId).map(r => r.recargaOrigenId)), sols = state.recargas.filter(r => r.estado === 'pendiente' && !apIds.has(r.id));
    pc.innerHTML = `<div class="bg-slate-900 text-white p-5 rounded-3xl space-y-3"><div class="flex justify-between"><div><span class="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full font-bold">Cajero (Solo Sumar)</span><h2 class="text-xl font-black mt-1">👷 ${escapeHtml(currentUser.nombre)}</h2></div><div class="text-right"><p class="text-[10px] text-slate-400">Por entregar</p><p class="text-2xl font-black text-amber-400">${formatoPesos(debo)}</p></div></div><div class="bg-white/10 p-3 rounded-2xl text-xs">🏦 Cuenta: <strong class="text-emerald-300">${escapeHtml(currentUser.cuentaBanco || 'Sin asignar')}</strong></div></div>
      <div class="bg-white p-4 rounded-3xl border space-y-2 text-xs"><h3 class="font-black text-sm">📥 Solicitudes (${sols.length})</h3>${sols.map(r => `<div class="bg-amber-50 border p-3 rounded-2xl flex justify-between items-center"><div><strong>${escapeHtml(r.empresaNombre)}</strong> • ${formatoPesos(r.monto)}<p class="text-[10px]">Ref: ${escapeHtml(r.referencia)}</p></div><button onclick="cajeroSumarSaldo('${r.empresaId}',${r.monto},'${r.id}')" class="bg-emerald-600 text-white font-bold px-3 py-2 rounded-xl">+ Sumar</button></div>`).join('') || '<p class="text-slate-400">Ninguna.</p>'}</div>
      <div class="bg-white p-4 rounded-3xl border space-y-2 text-xs"><h3 class="font-black text-sm">🏢 Empresas — Sumar Saldo</h3>${state.empresas.map(e => `<div class="border rounded-2xl p-3 space-y-2"><div class="flex justify-between"><strong>${escapeHtml(e.nombre)}</strong><strong class="text-emerald-600">${formatoPesos(e.saldo)}</strong></div><div class="grid grid-cols-3 gap-1.5"><button onclick="cajeroSumarSaldo('${e.id}',20000)" class="bg-emerald-50 text-emerald-700 font-bold py-2 rounded-xl">+$20k</button><button onclick="cajeroSumarSaldo('${e.id}',50000)" class="bg-emerald-50 text-emerald-700 font-bold py-2 rounded-xl">+$50k</button><button onclick="cajeroSumarSaldo('${e.id}')" class="bg-slate-900 text-white font-bold py-2 rounded-xl">+ Otro</button></div></div>`).join('')}</div>
      <div class="bg-white p-4 rounded-3xl border space-y-2 text-xs"><h3 class="font-black text-sm">🧾 Movimientos</h3>${movs.slice(0, 15).map(m => `<div class="flex justify-between bg-slate-50 p-2 rounded-xl"><div><strong>${escapeHtml(m.empresaNombre)}</strong> +${formatoPesos(m.monto)}<p class="text-[10px]">${escapeHtml(m.referencia)}</p></div><span class="text-[10px] font-bold">${m.liquidada ? '✅ Liquidado' : '⏳ Pendiente'}</span></div>`).join('') || '<p class="text-slate-400">Sin movimientos.</p>'}</div>`;
  };

  const origRenderAdmin = window.renderAdmin;
  window.renderAdmin = function () {
    origRenderAdmin();
    const cfg = getTarifaCfg(), mov = state.pedidos.filter(p => p.estado === 'entregado').reduce((a, p) => a + Number(p.tarifaDomicilio || p.valor || 0), 0);
    const props = state.pedidos.filter(p => p.estado === 'entregado').reduce((a, p) => a + Number(p.propina || 0), 0), cajeros = state.usuarios.filter(u => u.rol === 'cajero'), movC = state.recargas.filter(r => r.tipo === 'movimiento_cajero');
    let eb = document.getElementById('adm-pro-tools');
    if (!eb) { eb = document.createElement('div'); eb.id = 'adm-pro-tools'; eb.className = 'space-y-4 text-xs'; document.getElementById('panel-admin').insertBefore(eb, document.getElementById('panel-admin').children[1]); }
    const cajH = cajeros.map(c => { const pd = movC.filter(r => r.cajeroId === c.id && !r.liquidada), db = pd.reduce((a, r) => a + Number(r.monto || 0), 0); return `<div class="bg-slate-50 border rounded-2xl p-3 space-y-2"><div class="flex justify-between"><div><strong>👷 ${escapeHtml(c.nombre)}</strong><p class="text-[10px]">🏦 ${escapeHtml(c.cuentaBanco || '')}</p></div><strong class="text-red-600">${formatoPesos(db)}</strong></div><div class="flex flex-wrap gap-1.5"><button onclick="admEditarCuentaCajero('${c.id}')" class="bg-white border px-2 py-1 rounded-lg font-bold">✏️ Cuenta</button><button onclick="admAsignarCuentaCobro('${escapeHtml(c.cuentaBanco || '')} (${escapeHtml(c.nombre)})')" class="bg-blue-600 text-white px-2 py-1 rounded-lg font-bold">📢 Cobrar Aquí</button><button onclick="admLiquidarCajero('${c.id}')" class="bg-emerald-600 text-white px-2 py-1 rounded-lg font-bold">✅ Liquidar (${pd.length})</button><button onclick="adminToggleUsuario('${c.id}')" class="ml-auto bg-slate-900 text-white px-2 py-1 rounded-lg font-bold">${c.activo !== false ? 'Bloquear' : 'Activar'}</button></div></div>`; }).join('');
    eb.innerHTML = `<div class="bg-white p-4 rounded-3xl border space-y-3"><div class="flex flex-wrap justify-between gap-2"><div><p class="font-black text-sm">⚡ Control Villavicencio</p><p class="text-[11px]">Doms: <strong class="text-emerald-600">${formatoPesos(mov)}</strong> • 🎁 Propinas: <strong class="text-amber-600">${formatoPesos(props)}</strong></p></div><div class="flex gap-1.5"><button onclick="admToggleRecargo()" class="px-3 py-2 rounded-xl font-bold ${cfg.recargo > 0 ? 'bg-amber-500' : 'bg-slate-900 text-white'}">${cfg.recargo > 0 ? `🌧️ +${formatoPesos(cfg.recargo)}` : '☀️ Normal'}</button><button onclick="gpsExportarCSV(null)" class="bg-emerald-600 text-white font-bold px-3 py-2 rounded-xl">📊 CSV</button></div></div><div class="grid grid-cols-3 gap-2 pt-2 border-t"><input id="adm-tar-min" type="number" value="${cfg.min}" class="border rounded-xl p-2 font-bold"><input id="adm-tar-km" type="number" value="${cfg.km}" class="border rounded-xl p-2 font-bold"><button onclick="admGuardarTarifas()" class="bg-indigo-600 text-white font-bold rounded-xl">💾 Tarifas</button></div><div class="flex gap-1.5"><input id="adm-anuncio-txt" type="text" value="${escapeHtml(state.config?.anuncioGlobal || '')}" placeholder="📢 Anuncio..." class="flex-1 border rounded-xl px-3 py-2"><button onclick="admGuardarAnuncio()" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl">Enviar</button></div></div>
      <form onsubmit="admCrearEmpresa(event)" class="bg-white p-4 rounded-3xl border space-y-2"><p class="font-black text-sm">🏢 Crear Empresa + Gerente</p><div class="grid grid-cols-2 gap-2"><input id="adm-ne-negocio" required placeholder="Empresa" class="border rounded-xl p-2"><input id="adm-ne-gerente" required placeholder="Gerente" class="border rounded-xl p-2"><input id="adm-ne-clave" required placeholder="Clave" class="border rounded-xl p-2 uppercase"><input id="adm-ne-email" type="email" required placeholder="Correo" class="border rounded-xl p-2"></div><div class="flex gap-2"><input id="adm-ne-pass" type="password" required minlength="6" placeholder="Contraseña" class="flex-1 border rounded-xl p-2"><button type="submit" class="bg-emerald-600 text-white font-bold px-4 py-2 rounded-xl">Crear (+50)</button></div></form>
      <div class="bg-white p-4 rounded-3xl border space-y-2"><p class="font-black text-sm">👷 Cajeros (${cajeros.length}) • Cuenta: ${escapeHtml(state.config?.datosBanco || '')}</p>${cajH || '<p class="text-slate-400">Sin cajeros.</p>'}<form onsubmit="admCrearCajero(event)" class="pt-2 border-t grid grid-cols-2 gap-2"><input id="adm-nc-nombre" required placeholder="Nombre Cajero" class="border rounded-xl p-2"><input id="adm-nc-cuenta" required placeholder="Cuenta" class="border rounded-xl p-2"><input id="adm-nc-email" type="email" required placeholder="Correo" class="border rounded-xl p-2"><input id="adm-nc-pass" type="password" required minlength="6" placeholder="Contraseña" class="border rounded-xl p-2"><button type="submit" class="col-span-2 bg-indigo-600 text-white font-bold py-2 rounded-xl">Registrar Cajero</button></form></div>`;

    document.querySelectorAll('#aview-empresas > div').forEach((card, i) => {
      const emp = state.empresas[i]; if (!emp || card.querySelector('.adm-extra-emp')) return;
      const com = Number(state.config?.comisionPorPedido || 1000), rs = com > 0 ? Math.floor((emp.saldo || 0) / com) : 50, bar = document.createElement('div');
      bar.className = 'adm-extra-emp flex flex-wrap gap-1.5 pt-2 border-t text-[11px]';
      bar.innerHTML = `<span class="bg-indigo-50 text-indigo-800 font-bold px-2 py-1 rounded-lg">🎁 ${rs} • Ger ${getPctGerente(emp)}%</span><button onclick="admDarPrueba50('${emp.id}')" class="bg-indigo-600 text-white font-bold px-2 py-1 rounded-lg">+50 Prueba</button><button onclick="admRecargaCustom('${emp.id}')" class="bg-blue-600 text-white font-bold px-2 py-1 rounded-lg">💵 Recarga</button><button onclick="abrirPortalCliente('${escapeHtml(emp.slug)}')" class="bg-slate-100 font-bold px-2 py-1 rounded-lg">👁️ Ver</button>`;
      card.appendChild(bar);
    });
    document.querySelectorAll('#aview-usuarios > div').forEach((card, i) => {
      const u = state.usuarios[i]; if (!u || card.querySelector('.adm-u-info')) return;
      if (u.rol === 'moto') { const p = document.createElement('p'); p.className = 'adm-u-info text-[10px] text-slate-500'; p.textContent = `🕒 ${u.horarioEntrada || 'Sin horario'} • 💵 ${formatoPesos(u.baseEfectivo || 0)}`; card.children[0]?.appendChild(p); }
      else if (u.rol === 'cajero') { const p = document.createElement('p'); p.className = 'adm-u-info text-[10px] text-indigo-600'; p.textContent = `🏦 ${u.cuentaBanco || ''}`; card.children[0]?.appendChild(p); }
    });
    document.querySelectorAll('#aview-pedidos > div').forEach((card, i) => {
      const ped = state.pedidos[i]; if (!ped) return;
      if ((ped.propina > 0 || ped.montoCompra > 0) && !card.querySelector('.adm-prop-tag')) { const t = document.createElement('p'); t.className = 'adm-prop-tag text-[10px] font-bold text-emerald-700'; t.textContent = `${ped.montoCompra > 0 ? `🛒 ${formatoPesos(ped.montoCompra)} ` : ''}${ped.propina > 0 ? `🎁 Propina: ${formatoPesos(ped.propina)}` : ''}`; card.children[0]?.appendChild(t); }
      if (!card.querySelector('.adm-cancel-ped') && ['pendiente', 'asignado'].includes(ped.estado)) { const b = document.createElement('button'); b.className = 'adm-cancel-ped ml-2 text-[10px] bg-red-50 text-red-600 font-bold px-2 py-1 rounded-lg'; b.textContent = 'Cancelar'; b.onclick = () => cancelarPedido(ped.id); card.appendChild(b); }
    });
  };

  window.admToggleRecargo = async function () {
    const act = !state.config?.recargoActivo; let m = Number(state.config?.recargoMonto || 2000), mot = state.config?.recargoMotivo || 'Lluvia / Nocturno';
    if (act) { const i = prompt('Recargo lluvia/noche ($):', String(m)); if (i === null) return; m = Math.max(0, Math.round(Number(i) / 1000) * 1000); }
    await dbUpdate('saas_config', 'global', { recargoActivo: act, recargoMonto: m, recargoMotivo: mot });
    toast(act ? `🌧️ +${formatoPesos(m)} activo` : '☀️ Normal', 'info');
  };
  window.admGuardarTarifas = async function () { await dbUpdate('saas_config', 'global', { tarifaMinima: Number(document.getElementById('adm-tar-min').value), tarifaKm: Number(document.getElementById('adm-tar-km').value) }); toast('Tarifas actualizadas ✅', 'success'); };
  window.admGuardarAnuncio = async function () { await dbUpdate('saas_config', 'global', { anuncioGlobal: document.getElementById('adm-anuncio-txt').value.trim() }); toast('Anuncio publicado', 'success'); };
  window.admDarPrueba50 = async function (eId) { const c = Number(state.config?.comisionPorPedido || 1000); await dbUpdate('empresas', eId, { saldo: 50 * c, enPrueba: true, pruebaTotal: 50 }); toast('🎁 +50 prueba', 'success'); };
  window.admRecargaCustom = async function (eId) { const m = prompt('Monto a recargar ($):', '50000'); if (m && Number(m) > 0) { await adminAjustarSaldo(eId, Number(m)); await dbUpdate('empresas', eId, { enPrueba: false }); } };

  const origTabGer = window.cambiarTabGerente;
  window.cambiarTabGerente = function (tab) { origTabGer(tab); if (tab === 'nuevo') setTimeout(() => { crearMapa('ger', 'ger-mapa-gps'); gpsState.ger.map?.invalidateSize(); }, 150); };
  window.addEventListener('DOMContentLoaded', () => { setTimeout(inicializarMapas, 400); });
})();