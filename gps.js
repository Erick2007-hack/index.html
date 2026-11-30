(function () {
  const VILLA_LAT = 4.1420;
  const VILLA_LNG = -73.6350;

  function getTarifaCfg() {
    const min = Number(state.config?.tarifaMinima || 8000);
    const km = Number(state.config?.tarifaKm || 2050);
    const rec = state.config?.recargoActivo
      ? Number(state.config?.recargoMonto || 0) : 0;
    const mot = state.config?.recargoMotivo || 'Lluvia / Nocturno';
    return { min, km, recargo: rec, motivo: mot };
  }

  function redondearMil(valor, minBase) {
    const base = minBase || getTarifaCfg().min;
    return Math.max(base, Math.round(valor / 1000) * 1000);
  }

  function getPctGerente(emp, ped = null) {
    if (ped && typeof ped.pctGerente === 'number') return ped.pctGerente;
    if (emp && typeof emp.porcentajeGerente === 'number') {
      return emp.porcentajeGerente;
    }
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
    const qDia = n.getDate() <= 15 ? 1 : 16;
    const quincena = new Date(y, m, qDia).getTime();
    const mes = new Date(y, m, 1).getTime();
    return { hoy, semana, quincena, mes };
}
    let sharedAudioCtx = null;
  function getAudioCtx() {
    if (!sharedAudioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      sharedAudioCtx = new AC();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  }
  const unlock = () => { try { getAudioCtx(); } catch (e) {} };
  document.addEventListener('touchstart', unlock, { once: true });
  document.addEventListener('click', unlock, { once: true });

  window.sonarAlertaDomiciliario = function () {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try { navigator.vibrate?.([450, 150, 450, 150, 700]); } catch (e) {}
    try {
      const ctx = getAudioCtx(), t = ctx.currentTime;
      const notas = [880, 1175, 880, 1175, 1397, 1175, 1397, 1568];
      notas.forEach((f, i) => {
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
      const ctx = getAudioCtx();
      const osc = ctx.createOscillator(), g = ctx.createGain();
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
    if (!('wakeLock' in navigator)) {
      return toast('Tu navegador no soporta pantalla fija', 'warning');
    }
    try {
      wakeLockObj = await navigator.wakeLock.request('screen');
      if (btn) btn.textContent = '⚡ Pantalla Siempre Activa';
      toast('⚡ Radar activo: no se apagará', 'success');
    } catch (e) { toast('No se pudo activar pantalla despierta', 'error'); }
  };
    const LUGARES_VILLA = [
    { nombre: 'C.C. Viva', lat: 4.1260, lng: -73.6373,
      dir: 'C.C. Viva Villavicencio, Cl. 7 #45-185' },
    { nombre: 'Unicentro', lat: 4.1419, lng: -73.6339,
      dir: 'C.C. Unicentro, Av. 40 #26C-10, Villavicencio' },
    { nombre: 'C.C. Único', lat: 4.1287, lng: -73.6245,
      dir: 'C.C. Único Outlet, Cra. 22 #8C-67, Villavicencio' },
    { nombre: 'Centro', lat: 4.1528, lng: -73.6371,
      dir: 'Centro, Villavicencio, Meta' }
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
    const titulo = p.name && p.name !== p.street
      ? p.name : (calle || p.district || p.city || 'Villavicencio');
    const sub = [
      calle && p.name ? calle : '',
      p.district || p.suburb,
      p.city || p.town || 'Villavicencio'
    ].filter(Boolean);
    const uSub = [...new Set(sub)];
    return {
      titulo,
      subtitulo: uSub.join(', '),
      completo: [titulo, ...uSub].filter(Boolean).join(', '),
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0]
    };
  }

  async function reverseGeocode(lat, lng) {
    try {
      const u1 = `https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}`;
      const r1 = await fetch(u1), d1 = await r1.json();
      if (d1.features?.[0]) {
        const txt = formatearFeaturePhoton(d1.features[0]).completo;
        if (txt) return txt;
      }
    } catch (e) {}
    try {
      const u2 = 'https://nominatim.openstreetmap.org/reverse' +
        `?format=json&lat=${lat}&lon=${lng}`;
      const r2 = await fetch(u2), d2 = await r2.json();
      if (d2.display_name) {
        return d2.display_name.split(',').slice(0, 3).join(',').trim();
      }
    } catch (e) {}
    return `Villavicencio (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371, rad = x => x * Math.PI / 180;
    const dLat = rad(lat2 - lat1), dLon = rad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(lat1)) * Math.cos(rad(lat2)) *
      Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
    function actualizarBotonCliente() {
    const s = gpsState.cli;
    const btn = document.getElementById('btn-pedir-cli');
    const lbl = document.getElementById('cli-tarifa-fija-lbl');
    const total = s.tarifa + (s.propina || 0);
    if (lbl) {
      lbl.textContent = s.propina > 0
        ? `${formatoPesos(s.tarifa)} + ${formatoPesos(s.propina)} prop.`
        : formatoPesos(s.tarifa);
    }
    if (btn) {
      btn.textContent = s.dLat
        ? `🚀 Confirmar Domicilio • ${formatoPesos(total)} COP`
        : '🚀 Solicitar Domicilio Ahora';
    }
  }

  async function calcularRuta(ctxKey) {
    const s = gpsState[ctxKey], cfg = getTarifaCfg();
    const out = document.getElementById(`${ctxKey}-gps-resumen`);
    dibujarEnMapa(ctxKey, null);
    if (!s.oLat || !s.dLat) {
      if (out) {
        out.innerHTML = `<div class="flex justify-between text-slate-500">
          <span>📍 Marca recogida y entrega en Villavicencio</span>
          <strong>Mín. ${formatoPesos(cfg.min + cfg.recargo)}</strong>
        </div>`;
      }
      if (ctxKey === 'cli') actualizarBotonCliente();
      return;
    }

    let km = haversineKm(s.oLat, s.oLng, s.dLat, s.dLng) * 1.25;
    let min = Math.max(5, Math.round(km * 3)), geo = null;
    try {
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(), 4500);
      const url = 'https://router.project-osrm.org/route/v1/driving/' +
        `${s.oLng},${s.oLat};${s.dLng},${s.dLat}` +
        '?overview=full&geometries=geojson';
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
    const fuera = haversineKm(s.dLat, s.dLng, VILLA_LAT, VILLA_LNG) > 16 ||
      haversineKm(s.oLat, s.oLng, VILLA_LAT, VILLA_LNG) > 16;

    if (out) {
      const recTxt = cfg.recargo > 0 ? ` • ⚡ +${formatoPesos(cfg.recargo)}` : '';
      const fTxt = fuera ? '<p class="text-[10px] font-bold text-amber-700 mt-1">⚠️ Fuera del casco urbano.</p>' : '';
      out.innerHTML = `
        <div class="flex justify-between items-center">
          <div>
            <p class="text-[11px] font-bold text-slate-500 uppercase">Recorrido</p>
            <p class="text-sm font-black text-slate-900">
              🛣️ ${s.km} km <span class="text-xs font-normal text-slate-500">• ~${s.min} min</span>
            </p>
          </div>
          <div class="text-right">
            <p class="text-[10px] font-bold text-emerald-700 uppercase">Tarifa</p>
            <p class="text-lg font-black text-emerald-600">${formatoPesos(s.tarifa)}</p>
          </div>
        </div>
        <p class="text-[10px] text-slate-500 mt-1 border-t pt-1">
          Mín. ${formatoPesos(cfg.min)} • ${formatoPesos(cfg.km)}/km${recTxt}
        </p>${fTxt}`;
    }
    if (ctxKey === 'cli') actualizarBotonCliente();
    else {
      const vg = document.getElementById('gped-valor');
      if (vg && !vg.dataset.manualEdit) vg.value = s.tarifa;
    }
    dibujarEnMapa(ctxKey, geo);
    }
    function crearPinIcon(texto, bg) {
    const html = `<div style="background:${bg};color:#fff;font-weight:800;` +
      `font-size:11px;padding:4px 9px;border-radius:999px;border:2px solid #fff;` +
      `box-shadow:0 3px 8px rgba(0,0,0,.35);white-space:nowrap;` +
      `transform:translate(-50%,-50%)">${texto}</div>`;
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
      s.mO = L.marker([s.oLat, s.oLng], {
        draggable: true, icon: crearPinIcon('📍 Recogida', '#2563eb')
      }).addTo(s.map);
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
      s.mD = L.marker([s.dLat, s.dLng], {
        draggable: true, icon: crearPinIcon('🏁 Entrega', '#059669')
      }).addTo(s.map);
      s.mD.on('dragend', async ev => {
        const ll = ev.target.getLatLng();
        s.dLat = ll.lat; s.dLng = ll.lng;
        const id = ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion';
        const inp = document.getElementById(id);
        if (inp) inp.value = await reverseGeocode(ll.lat, ll.lng);
        calcularRuta(ctxKey);
      });
      bounds.push([s.dLat, s.dLng]);
    }
    if (geo) {
      s.routeLayer = L.geoJSON(geo, {
        style: { color: '#10b981', weight: 5, opacity: 0.9 }
      }).addTo(s.map);
    } else if (bounds.length === 2) {
      s.routeLayer = L.polyline(bounds, {
        color: '#10b981', weight: 4, dashArray: '6,6'
      }).addTo(s.map);
    }
    if (bounds.length === 2) s.map.fitBounds(bounds, { padding: [38, 38] });
    else if (bounds.length === 1) s.map.setView(bounds[0], 16);
  }

  function crearMapa(ctxKey, contId) {
    if (!window.L || gpsState[ctxKey].map) return;
    const el = document.getElementById(contId);
    if (!el) return;
    const map = L.map(contId).setView([VILLA_LAT, VILLA_LNG], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OSM Villavicencio'
    }).addTo(map);
    map.on('click', async ev => {
      const s = gpsState[ctxKey], { lat, lng } = ev.latlng;
      const dirTxt = await reverseGeocode(lat, lng);
      if (s.mode === 'orig') {
        s.oLat = lat; s.oLng = lng;
        const i = document.getElementById(`${ctxKey}-gps-orig-txt`);
        if (i) i.value = dirTxt;
        toast('📍 Recogida ubicada', 'info');
      } else {
        s.dLat = lat; s.dLng = lng;
        const id = ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion';
        const i = document.getElementById(id);
        if (i) i.value = dirTxt;
        toast('🏁 Entrega ubicada', 'info');
      }
      calcularRuta(ctxKey);
    });
    gpsState[ctxKey].map = map;
    dibujarEnMapa(ctxKey, null);
  }
    
