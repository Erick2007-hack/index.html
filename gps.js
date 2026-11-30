(function () {
  const V_LAT = 4.1420, V_LNG = -73.6350;
  const $ = id => document.getElementById(id);
  const locks = {};
  let cierrePedId = null, wakeLockObj = null, sTimers = {}, audioCtx = null;
  let prevPend = -1, prevRad = -1, prevMios = -1, prevSinB = -1;

  async function withLock(k, btnId, fn) {
    if (locks[k]) return;
    locks[k] = true;
    const b = btnId ? $(btnId) : null, ot = b ? b.textContent : '';
    if (b) { b.disabled = true; b.textContent = '⏳ Guardando...'; }
    try { return await fn(); }
    finally { locks[k] = false; if (b) { b.disabled = false; b.textContent = ot; } }
  }

  function cfgTar() {
    const c = state.config || {};
    return {
      min: Number(c.tarifaMinima || 8000),
      km: Number(c.tarifaKm || 2050),
      rec: c.recargoActivo ? Number(c.recargoMonto || 0) : 0,
      mot: c.recargoMotivo || 'Lluvia / Nocturno'
    };
  }
  function redMil(v, minB) {
    const b = minB || cfgTar().min;
    return Math.max(b, Math.round(v / 1000) * 1000);
  }
  function getPct(emp, ped) {
    if (ped && typeof ped.pctGerente === 'number') return ped.pctGerente;
    return (emp && typeof emp.porcentajeGerente === 'number') ? emp.porcentajeGerente : 20;
  }
  function desglose(p, emp) {
    const tar = redMil(Number(p.tarifaDomicilio || cfgTar().min));
    const ext = Number(p.pagoDomiciliario || 0);
    const prop = Math.max(0, Number(p.propina || 0));
    const comp = Math.max(0, Number(p.montoCompra || 0));
    const totSP = Number(p.totalCobroFinal || p.valor || tar);
    const merc = Math.max(0, totSP - tar - ext);
    const pct = getPct(emp, p);
    const comG = Math.round(tar * (pct / 100));
    const ganM = tar - comG;
    return {
      tar, ext, comp, merc, prop, totSP, pct, comG, ganM,
      ganMP: ganM + prop, pasarG: comG + merc, totCli: totSP + prop
    };
  }
  function periodos() {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth(), d = n.getDate();
    const dw = n.getDay() === 0 ? 7 : n.getDay();
    return {
      hoy: new Date(y, m, d).getTime(),
      sem: new Date(y, m, d - (dw - 1)).getTime(),
      qui: new Date(y, m, d <= 15 ? 1 : 16).getTime(),
      mes: new Date(y, m, 1).getTime()
    };
  }

  // Sonidos fuertes + WakeLock
  function getAC() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }
  document.addEventListener('touchstart', () => { try { getAC(); } catch (e) {} }, { once: true });
  document.addEventListener('click', () => { try { getAC(); } catch (e) {} }, { once: true });

  window.sonarAlertaDomiciliario = function () {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try { navigator.vibrate?.([450, 150, 450, 150, 700]); } catch (e) {}
    try {
      const ctx = getAC(), t = ctx.currentTime;
      [880,1175,880,1175,1397,1175,1397,1568].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t + i * 0.3);
        g.gain.setValueAtTime(0.32, t + i * 0.3); g.gain.exponentialRampToValueAtTime(0.01, t + i * 0.3 + 0.28);
        o.connect(g); g.connect(ctx.destination); o.start(t + i * 0.3); o.stop(t + i * 0.3 + 0.29);
      });
    } catch (e) {}
  };
  window.sonarAlertaGerente = function () {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try { navigator.vibrate?.([250, 120, 250]); } catch (e) {}
    try {
      const ctx = getAC(), t = ctx.currentTime;
      [1046, 1318, 1046, 1318].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(f, t + i * 0.28);
        g.gain.setValueAtTime(0.45, t + i * 0.28); g.gain.exponentialRampToValueAtTime(0.005, t + i * 0.28 + 0.26);
        o.connect(g); g.connect(ctx.destination); o.start(t + i * 0.28); o.stop(t + i * 0.28 + 0.27);
      });
    } catch (e) {}
  };
  window.reproducirSonido = function (f = 880) {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try {
      const ctx = getAC(), o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, ctx.currentTime);
      g.gain.setValueAtTime(0.18, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.3);
    } catch (e) {}
  };
  window.toggleWakeLockMoto = async function () {
    const b = $('btn-moto-wakelock');
    if (wakeLockObj) { try { await wakeLockObj.release(); } catch (e) {} wakeLockObj = null; if (b) b.textContent = '🌙 Pantalla Normal'; return toast('Pantalla normal', 'info'); }
    if (!('wakeLock' in navigator)) return toast('Sin soporte pantalla fija', 'warning');
    try { wakeLockObj = await navigator.wakeLock.request('screen'); if (b) b.textContent = '⚡ Pantalla Activa'; toast('⚡ Radar activo', 'success'); }
    catch (e) { toast('No se pudo activar', 'error'); }
  };

  // Leaflet & Villavicencio GPS
  const LUGARES = [
    { n: 'C.C. Viva', lat: 4.1260, lng: -73.6373, d: 'C.C. Viva Villavicencio, Cl. 7 #45-185' },
    { n: 'Unicentro', lat: 4.1419, lng: -73.6339, d: 'C.C. Unicentro, Av. 40 #26C-10, Villavicencio' },
    { n: 'C.C. Único', lat: 4.1287, lng: -73.6245, d: 'C.C. Único Outlet, Cra. 22 #8C-67, Villavicencio' },
    { n: 'Centro', lat: 4.1528, lng: -73.6371, d: 'Centro, Villavicencio, Meta' }
  ];
  if (!window.L) {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; js.onload = initMaps; document.head.appendChild(js);
  }
  const mkCtx = () => ({ oLat:null, oLng:null, dLat:null, dLng:null, km:0, min:0, tar:8000, prop:0, mode:'dest', srv:'tienda', dev:'', map:null, mO:null, mD:null, rL:null });
  const gps = { cli: mkCtx(), ger: mkCtx() };

  function normDir(t) {
    return t.replace(/[#°º]/g,' ').replace(/\b(no|num|nro)\.?\s*/gi,' ').replace(/\b(cra|kr|krr|cr)\.?\b/gi,'Carrera')
      .replace(/\b(cl|cll)\.?\b/gi,'Calle').replace(/\b(av|avda)\.?\b/gi,'Avenida').replace(/\b(dg|diag)\.?\b/gi,'Diagonal')
      .replace(/\b(tv|transv)\.?\b/gi,'Transversal').replace(/\s+/g,' ').trim();
  }
  function fmtPh(f) {
    const p = f.properties || {}, cl = [p.street, p.housenumber].filter(Boolean).join(' # ');
    const tit = p.name && p.name !== p.street ? p.name : (cl || p.district || p.city || 'Villavicencio');
    const sub = [...new Set([cl && p.name ? cl : '', p.district || p.suburb, p.city || p.town || 'Villavicencio'].filter(Boolean))];
    return { tit, sub: sub.join(', '), full: [tit, ...sub].filter(Boolean).join(', '), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] };
  }
  async function revGeo(lat, lng) {
    try { const r = await fetch(`https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}`), d = await r.json(); if (d.features?.[0]) { const x = fmtPh(d.features[0]).full; if (x) return x; } } catch (e) {}
    try { const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`), d = await r.json(); if (d.display_name) return d.display_name.split(',').slice(0,3).join(',').trim(); } catch (e) {}
    return `Villavicencio (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
  }
  function hav(a, b, c, d) {
    const R = 6371, r = x => x * Math.PI / 180, x = Math.sin(r(c-a)/2)**2 + Math.cos(r(a))*Math.cos(r(c))*Math.sin(r(d-b)/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }
  function updBtnCli() {
    const s = gps.cli, b = $('btn-pedir-cli'), l = $('cli-tarifa-fija-lbl'), tot = s.tar + (s.prop || 0);
    if (l) l.textContent = s.prop > 0 ? `${formatoPesos(s.tar)} + ${formatoPesos(s.prop)} prop.` : formatoPesos(s.tar);
    if (b) b.textContent = s.dLat ? `🚀 Confirmar Domicilio • ${formatoPesos(tot)} COP` : '🚀 Solicitar Domicilio Ahora';
  }
  async function calcRuta(k) {
    const s = gps[k], cfg = cfgTar(), out = $(`${k}-gps-resumen`);
    drawMap(k, null);
    if (!s.oLat || !s.dLat) {
      if (out) out.innerHTML = `<div class="flex justify-between text-slate-500"><span>📍 Marca recogida y entrega</span><strong>Mín. ${formatoPesos(cfg.min + cfg.rec)}</strong></div>`;
      if (k === 'cli') updBtnCli(); return;
    }
    let km = hav(s.oLat, s.oLng, s.dLat, s.dLng) * 1.25, min = Math.max(5, Math.round(km * 3)), geo = null;
    try {
      const ct = new AbortController(); setTimeout(() => ct.abort(), 4500);
      const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${s.oLng},${s.oLat};${s.dLng},${s.dLat}?overview=full&geometries=geojson`, { signal: ct.signal });
      const d = await res.json();
      if (d.routes?.[0]) { km = d.routes[0].distance / 1000; min = Math.max(4, Math.round(d.routes[0].duration / 60)); geo = d.routes[0].geometry; }
    } catch (e) {}
    s.km = Math.max(0.1, Number(km.toFixed(2))); s.min = min; s.tar = redMil(s.km * cfg.km, cfg.min) + cfg.rec;
    const fu = hav(s.dLat, s.dLng, V_LAT, V_LNG) > 16 || hav(s.oLat, s.oLng, V_LAT, V_LNG) > 16;
    if (out) out.innerHTML = `<div class="flex justify-between items-center"><div><p class="text-[11px] font-bold text-slate-500">RECORRIDO</p><p class="text-sm font-black">🛣️ ${s.km} km <span class="text-xs font-normal text-slate-500">• ~${s.min} min</span></p></div><div class="text-right"><p class="text-[10px] font-bold text-emerald-700">TARIFA</p><p class="text-lg font-black text-emerald-600">${formatoPesos(s.tar)}</p></div></div><p class="text-[10px] text-slate-500 mt-1 border-t pt-1">Mín. ${formatoPesos(cfg.min)} • ${formatoPesos(cfg.km)}/km ${cfg.rec>0?`• ⚡ +${formatoPesos(cfg.rec)}`:''}</p>${fu?'<p class="text-[10px] font-bold text-amber-700 mt-1">⚠️ Fuera de casco urbano.</p>':''}`;
    if (k === 'cli') updBtnCli(); else { const vg = $('gped-valor'); if (vg && !vg.dataset.me) vg.value = s.tar; }
    drawMap(k, geo);
  }
  function pinIc(t, bg) { return L.divIcon({ className:'', html:`<div style="background:${bg};color:#fff;font-weight:800;font-size:11px;padding:4px 9px;border-radius:999px;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.35);white-space:nowrap;transform:translate(-50%,-50%)">${t}</div>`, iconSize:[0,0] }); }
  function drawMap(k, geo) {
    const s = gps[k]; if (!window.L || !s.map) return;
    if (s.mO) s.map.removeLayer(s.mO); if (s.mD) s.map.removeLayer(s.mD); if (s.rL) s.map.removeLayer(s.rL);
    const b = [];
    if (s.oLat && s.oLng) {
      s.mO = L.marker([s.oLat, s.oLng], { draggable:true, icon:pinIc('📍 Recogida','#2563eb') }).addTo(s.map);
      s.mO.on('dragend', async ev => { const ll = ev.target.getLatLng(); s.oLat = ll.lat; s.oLng = ll.lng; const i = $(`${k}-gps-orig-txt`); if (i) i.value = await revGeo(ll.lat, ll.lng); calcRuta(k); });
      b.push([s.oLat, s.oLng]);
    }
    if (s.dLat && s.dLng) {
      s.mD = L.marker([s.dLat, s.dLng], { draggable:true, icon:pinIc('🏁 Entrega','#059669') }).addTo(s.map);
      s.mD.on('dragend', async ev => { const ll = ev.target.getLatLng(); s.dLat = ll.lat; s.dLng = ll.lng; const i = $(k === 'cli' ? 'ped-direccion' : 'gped-direccion'); if (i) i.value = await revGeo(ll.lat, ll.lng); calcRuta(k); });
      b.push([s.dLat, s.dLng]);
    }
    if (geo) s.rL = L.geoJSON(geo, { style:{ color:'#10b981', weight:5, opacity:0.9 } }).addTo(s.map);
    else if (b.length === 2) s.rL = L.polyline(b, { color:'#10b981', weight:4, dashArray:'6,6' }).addTo(s.map);
    if (b.length === 2) s.map.fitBounds(b, { padding:[38,38] }); else if (b.length === 1) s.map.setView(b[0], 16);
  }
  function mkMap(k, id) {
    if (!window.L || gps[k].map || !$(id)) return;
    const map = L.map(id).setView([V_LAT, V_LNG], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution:'© OSM Villavo' }).addTo(map);
    map.on('click', async ev => {
      const s = gps[k], { lat, lng } = ev.latlng, txt = await revGeo(lat, lng);
      if (s.mode === 'orig') { s.oLat = lat; s.oLng = lng; const i = $(`${k}-gps-orig-txt`); if (i) i.value = txt; toast('📍 Recogida ubicada','info'); }
      else { s.dLat = lat; s.dLng = lng; const i = $(k==='cli'?'ped-direccion':'gped-direccion'); if (i) i.value = txt; toast('🏁 Entrega ubicada','info'); }
      calcRuta(k);
    });
    gps[k].map = map; drawMap(k, null);
  }
  function hookAC(k, tipo, inpId) {
    const inp = $(inpId), box = $(`${k}-sug-${tipo}`);
    if (!inp || !box || inp.dataset.hk) return;
    inp.dataset.hk = '1'; inp.setAttribute('autocomplete', 'off');
    inp.addEventListener('input', () => {
      clearTimeout(sTimers[`${k}-${tipo}`]);
      const raw = inp.value.trim(); if (raw.length < 3) { box.classList.add('hidden'); return; }
      sTimers[`${k}-${tipo}`] = setTimeout(async () => {
        let q = normDir(raw); if (!q.toLowerCase().includes('villavicencio')) q += ' Villavicencio';
        try {
          const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=${V_LAT}&lon=${V_LNG}`), d = await r.json();
          const fs = (d.features || []).filter(f => !f.properties?.countrycode || f.properties.countrycode.toUpperCase() === 'CO');
          let h = fs.map(f => { const i = fmtPh(f), sf = escapeHtml(i.full).replace(/'/g,''); return `<button type="button" onclick="gpsElegirSugerencia('${k}','${tipo}',${i.lat},${i.lng},'${sf}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-xs"><div class="font-bold">📍 ${escapeHtml(i.tit)}</div><div class="text-[10px] text-slate-500">${escapeHtml(i.sub)}</div></button>`; }).join('');
          h += `<button type="button" onclick="gpsBuscarExacto('${k}','${tipo}')" class="w-full text-left px-3 py-2 bg-slate-50 text-blue-700 font-bold text-[11px]">🔍 Búsqueda exacta en Villavicencio</button>`;
          box.innerHTML = h; box.classList.remove('hidden');
        } catch (e) {}
      }, 320);
    });
    document.addEventListener('click', ev => { if (!box.contains(ev.target) && ev.target !== inp) box.classList.add('hidden'); });
  }

  window.gpsLimpiarRuta = function (k) {
    const s = gps[k], c = cfgTar(); s.dLat = null; s.dLng = null; s.km = 0; s.min = 0; s.tar = c.min + c.rec; s.prop = 0; s.dev = '';
    if (k === 'cli') { const dv = document.querySelector('#cli-box-devuelta select'), mc = $('cli-monto-compra'); if (dv) dv.value = ''; if (mc) mc.value = ''; gpsSetPropina(0); }
    else { const v = $('gped-valor'), mc = $('ger-monto-compra'); if (v) delete v.dataset.me; if (mc) mc.value = ''; }
    calcRuta(k);
  };
  window.gpsSetPropina = function (m) {
    if (m === 'custom') { const i = prompt('¿Propina para el domiciliario? ($)', '4000'); if (i === null) return; m = Math.max(0, Math.round(Number(i)/500)*500); }
    gps.cli.prop = Math.max(0, Number(m || 0));
    const on = 'py-1.5 px-2 rounded-xl text-[11px] font-black bg-emerald-600 text-white shadow-sm', off = 'py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white border border-emerald-200 text-emerald-800';
    [0, 2000, 3000, 5000].forEach(v => { const b = $(`cli-prop-${v}`); if (b) b.className = gps.cli.prop === v ? on : off; });
    const bc = $('cli-prop-custom'); if (bc) { const o = ![0,2000,3000,5000].includes(gps.cli.prop); bc.className = o ? on : off; bc.textContent = o ? formatoPesos(gps.cli.prop) : 'Otro $'; }
    updBtnCli();
  };
  window.gpsUsarActual = function (k, tipo) {
    if (!navigator.geolocation) return toast('Sin GPS', 'error');
    toast('Buscando ubicación...', 'info');
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude, txt = await revGeo(lat, lng), s = gps[k];
      if (tipo === 'orig') { s.oLat = lat; s.oLng = lng; $(`${k}-gps-orig-txt`).value = txt; toast('📍 Recogida capturada', 'success'); }
      else { s.dLat = lat; s.dLng = lng; $(k === 'cli' ? 'ped-direccion' : 'gped-direccion').value = txt; toast('🏁 Entrega capturada', 'success'); }
      calcRuta(k);
    }, () => toast('Activa GPS o toca el mapa', 'error'), { enableHighAccuracy:true, timeout:9000 });
  };
  window.gpsElegirSugerencia = function (k, tipo, lat, lng, txt) {
    const s = gps[k];
    if (tipo === 'orig') { s.oLat = lat; s.oLng = lng; $(`${k}-gps-orig-txt`).value = txt; }
    else { s.dLat = lat; s.dLng = lng; $(k === 'cli' ? 'ped-direccion' : 'gped-direccion').value = txt; }
    $(`${k}-sug-${tipo}`).classList.add('hidden'); calcRuta(k);
  };
  window.gpsQuickLugar = async function (k, idx) {
    const s = gps[k], tipo = s.mode === 'orig' ? 'orig' : 'dest';
    if (typeof idx === 'number') { const l = LUGARES[idx]; gpsElegirSugerencia(k, tipo, l.lat, l.lng, l.d); return toast(`Ubicado: ${l.n}`, 'success'); }
    toast(`Buscando ${idx}...`, 'info');
    try { const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${encodeURIComponent(idx+', Villavicencio, Meta, Colombia')}`), a = await r.json(); if (a?.[0]) { gpsElegirSugerencia(k, tipo, Number(a[0].lat), Number(a[0].lon), `${idx}, Villavicencio`); toast(`Ubicado: ${idx}`, 'success'); } } catch (e) {}
  };
  window.gpsBuscarExacto = async function (k, tipo) {
    const id = tipo === 'orig' ? `${k}-gps-orig-txt` : (k === 'cli' ? 'ped-direccion' : 'gped-direccion');
    let q = normDir($(id)?.value || ''); if (q.length < 3) return toast('Mínimo 3 letras', 'warning');
    if (!q.toLowerCase().includes('villavicencio')) q += ', Villavicencio, Meta, Colombia';
    const box = $(`${k}-sug-${tipo}`); box.innerHTML = '<div class="p-2 text-[11px] text-slate-400">Buscando...</div>'; box.classList.remove('hidden');
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=5&q=${encodeURIComponent(q)}`), a = await r.json();
      if (!a.length) { box.innerHTML = '<div class="p-2 text-[11px] text-amber-700">No hallado. Toca el mapa.</div>'; return; }
      box.innerHTML = a.map(it => { const n = it.display_name.split(',').slice(0,3).join(', '), sf = escapeHtml(n).replace(/'/g,''); return `<button type="button" onclick="gpsElegirSugerencia('${k}','${tipo}',${it.lat},${it.lon},'${sf}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-[11px]">📍 <strong>${escapeHtml(n)}</strong></button>`; }).join('');
    } catch (e) { box.classList.add('hidden'); }
  };
  window.gpsSetModo = (k, m) => { gps[k].mode = m; toast(m === 'orig' ? 'Toca mapa para 📍 Recogida' : 'Toca mapa para 🏁 Entrega', 'info'); };
  window.gpsSetServicio = t => {
    gps.cli.srv = t;
    ['tienda','mandado','compra'].forEach(x => { const b = $(`cli-srv-${x}`); if (b) b.className = x===t ? 'py-2.5 px-2 rounded-xl text-[11px] font-black bg-slate-900 text-white' : 'py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600'; });
    const d = $('ped-detalle'); if (d) d.placeholder = t==='tienda' ? '¿Qué deseas pedir?' : (t==='mandado' ? '¿Qué paquete envías?' : '¿Qué compramos por ti?');
    if (t !== 'tienda') gpsSetModo('cli', 'orig');
  };
  window.gpsAddNota = t => { const d = $('ped-detalle'); if (d && !d.value.includes(t)) d.value = d.value.trim() ? `${d.value.trim()} • ${t}` : t; };
  window.gpsSetDevuelta = v => { gps.cli.dev = v; toast(v ? `Devueltas de ${v}` : 'Pago exacto', 'info'); };

  // Flota, Turnos, Cajeros y SuperAdmin
  function colaTurnos(eId) {
    const ms = state.usuarios.filter(u => u.rol === 'moto' && u.empresaId === eId && u.activo !== false);
    const act = new Set(state.pedidos.filter(p => p.empresaId === eId && ['asignado','en_camino'].includes(p.estado) && p.repartidorId).map(p => p.repartidorId));
    const lib = ms.filter(m => m.online && !act.has(m.id)).sort((a,b) => (a.ultimoEntregaAt||a.createdAt||0) - (b.ultimoEntregaAt||b.createdAt||0));
    return { lib, ruta: ms.filter(m => act.has(m.id)) };
  }
  function fmtWa(tel) { const n = String(tel || '').replace(/\D/g,''); return (n.length === 10 && n.startsWith('3')) ? `57${n}` : n; }
  function tBadge(p) {
    if (!['pendiente','asignado','en_camino'].includes(p.estado)) return '';
    const m = Math.max(0, Math.floor((Date.now() - Number(p.createdAt || Date.now())) / 60000));
    if (m >= 20) return `<span class="bg-red-600 text-white px-2 py-0.5 rounded-full text-[10px] font-black animate-pulse">🔴 ${m}m Atrasado</span>`;
    if (m >= 10) return `<span class="bg-amber-400 text-slate-950 px-2 py-0.5 rounded-full text-[10px] font-black">🟡 ${m}m</span>`;
    return `<span class="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full text-[10px] font-bold">🟢 ${m}m</span>`;
  }
  window.gpsFiltrarLista = (cId, t) => { const q = (t||'').trim().toLowerCase(), c = $(cId); if (c) Array.from(c.children).forEach(e => { e.style.display = (!q || e.textContent.toLowerCase().includes(q)) ? '' : 'none'; }); };
  window.gpsGuardarTienda = () => {
    const emp = empresaActual(); if (!emp || !navigator.geolocation) return toast('Activa GPS', 'error');
    navigator.geolocation.getCurrentPosition(async pos => { const dir = await revGeo(pos.coords.latitude, pos.coords.longitude); await dbUpdate('empresas', emp.id, { gpsLat:pos.coords.latitude, gpsLng:pos.coords.longitude, gpsDir:dir }); toast(`📍 Guardado: ${dir}`, 'success'); }, () => toast('Sin permiso GPS', 'error'), { enableHighAccuracy:true });
  };
  window.gpsGuardarPorcentaje = async () => {
    const emp = empresaActual(); if (!emp) return;
    const pct = Math.min(90, Math.max(0, Math.round(Number($('ger-pct-input')?.value || 0))));
    await dbUpdate('empresas', emp.id, { porcentajeGerente: pct }); toast(`🤝 Acuerdo: ${pct}% / ${100-pct}%`, 'success');
  };
  window.gpsCompartirTiendaWA = () => { const emp = empresaActual(); if (emp) window.open(`https://wa.me/?text=${encodeURIComponent(`¡Pide directo en *${emp.nombre}* (Villavicencio)! 🚀👇\n${obtenerUrlTienda(emp.slug)}`)}`, '_blank'); };
  window.gpsAsignarHorarioMoto = async mId => { const m = state.usuarios.find(u => u.id === mId); if (!m) return; const h = prompt(`Horario para ${m.nombre}:`, m.horarioEntrada || '8:00 AM - 6:00 PM'); if (h !== null) { await dbUpdate('usuarios', mId, { horarioEntrada: h.trim() }); toast('🕒 Horario guardado', 'success'); } };
  window.gpsReportarBaseMoto = async () => {
    if (!currentUser) return;
    const v = Math.max(0, Math.round(Number($('moto-base-input')?.value || 0)));
    await dbUpdate('usuarios', currentUser.id, { baseEfectivo:v, sinBaseAlerta:v<=0, soloSinCompra:false, baseReportadaAt:Date.now() });
    toast(v > 0 ? `💵 Base: ${formatoPesos(v)}` : '⚠️ SIN BASE — Avisado al gerente', v > 0 ? 'success' : 'warning');
  };
  window.gpsPrestarBaseGerente = async mId => {
    const m = state.usuarios.find(u => u.id === mId); if (!m) return;
    const i = prompt(`¿Cuánta base prestas hoy a ${m.nombre}? ($)`, '30000'); if (i === null) return;
    const mo = Math.max(0, Math.round(Number(i)));
    await dbUpdate('usuarios', mId, { baseEfectivo:mo, basePrestadaGerente:mo, sinBaseAlerta:mo<=0, soloSinCompra:false, baseReportadaAt:Date.now() });
    toast(`💵 Base ${formatoPesos(mo)} asignada`, 'success');
  };
  window.gpsMarcarSoloSinCompra = async mId => { const m = state.usuarios.find(u => u.id === mId); if (!m) return; const n = !m.soloSinCompra; await dbUpdate('usuarios', mId, { soloSinCompra:n, sinBaseAlerta:false }); toast(n ? '🏷️ Solo sin compra' : '🔄 Normal', 'info'); };
  window.gpsRegistrarPagoMoto = async pId => {
    const p = state.pedidos.find(x => x.id === pId); if (!p) return;
    const mo = Math.max(0, Math.round(Number($(`moto-gasto-${pId}`)?.value || 0))), nt = ($(`moto-nota-${pId}`)?.value || '').trim();
    const tot = redMil(Number(p.tarifaDomicilio || cfgTar().min)) + mo;
    await dbUpdate('pedidos', pId, { pagoDomiciliario:mo, notaPagoDomiciliario:nt, totalCobroFinal:tot, valor:tot });
    reproducirSonido(980); toast(`✅ Cobro actualizado: ${formatoPesos(tot)}`, 'success');
  };
  window.gpsAsignarSiguiente = async pId => { const emp = empresaActual(); if (!emp) return; const c = colaTurnos(emp.id); if (!c.lib.length) return toast('Sin motos libres', 'warning'); await asignarRepartidor(pId, c.lib[0].id); };
  window.gpsCopiarTicket = pId => {
    const p = state.pedidos.find(x => x.id === pId); if (!p) return;
    const d = desglose(p, state.empresas.find(e => e.id === p.empresaId));
    copiarTexto([`⚡ *${p.empresaNombre}* • *${p.codigo}*`, `👤 ${p.clienteNombre}`, `📦 ${p.detalle}`, `📍 Recogida: ${p.origenTexto||p.empresaNombre}`, `🏁 Entrega: ${p.direccion}`, `🛣️ ${p.distanciaKm||0} km • 💵 Dom: ${formatoPesos(d.tar)}`, d.comp>0?`🛒 Compra: ${formatoPesos(d.comp)}`:'', d.ext>0?`🧾 Pagado moto: ${formatoPesos(d.ext)}`:'', `💰 *TOTAL: ${formatoPesos(d.totSP)}* (${p.pago})`, `🤝 Ger ${d.pct}% (${formatoPesos(d.comG)}) • Moto ${100-d.pct}% (${formatoPesos(d.ganM)})`, `🔐 PIN: *${p.pin}*`].filter(Boolean).join('\n'), '📋 Ticket copiado');
  };
  window.gpsCopiarCorte = () => {
    const emp = empresaActual(); if (!emp) return;
    const { hoy } = periodos(), ent = state.pedidos.filter(p => p.empresaId === emp.id && p.estado === 'entregado' && p.createdAt >= hoy);
    const ms = state.usuarios.filter(u => u.rol === 'moto' && u.empresaId === emp.id);
    if (!ent.length && !ms.some(m => m.basePrestadaGerente > 0)) return toast('Sin movimientos hoy', 'warning');
    const pm = {};
    ent.forEach(p => { const k = p.repartidorNombre||'Sin asignar', d = desglose(p, emp); if (!pm[k]) pm[k] = { c:0, pa:0, qu:0, pr:0 }; pm[k].c++; pm[k].pa += d.pasarG; pm[k].qu += d.ganM; });
    ms.forEach(m => { if (m.basePrestadaGerente > 0 && new Date(m.baseReportadaAt||0).getTime() >= hoy) { if (!pm[m.nombre]) pm[m.nombre] = { c:0, pa:0, qu:0, pr:0 }; pm[m.nombre].pr = Number(m.basePrestadaGerente); } });
    let t = `💼 *CORTE HOY - ${emp.nombre}*\n\n`;
    Object.entries(pm).forEach(([n,v]) => { t += `🏍️ *${n}* (${v.c})\n • Pasar Gerente: *${formatoPesos(v.pa+v.pr)}*${v.pr>0?` (+${formatoPesos(v.pr)} base)`:''}\n • Queda Moto: ${formatoPesos(v.qu)}\n`; });
    copiarTexto(t, '📋 Corte copiado');
  };
  window.gpsExportarCSV = (eId = null) => {
    const ls = eId ? state.pedidos.filter(p => p.empresaId === eId) : state.pedidos;
    if (!ls.length) return toast('Sin pedidos', 'warning');
    const esA = !eId, f = [esA ? ['Cod','Emp','Cli','Dir','KM','Dom','Comp','Prop','Ext','TotCli','ComGer','GanMoto','Est','Moto','Fecha'] : ['Cod','Emp','Cli','Dir','KM','Dom','Comp','Ext','Tot','ComGer','GanMoto','Est','Moto','Fecha']];
    ls.forEach(p => { const d = desglose(p, state.empresas.find(e => e.id === p.empresaId)), dr = (p.direccion||'').replace(/,/g,' '), fc = new Date(p.createdAt).toLocaleString('es-CO'); f.push(esA ? [p.codigo,p.empresaNombre,p.clienteNombre,dr,p.distanciaKm||0,d.tar,d.comp,d.prop,d.ext,d.totCli,d.comG,d.ganMP,p.estado,p.repartidorNombre||'',fc] : [p.codigo,p.empresaNombre,p.clienteNombre,dr,p.distanciaKm||0,d.tar,d.comp,d.ext,d.totSP,d.comG,d.ganM,p.estado,p.repartidorNombre||'',fc]); });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([f.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n')], { type:'text/csv;charset=utf-8;' })); a.download = `domisaas-${Date.now()}.csv`; a.click();
    toast('📊 CSV descargado', 'success');
  };

  async function crearSec(email, pass, doc) {
    const app = firebase.apps.find(a => a.name === 'SecCreator') || firebase.initializeApp(FIREBASE_CONFIG, 'SecCreator');
    try { const cr = await app.auth().createUserWithEmailAndPassword(email, pass); doc.id = cr.user.uid; await app.firestore().collection('usuarios').doc(cr.user.uid).set(doc); return cr.user.uid; }
    finally { try { await app.auth().signOut(); } catch (e) {} }
  }
  window.admCrearEmpresa = async e => {
    e.preventDefault();
    await withLock('nEmp', null, async () => {
      if (currentUser?.rol !== 'admin') return;
      const neg = $('adm-ne-negocio').value.trim(), nom = $('adm-ne-gerente').value.trim(), clv = $('adm-ne-clave').value.trim().toUpperCase(), em = $('adm-ne-email').value.trim().toLowerCase(), pw = $('adm-ne-pass').value;
      if (state.empresas.some(x => x.claveEquipo.toUpperCase() === clv)) return toast('Clave ya existe', 'error');
      let slug = slugify(neg) || 'tienda'; if (state.empresas.some(x => x.slug === slug)) slug += `-${Math.floor(100+Math.random()*899)}`;
      const com = Number(state.config?.comisionPorPedido || 1000), empId = generarId('emp'), now = Date.now();
      try {
        await crearSec(em, pw, { nombre:nom, email:em, rol:'gerente', empresaId:empId, telefono:'', online:true, activo:true, createdAt:now });
        await dbSet('empresas', empId, { id:empId, slug, nombre:neg, claveEquipo:clv, gerenteEmail:em, saldo:50*com, pruebaTotal:50, enPrueba:true, porcentajeGerente:20, abierta:true, activa:true, createdAt:now });
        e.target.reset(); toast(`🏢 ${neg} creada (+50 prueba)`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  };
  window.gerCrearDomiciliario = async e => {
    e.preventDefault();
    await withLock('nMoto', null, async () => {
      const emp = empresaActual(); if (!emp || currentUser?.rol !== 'gerente') return;
      const nom = $('ger-nm-nombre').value.trim(), tel = $('ger-nm-tel').value.trim(), hor = $('ger-nm-horario').value.trim(), em = $('ger-nm-email').value.trim().toLowerCase(), pw = $('ger-nm-pass').value;
      try {
        await crearSec(em, pw, { nombre:nom, email:em, rol:'moto', empresaId:emp.id, telefono:tel, horarioEntrada:hor||'8:00 AM - 6:00 PM', baseEfectivo:0, sinBaseAlerta:false, online:false, activo:true, entregas:0, createdAt:Date.now() });
        e.target.reset(); toast(`🏍️ ${nom} creado`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  };
  window.admCrearCajero = async e => {
    e.preventDefault();
    await withLock('nCaj', null, async () => {
      if (currentUser?.rol !== 'admin') return;
      const nom = $('adm-nc-nombre').value.trim(), cb = $('adm-nc-cuenta').value.trim(), em = $('adm-nc-email').value.trim().toLowerCase(), pw = $('adm-nc-pass').value;
      try { await crearSec(em, pw, { nombre:nom, email:em, rol:'cajero', empresaId:null, cuentaBanco:cb, telefono:'', online:true, activo:true, createdAt:Date.now() }); e.target.reset(); toast(`👷 Cajero ${nom} creado`, 'success'); }
      catch (err) { toast(err.message, 'error'); }
    });
  };
  window.cajeroSumarSaldo = async (eId, fijo = null, rOrig = null) => {
    if (currentUser?.rol !== 'cajero') return;
    const emp = state.empresas.find(x => x.id === eId); if (!emp) return;
    let m = fijo; if (!m) { const i = prompt(`SUMAR saldo a ${emp.nombre} ($):`, '20000'); if (i === null) return; m = Math.round(Number(i)); }
    if (!m || m <= 0) return toast('❌ Solo montos mayores a $0', 'error');
    const ref = prompt(`Referencia del pago (${currentUser.cuentaBanco || 'Asignada'}):`, 'REC-' + Math.floor(1000+Math.random()*8999));
    if (!ref || !ref.trim()) return toast('Falta referencia', 'warning');
    await withLock('caj_' + eId, null, async () => {
      await dbUpdate('empresas', eId, { saldo: Number(emp.saldo || 0) + m, enPrueba:false });
      const id = generarId('caj');
      await dbSet('recargas', id, { id, tipo:'movimiento_cajero', cajeroId:currentUser.id, cajeroNombre:currentUser.nombre, cuentaAsignada:currentUser.cuentaBanco||'', empresaId:emp.id, empresaNombre:emp.nombre, gerenteEmail:emp.gerenteEmail||'', monto:m, referencia:ref.trim(), recargaOrigenId:rOrig||null, estado:'aplicada_cajero', liquidada:false, createdAt:Date.now() });
      reproducirSonido(960); toast(`✅ Sumado ${formatoPesos(m)}`, 'success');
    });
  };
  window.admLiquidarCajero = async cId => {
    if (currentUser?.rol !== 'admin') return;
    const p = state.recargas.filter(r => r.cajeroId === cId && r.tipo === 'movimiento_cajero' && !r.liquidada);
    if (!p.length) return toast('Sin saldo pendiente', 'info');
    const tot = p.reduce((a, r) => a + Number(r.monto || 0), 0);
    if (!confirm(`¿Recibiste ${formatoPesos(tot)} en el corte nocturno?`)) return;
    const b = db.batch(); p.forEach(r => b.update(db.collection('recargas').doc(r.id), { liquidada:true, liquidadaAt:Date.now() }));
    await b.commit(); toast(`✅ Corte liquidado`, 'success');
  };
  window.admAsignarCuentaCobro = async t => { if (currentUser?.rol === 'admin') { await dbUpdate('saas_config', 'global', { datosBanco:t }); toast('🏦 Cuenta activa actualizada', 'success'); } };
  window.admEditarCuentaCajero = async cId => { const u = state.usuarios.find(x => x.id === cId); if (!u) return; const c = prompt(`Nueva cuenta para ${u.nombre}:`, u.cuentaBanco||''); if (c && c.trim()) { await dbUpdate('usuarios', cId, { cuentaBanco:c.trim() }); toast('Actualizado', 'success'); } };
  window.admToggleRecargo = async () => { const a = !state.config?.recargoActivo; let m = Number(state.config?.recargoMonto || 2000); if (a) { const i = prompt('Recargo lluvia/noche ($):', String(m)); if (i===null) return; m = Math.max(0, Math.round(Number(i)/1000)*1000); } await dbUpdate('saas_config', 'global', { recargoActivo:a, recargoMonto:m, recargoMotivo:'Lluvia / Nocturno' }); toast(a?`🌧️ +${formatoPesos(m)}`:'☀️ Normal','info'); };
  window.admGuardarTarifas = async () => { await dbUpdate('saas_config', 'global', { tarifaMinima:Number($('adm-tar-min').value), tarifaKm:Number($('adm-tar-km').value) }); toast('Tarifas guardadas ✅', 'success'); };
  window.admGuardarAnuncio = async () => { await dbUpdate('saas_config', 'global', { anuncioGlobal:$('adm-anuncio-txt').value.trim() }); toast('Anuncio publicado', 'success'); };
  window.admDarPrueba50 = async eId => { const c = Number(state.config?.comisionPorPedido||1000); await dbUpdate('empresas', eId, { saldo:50*c, enPrueba:true, pruebaTotal:50 }); toast('🎁 +50 prueba', 'success'); };
  window.admRecargaCustom = async eId => { const m = prompt('Monto a recargar ($):','50000'); if (m && Number(m)>0) { await adminAjustarSaldo(eId, Number(m)); await dbUpdate('empresas', eId, { enPrueba:false }); } };
  window.gpsEnviarRapido = async (pId, rol, nom, txt) => { const p = state.pedidos.find(x=>x.id===pId); if (!p) return; const id = generarId('msg'); await dbSet('mensajes', id, { id, pedidoId:pId, empresaId:p.empresaId, autorNombre:nom, autorRol:rol, texto:txt, createdAt:Date.now() }); reproducirSonido(740); };

  // Cierre visual con PIN (TODAS LAS LECTURAS ANTES DE ESCRITURAS)
  function asegurarModalCierre() {
    if ($('modal-cierre-pin')) return;
    const d = document.createElement('div');
    d.id = 'modal-cierre-pin';
    d.className = 'hidden fixed inset-0 z-[55] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4';
    d.innerHTML = `<div class="bg-white rounded-3xl max-w-sm w-full p-5 space-y-3 shadow-2xl">
      <h3 class="font-black text-base text-center">🔐 Confirmar Entrega y Cierre</h3>
      <div id="cierre-resumen-box" class="space-y-2"></div>
      <div class="space-y-1"><label class="block text-xs font-bold text-slate-600 text-center">Ingresa el PIN de 4 dígitos del cliente:</label>
      <input id="cierre-pin-inp" type="tel" maxlength="4" placeholder="• • • •" class="w-full border-2 border-slate-300 rounded-2xl p-3 text-center text-2xl font-black tracking-[0.5em]"></div>
      <p id="cierre-pin-err" class="hidden text-xs font-bold text-red-600 text-center bg-red-50 p-2 rounded-xl"></p>
      <div class="grid grid-cols-2 gap-2"><button type="button" onclick="cerrarModal('modal-cierre-pin')" class="bg-slate-200 font-bold py-3 rounded-xl text-xs">Cancelar</button><button type="button" id="btn-confirmar-cierre-pin" onclick="confirmarCierrePin()" class="bg-emerald-600 text-white font-black py-3 rounded-xl text-xs shadow">✅ Entregar Pedido</button></div>
    </div>`;
    document.body.appendChild(d);
  }

  window.confirmarCierrePin = async function () {
    await withLock('cierrePin', 'btn-confirmar-cierre-pin', async () => {
      const err = $('cierre-pin-err'), pin = $('cierre-pin-inp').value.trim(), ped = state.pedidos.find(p => p.id === cierrePedId);
      if (!ped) return;
      if (pin !== ped.pin) { err.textContent = '❌ PIN incorrecto. Verifica con el cliente.'; err.classList.remove('hidden'); return; }
      err.classList.add('hidden');
      const emp = state.empresas.find(e => e.id === ped.empresaId), com = Number(state.config?.comisionPorPedido || 0), pct = getPct(emp, ped);
      try {
        await db.runTransaction(async tx => {
          const pR = db.collection('pedidos').doc(ped.id), eR = db.collection('empresas').doc(ped.empresaId);
          const mR = ped.repartidorId ? db.collection('usuarios').doc(ped.repartidorId) : null;
          // 1. TODAS LAS LECTURAS PRIMERO
          const pS = await tx.get(pR), eS = await tx.get(eR), mS = mR ? await tx.get(mR) : null;
          if (!pS.exists) throw new Error('Pedido no existe');
          if (pS.data().estado === 'entregado') throw new Error('Ya fue entregado');
          // 2. TODAS LAS ESCRITURAS DESPUÉS
          const now = Date.now();
          tx.update(pR, { estado:'entregado', pctGerente:pct, updatedAt:now });
          if (eS.exists) tx.update(eR, { saldo: Math.max(0, Number(eS.data().saldo || 0) - com) });
          if (mS && mS.exists) tx.update(mR, { entregas: Number(mS.data().entregas || 0) + 1, ultimoEntregaAt: now });
        });
        cerrarModal('modal-cierre-pin'); reproducirSonido(1200); toast('✅ ¡Entrega confirmada!', 'success');
      } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
    });
  };

  // Inyectores de interfaz sobre index.html
  function mapaHtml(k) {
    return `<div class="bg-slate-50 border rounded-2xl p-3 space-y-2 text-xs">
      <div class="flex justify-between items-center"><span class="font-black">📍 Recogida (Villavicencio)</span><div class="flex gap-1"><button type="button" onclick="gpsSetModo('${k}','orig')" class="bg-white border px-2 py-0.5 rounded-lg font-bold text-[10px]">Pin Recogida</button><button type="button" onclick="gpsSetModo('${k}','dest')" class="bg-slate-900 text-white px-2 py-0.5 rounded-lg font-bold text-[10px]">Pin Entrega</button></div></div>
      <div class="relative"><div class="flex gap-1.5"><input id="${k}-gps-orig-txt" type="text" placeholder="🔍 Lugar de recogida..." class="flex-1 border rounded-xl p-2.5 text-xs bg-white"><button type="button" onclick="gpsUsarActual('${k}','orig')" class="bg-blue-600 text-white font-bold px-3 rounded-xl text-xs">📍 Mi GPS</button></div><div id="${k}-sug-orig" class="hidden mt-1 bg-white border rounded-2xl shadow-xl max-h-44 overflow-y-auto z-30 relative"></div></div>
      <div class="flex gap-1.5 overflow-x-auto no-scrollbar">${[0,1,2,3].map(i=>`<button type="button" onclick="gpsQuickLugar('${k}',${i})" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">📍 ${LUGARES[i].n}</button>`).join('')}${['Barrio Barzal','Barrio La Esperanza','Ciudad Porfía'].map(b=>`<button type="button" onclick="gpsQuickLugar('${k}','${b}')" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">${b.replace('Barrio ','')}</button>`).join('')}</div>
      <div id="${k}-mapa-gps" class="w-full h-48 rounded-2xl border z-10"></div>
      <div id="${k}-gps-resumen" class="bg-white border-2 border-emerald-200 rounded-2xl p-2.5"><span class="text-slate-500">Marca recogida y entrega • Mín. ${formatoPesos(cfgTar().min)}</span></div>
    </div>`;
  }

  function inyectarWidgets() {
    // Ocultar registro público
    const tg = $('tab-reg-gerente'), tm = $('tab-reg-moto'), tl = $('tab-login');
    if (tg && !tg.classList.contains('hidden')) {
      tg.classList.add('hidden'); tm?.classList.add('hidden');
      if (tl?.parentNode) tl.parentNode.className = 'grid grid-cols-1 border-b text-xs font-bold bg-slate-50';
      $('form-reg-gerente')?.classList.add('hidden'); $('form-reg-moto')?.classList.add('hidden'); $('form-login')?.classList.remove('hidden');
    }
    if (!$('panel-cajero')) { const s = document.createElement('section'); s.id = 'panel-cajero'; s.className = 'hidden max-w-2xl mx-auto p-4 space-y-4'; document.body.appendChild(s); }

    const cc = $('cli-card-tienda');
    if (cc && !$('cli-banner-v')) {
      const bn = document.createElement('div'); bn.id = 'cli-banner-v'; bn.className = 'mb-3 bg-gradient-to-r from-slate-900 to-emerald-950 text-white p-3.5 rounded-2xl flex justify-between items-center';
      bn.innerHTML = `<div><p class="text-[10px] text-emerald-300 font-bold">🌿 COBERTURA URBANA</p><p class="text-sm font-black">Villavicencio, Meta</p></div><div class="text-right text-[10px] bg-white/10 px-2.5 py-1.5 rounded-xl"><p id="cli-t-min" class="font-bold text-emerald-300"></p><p id="cli-t-km"></p></div>`;
      cc.insertBefore(bn, cc.firstChild);
      const sv = document.createElement('div'); sv.className = 'grid grid-cols-3 gap-1.5 mb-3';
      sv.innerHTML = `<button type="button" id="cli-srv-tienda" onclick="gpsSetServicio('tienda')" class="py-2 rounded-xl text-[11px] font-black bg-slate-900 text-white">🍔 Restaurante</button><button type="button" id="cli-srv-mandado" onclick="gpsSetServicio('mandado')" class="py-2 rounded-xl text-[11px] font-bold bg-slate-100">📦 Mandado</button><button type="button" id="cli-srv-compra" onclick="gpsSetServicio('compra')" class="py-2 rounded-xl text-[11px] font-bold bg-slate-100">🛍️ Compra</button>`;
      cc.insertBefore(sv, $('form-cliente-pedido'));
      const cn = safeGet('domisaas_cli_nom'), ct = safeGet('domisaas_cli_tel');
      if (cn && $('ped-cliente')) $('ped-cliente').value = cn; if (ct && $('ped-telefono')) $('ped-telefono').value = ct;
    }
    if ($('cli-t-min')) { const c = cfgTar(); $('cli-t-min').textContent = `Mín: ${formatoPesos(c.min+c.rec)}`; $('cli-t-km').textContent = `${formatoPesos(c.km)}/km`; }

    const pv = $('ped-valor');
    if (pv && !$('cli-tarifa-lock')) {
      pv.type = 'hidden'; pv.value = cfgTar().min;
      const lk = document.createElement('div'); lk.id = 'cli-tarifa-lock'; lk.className = 'border border-emerald-200 bg-emerald-50 rounded-xl px-3 py-2 flex flex-col justify-center';
      lk.innerHTML = `<span class="text-[9px] font-bold uppercase text-emerald-700">🔒 Tarifa GPS</span><strong id="cli-tarifa-fija-lbl" class="text-sm font-black text-emerald-800">${formatoPesos(cfgTar().min)}</strong>`;
      pv.parentNode.insertBefore(lk, pv);
    }

    const dc = $('ped-detalle');
    if (dc && !$('cli-chips-n')) {
      const ch = document.createElement('div'); ch.id = 'cli-chips-n'; ch.className = 'flex gap-1.5 overflow-x-auto no-scrollbar py-1';
      ch.innerHTML = ['🏢 Portería','🏠 Casa','🚪 Timbre','📞 Llamar','⚠️ Frágil'].map(t=>`<button type="button" onclick="gpsAddNota('${t}')" class="bg-slate-100 text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap">+ ${t}</button>`).join('');
      dc.parentNode.insertBefore(ch, dc.nextSibling);
      const cb = document.createElement('div'); cb.className = 'bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-xs space-y-1';
      cb.innerHTML = `<label class="block font-bold text-blue-900 text-[11px]">💵 ¿El moto paga pedido en restaurante/tienda? ($)</label><input id="cli-monto-compra" type="number" min="0" step="1000" placeholder="Ej: 50000 (Vacío si ya pagaste)" class="w-full border rounded-lg p-2 bg-white font-bold">`;
      ch.parentNode.insertBefore(cb, ch.nextSibling);

      const ps = $('ped-pago');
      if (ps) {
        const dv = document.createElement('div'); dv.id = 'cli-box-devuelta'; dv.className = 'bg-amber-50 border border-amber-200 rounded-xl p-2 flex justify-between items-center text-[11px]';
        dv.innerHTML = `<span class="font-bold text-amber-900">💵 ¿Devueltas de?</span><select onchange="gpsSetDevuelta(this.value)" class="bg-white border rounded-lg px-2 py-1 font-bold"><option value="">Exacto</option><option value="$20.000">$20.000</option><option value="$50.000">$50.000</option><option value="$100.000">$100.000</option></select>`;
        const pr = document.createElement('div'); pr.className = 'bg-emerald-50 border border-emerald-200 rounded-2xl p-2.5 space-y-1.5 text-xs';
        pr.innerHTML = `<div class="flex justify-between"><span class="font-black text-emerald-900">🎁 Propina domiciliario (100% suya)</span><span class="text-[10px]">Opcional</span></div><div class="grid grid-cols-5 gap-1">${[0,2000,3000,5000].map(v=>`<button type="button" id="cli-prop-${v}" onclick="gpsSetPropina(${v})" class="py-1.5 rounded-xl text-[11px] font-bold ${v===0?'bg-emerald-600 text-white':'bg-white border text-emerald-800'}">${v===0?'$0':`+$${v/1000}k`}</button>`).join('')}<button type="button" id="cli-prop-custom" onclick="gpsSetPropina('custom')" class="py-1.5 rounded-xl text-[11px] font-bold bg-white border text-emerald-800">Otro $</button></div>`;
        ps.parentNode.parentNode.insertBefore(dv, ps.parentNode.nextSibling);
        ps.parentNode.parentNode.insertBefore(pr, dv.nextSibling);
        ps.addEventListener('change', () => dv.classList.toggle('hidden', ps.value !== 'Efectivo'));
      }
    }

    const gd = $('gped-detalle');
    if (gd && !$('ger-monto-compra')) {
      const gc = document.createElement('input'); gc.id = 'ger-monto-compra'; gc.type = 'number'; gc.min = '0'; gc.step = '1000';
      gc.placeholder = '💵 ¿Cuánto paga el moto en tienda/restaurante? ($)'; gc.className = 'w-full border border-blue-200 bg-blue-50 rounded-xl p-3 text-xs font-bold';
      gd.parentNode.insertBefore(gc, gd.nextSibling);
    }

    [['cli','form-cliente-pedido','ped-direccion','btn-pedir-cli'],['ger','gview-nuevo','gped-direccion',null]].forEach(([k,fId,dId,bId]) => {
      const fm = $(fId), di = $(dId); if (!fm || !di || $(`${k}-mapa-gps`)) return;
      const wr = document.createElement('div'); wr.className = 'relative space-y-1'; di.parentNode.insertBefore(wr, di);
      const rw = document.createElement('div'); rw.className = 'flex gap-1.5'; di.className = 'flex-1 border rounded-xl p-3 text-sm bg-white'; di.placeholder = '🏁 Dirección entrega Villavicencio...'; rw.appendChild(di);
      const bg = document.createElement('button'); bg.type = 'button'; bg.className = 'bg-emerald-600 text-white font-bold px-3 rounded-xl text-xs whitespace-nowrap'; bg.textContent = '🏁 Mi GPS'; bg.onclick = () => gpsUsarActual(k,'dest');
      rw.appendChild(bg); wr.appendChild(rw);
      const sg = document.createElement('div'); sg.id = `${k}-sug-dest`; sg.className = 'hidden bg-white border rounded-2xl shadow-xl max-h-48 overflow-y-auto z-30 relative'; wr.appendChild(sg);
      const bx = document.createElement('div'); bx.innerHTML = mapaHtml(k); fm.insertBefore(bx, bId ? $(bId) : fm.querySelector('button[type="submit"]'));
      hookAC(k, 'orig', `${k}-gps-orig-txt`); hookAC(k, 'dest', dId);
      if (k === 'ger') $('gped-valor')?.addEventListener('input', e => e.target.dataset.me = '1');
    });

    const pg = $('panel-gerente');
    if (pg && !$('ger-card-ub')) {
      const cd = document.createElement('div'); cd.id = 'ger-card-ub'; cd.className = 'bg-white p-4 rounded-3xl border shadow-sm space-y-3 text-xs';
      cd.innerHTML = `<div class="flex justify-between items-center gap-2"><div><p class="font-black">📍 GPS Tienda (Villavicencio)</p><p id="ger-gps-estado" class="text-[11px] text-slate-500"></p></div><button type="button" onclick="gpsGuardarTienda()" class="bg-blue-600 text-white font-bold px-3 py-2 rounded-xl">📡 Mi GPS</button></div>
        <div class="bg-slate-50 border rounded-2xl p-3 space-y-2"><div class="flex justify-between"><span class="font-black">🤝 Acuerdo %</span><span id="ger-pct-moto-lbl" class="font-bold text-emerald-700">Moto: 80%</span></div><div class="flex gap-2 items-center"><label class="font-bold">Tu %:</label><input id="ger-pct-input" type="number" min="0" max="90" value="20" oninput="$('ger-pct-moto-lbl').textContent='Moto: '+(100-Math.min(90,Math.max(0,Number(this.value||0))))+'%'" class="w-20 border rounded-xl p-2 text-center font-black bg-white"><button type="button" onclick="gpsGuardarPorcentaje()" class="flex-1 bg-slate-900 text-white font-bold py-2 rounded-xl">💾 Guardar</button></div></div>
        <div id="ger-trial-b" class="bg-indigo-50 text-indigo-900 p-2.5 rounded-xl font-bold"></div>
        <div class="grid grid-cols-3 gap-1.5"><button type="button" onclick="gpsCompartirTiendaWA()" class="bg-green-50 text-green-700 font-bold py-2 rounded-xl">📲 WA</button><button type="button" onclick="sonarAlertaGerente()" class="bg-slate-100 font-bold py-2 rounded-xl">🔔 Tono</button><button type="button" onclick="gpsExportarCSV(empresaActual()?.id)" class="bg-emerald-50 text-emerald-700 font-bold py-2 rounded-xl">📊 CSV</button></div>`;
      pg.insertBefore(cd, pg.children[1]);
      const gn = document.createElement('div'); gn.id = 'ger-gan-pro'; gn.className = 'bg-gradient-to-br from-slate-900 to-emerald-950 text-white p-4 rounded-3xl space-y-2 text-xs'; pg.insertBefore(gn, cd.nextSibling);
      const ct = document.createElement('div'); ct.id = 'ger-corte-m'; ct.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs'; pg.insertBefore(ct, gn.nextSibling);
      const ab = document.createElement('div'); ab.id = 'ger-al-bases'; ab.className = 'hidden bg-red-50 border-2 border-red-300 p-4 rounded-3xl space-y-2 text-xs'; pg.insertBefore(ab, ct.nextSibling);

      const gvp = $('gview-pedidos'), cl = document.createElement('div'); cl.id = 'ger-cola-t'; cl.className = 'bg-white p-4 rounded-2xl border space-y-2 text-xs';
      const bq = document.createElement('input'); bq.id = 'ger-busq'; bq.type = 'text'; bq.placeholder = '🔎 Buscar pedido...'; bq.className = 'w-full border rounded-2xl px-3 py-2 text-xs bg-white'; bq.oninput = () => gpsFiltrarLista('ger-lista-pedidos', bq.value);
      gvp.insertBefore(bq, gvp.firstChild); gvp.insertBefore(cl, bq);

      const gvf = $('gview-flota');
      if (gvf && !$('ger-form-nm')) {
        const fm = document.createElement('form'); fm.id = 'ger-form-nm'; fm.onsubmit = gerCrearDomiciliario; fm.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs';
        fm.innerHTML = `<h4 class="font-black text-sm">➕ Contratar Domiciliario</h4><div class="grid grid-cols-2 gap-2"><input id="ger-nm-nombre" required placeholder="Nombre y Moto" class="border rounded-xl p-2"><input id="ger-nm-tel" type="tel" required placeholder="WhatsApp" class="border rounded-xl p-2"></div><input id="ger-nm-horario" required placeholder="Horario (8:00 AM - 6:00 PM)" class="w-full border rounded-xl p-2"><div class="grid grid-cols-2 gap-2"><input id="ger-nm-email" type="email" required placeholder="Correo" class="border rounded-xl p-2"><input id="ger-nm-pass" type="password" required minlength="6" placeholder="Contraseña" class="border rounded-xl p-2"></div><button type="submit" class="w-full bg-amber-500 font-black py-2.5 rounded-xl">Crear Domiciliario</button>`;
        gvf.insertBefore(fm, gvf.firstChild);
        const cf = document.createElement('div'); cf.id = 'ger-cli-frec'; cf.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs mt-3'; gvf.appendChild(cf);
      }
    }

    const pm = $('panel-moto');
    if (pm && !$('moto-tools')) {
      const bx = document.createElement('div'); bx.id = 'moto-tools'; bx.className = 'space-y-3';
      bx.innerHTML = `<div id="moto-hb-box" class="bg-white p-4 rounded-3xl border space-y-2 text-xs"></div><div id="moto-t-ban" class="bg-amber-50 border-2 border-amber-300 p-3 rounded-2xl text-xs font-bold"></div><div id="moto-c-dia" class="bg-white p-3.5 rounded-2xl border space-y-2 text-xs"></div><div id="moto-g-pro" class="bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-4 rounded-3xl space-y-2 text-xs"></div><div class="grid grid-cols-2 gap-2 text-xs"><button type="button" onclick="sonarAlertaDomiciliario()" class="bg-slate-900 text-amber-300 font-bold py-2.5 rounded-xl">🔊 Tono Largo</button><button type="button" id="btn-moto-wakelock" onclick="toggleWakeLockMoto()" class="bg-white border font-bold py-2.5 rounded-xl">🌙 Pantalla Normal</button></div>`;
      pm.insertBefore(bx, pm.children[1]);
    }
  }

  function initMaps() { inyectarWidgets(); mkMap('cli', 'cli-mapa-gps'); mkMap('ger', 'ger-mapa-gps'); }
  function precargarOrig(k, emp) { const s = gps[k]; if (emp?.gpsLat && emp?.gpsLng && !s.oLat) { s.oLat = emp.gpsLat; s.oLng = emp.gpsLng; const i = $(`${k}-gps-orig-txt`); if (i) i.value = emp.gpsDir || `Tienda: ${emp.nombre}`; drawMap(k, null); } }

  function renderAnuncio(cId) {
    const c = $(cId); if (!c) return;
    let b = c.querySelector('.g-anuncio-box');
    const txt = (state.config?.anuncioGlobal || '').trim(), ll = state.config?.recargoActivo ? `🌧️ Lluvia/Noche (+${formatoPesos(state.config.recargoMonto)})` : '';
    const msg = [ll, txt].filter(Boolean).join(' • ');
    if (!msg) { b?.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'g-anuncio-box bg-indigo-950 text-amber-300 px-4 py-2 rounded-2xl text-xs font-bold text-center'; c.insertBefore(b, c.firstChild); }
    b.textContent = `📢 ${msg}`;
  }

  function enriquecer(cId, modo) {
    const cont = $(cId); if (!cont) return;
    Array.from(cont.children).forEach(card => {
      const ped = state.pedidos.find(p => card.textContent.includes(p.codigo));
      if (!ped || card.querySelector('.gps-badge-info')) return;
      if (modo === 'moto_activo' || modo === 'moto_radar') {
        card.querySelectorAll('a[href*="wa.me"]').forEach(a => {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'bg-emerald-50 text-emerald-700 font-bold py-2.5 rounded-xl text-xs border border-emerald-200'; b.textContent = '💬 Chat en Vivo';
          b.onclick = () => { const i = $(`chat-inp-${ped.id}-moto`); i?.scrollIntoView({ behavior:'smooth', block:'center' }); i?.focus(); };
          a.replaceWith(b);
        });
      } else { card.querySelectorAll('a[href^="https://wa.me/"]').forEach(a => { const w = fmtWa(ped.clienteTelefono); if (w) a.href = `https://wa.me/${w}`; }); }

      const emp = state.empresas.find(e => e.id === ped.empresaId), d = desglose(ped, emp), verP = modo !== 'gerente';
      const uO = ped.origenLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.origenLat},${ped.origenLng}` : null;
      const uD = ped.destinoLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.destinoLat},${ped.destinoLng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ped.direccion+', Villavicencio')}`;

      let alC = '';
      if (d.comp > 0) {
        if (modo === 'moto_radar' || modo === 'moto_activo') {
          const mb = Number(currentUser?.baseEfectivo || 0);
          alC = mb < d.comp ? `<div class="bg-red-600 text-white p-2 rounded-xl font-black text-[11px] animate-pulse">🚨 ¡SIN BASE SUFICIENTE! Pagar ${formatoPesos(d.comp)}, tienes ${formatoPesos(mb)} (Faltan ${formatoPesos(d.comp-mb)})</div>` : `<div class="bg-blue-100 text-blue-900 p-2 rounded-xl font-bold text-[11px]">💵 Compra: ${formatoPesos(d.comp)} • ✅ Tu base alcanza</div>`;
        } else if (modo === 'gerente' && ped.estado === 'pendiente') {
          const c = colaTurnos(ped.empresaId), t1 = c.lib[0], ok = c.lib.filter(m => Number(m.baseEfectivo || 0) >= d.comp);
          alC = (t1 && Number(t1.baseEfectivo || 0) < d.comp) ? `<div class="bg-red-100 border border-red-300 text-red-900 p-2 rounded-xl font-bold text-[11px]">⚠️ ¡NO ALCANZA BASE DE ${escapeHtml(t1.nombre)}! Compra: ${formatoPesos(d.comp)} vs Base: ${formatoPesos(t1.baseEfectivo||0)}. ${ok.length ? '✅ Alcanza a: '+ok.map(x=>escapeHtml(x.nombre)).join(', ') : '🚨 Ningún moto tiene base.'}</div>` : `<div class="bg-blue-100 text-blue-900 p-2 rounded-xl font-bold text-[11px]">🛒 Compra: ${formatoPesos(d.comp)}</div>`;
        } else alC = `<div class="bg-blue-50 text-blue-900 p-2 rounded-xl font-bold text-[11px]">🛒 Compra: ${formatoPesos(d.comp)}</div>`;
      }

      let sp = '';
      if (modo === 'gerente') sp = `<div class="bg-white/90 border rounded-xl p-2 flex justify-between text-[11px]"><span>🏢 Gerente (${d.pct}%): <strong>${formatoPesos(d.comG)}</strong></span><span>🏍️ Moto (${100-d.pct}%): <strong class="text-emerald-700">${formatoPesos(d.ganM)}</strong></span></div>`;
      else if (modo === 'moto_activo' || modo === 'moto_radar') sp = `<div class="bg-white/90 border rounded-xl p-2 space-y-1 text-[11px]"><div class="flex justify-between"><span>🏍️ Tu parte (${100-d.pct}%): <strong class="text-emerald-700">${formatoPesos(d.ganM)}</strong></span><span>🏢 Gerente: <strong>${formatoPesos(d.comG)}</strong></span></div>${d.prop>0?`<div class="bg-amber-100 text-amber-950 font-black px-2 py-1 rounded-lg text-center">🎁 PROPINA 100% TUYA: +${formatoPesos(d.prop)}</div>`:''}</div>`;
      else if (modo === 'cliente' && d.prop > 0) sp = `<div class="bg-white/90 border rounded-xl p-2 text-[11px] flex justify-between"><span>🎁 Propina domiciliario:</span><strong class="text-emerald-700">+${formatoPesos(d.prop)}</strong></div>`;

      const totM = verP ? d.totCli : d.totSP;
      const exH = (d.ext > 0 || d.merc > 0 || (verP && d.prop > 0)) ? `<div class="bg-white/90 border border-emerald-200 rounded-xl p-2 space-y-0.5 text-[11px]"><div class="flex justify-between"><span>💵 Domicilio:</span><strong>${formatoPesos(d.tar)}</strong></div>${d.merc>0?`<div class="flex justify-between text-blue-800"><span>🛍️ Mercancía:</span><strong>${formatoPesos(d.merc)}</strong></div>`:''}${d.ext>0?`<div class="flex justify-between text-amber-800"><span>🧾 Pagado moto:</span><strong>+${formatoPesos(d.ext)}</strong></div>`:''}${verP&&d.prop>0?`<div class="flex justify-between text-emerald-700"><span>🎁 Propina:</span><strong>+${formatoPesos(d.prop)}</strong></div>`:''}<div class="flex justify-between text-sm font-black border-t pt-1"><span>💰 TOTAL:</span><span class="text-emerald-700">${formatoPesos(totM)}</span></div></div>` : '';

      let mf = '';
      if (modo === 'moto_activo') {
        const nm = escapeHtml(currentUser?.nombre||'Moto').replace(/'/g,'');
        mf = `<div class="bg-slate-900 text-slate-200 rounded-xl p-2 text-[10px] font-bold text-center">🔒 Teléfono privado • Solo Chat en Vivo</div><div class="flex gap-1 overflow-x-auto no-scrollbar">${['🏍️ Voy en camino','📍 Ya estoy afuera','🏢 En portería','⏳ Llego en 5 min'].map(t=>`<button type="button" onclick="gpsEnviarRapido('${ped.id}','moto','${nm}','${t}')" class="bg-white border font-bold px-2.5 py-1 rounded-full text-[10px] whitespace-nowrap">${t}</button>`).join('')}</div><div class="bg-amber-50 border-2 border-amber-300 rounded-xl p-2.5 space-y-2"><p class="text-[11px] font-black text-amber-900">⚠️ Si pagaste algo en recogida, regístralo aquí:</p><div class="grid grid-cols-2 gap-1.5"><input id="moto-gasto-${ped.id}" type="number" min="0" step="500" value="${d.ext||''}" placeholder="Pagado ($)" class="border rounded-lg p-2 text-xs bg-white font-bold"><input id="moto-nota-${ped.id}" type="text" value="${escapeHtml(ped.notaPagoDomiciliario||'')}" placeholder="Nota" class="border rounded-lg p-2 text-xs bg-white"></div><button type="button" onclick="gpsRegistrarPagoMoto('${ped.id}')" class="w-full bg-amber-500 text-slate-950 font-black py-2 rounded-lg text-[11px]">💾 Registrar Pago</button></div>`;
      }

      let gt = '';
      if (modo === 'gerente') {
        const c = colaTurnos(ped.empresaId), b1 = (ped.estado==='pendiente' && c.lib.length) ? `<button type="button" onclick="gpsAsignarSiguiente('${ped.id}')" class="flex-1 bg-blue-600 text-white font-black py-2 rounded-xl text-[11px]">⚡ Turno #1: ${escapeHtml(c.lib[0].nombre)}</button>` : '';
        gt = `<div class="flex gap-1.5">${b1}<button type="button" onclick="gpsCopiarTicket('${ped.id}')" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl text-[11px]">📋 Ticket</button></div>`;
      }
      const bGps = modo !== 'cliente' ? `<div class="grid grid-cols-2 gap-1.5">${uO?`<a href="${uO}" target="_blank" class="bg-blue-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">📍 GPS Recogida</a>`:'<span class="bg-slate-200 text-slate-600 font-bold py-2 rounded-lg text-center text-[11px]">📍 En Tienda</span>'}<a href="${uD}" target="_blank" class="bg-emerald-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">🏁 GPS Entrega</a></div>` : '';

      const b = document.createElement('div'); b.className = 'gps-badge-info mt-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-xs space-y-2';
      b.innerHTML = `<div class="flex justify-between items-center gap-1 flex-wrap"><span>🛣️ <strong>${ped.distanciaKm||0} km</strong> ${tBadge(ped)}</span><span class="font-black text-emerald-700">💵 ${formatoPesos(d.tar)}</span></div>${ped.origenTexto?`<p class="text-[11px] text-slate-600">📍 Recogida: ${escapeHtml(ped.origenTexto)}</p>`:''}${alC}${sp}${exH}${gt}${mf}${bGps}`;
      card.appendChild(b);
    });
  }

  // Sobrescrituras sobre index.html
  const oMS = window.mostrarSoloPantalla;
  window.mostrarSoloPantalla = id => { inyectarWidgets(); oMS(id); $('panel-cajero')?.classList.toggle('hidden', id !== 'panel-cajero'); };
  window.mostrarPanelPorRol = () => {
    if (!currentUser) return;
    const b = $('header-rol-badge');
    if (currentUser.rol === 'gerente') { b.textContent = 'Gerente'; mostrarSoloPantalla('panel-gerente'); }
    else if (currentUser.rol === 'moto') { b.textContent = 'Repartidor'; mostrarSoloPantalla('panel-moto'); }
    else if (currentUser.rol === 'cajero') { b.textContent = 'Cajero'; mostrarSoloPantalla('panel-cajero'); }
    else if (currentUser.rol === 'admin') { b.textContent = 'Cerebro Admin'; mostrarSoloPantalla('panel-admin'); }
    renderAll();
  };
  const oRA = window.renderAll;
  window.renderAll = () => { oRA(); if (!$('panel-cajero')?.classList.contains('hidden')) renderCajero(); };
  window.registrarGerente = e => { e.preventDefault(); toast('⛔ Solo el SuperAdmin crea empresas', 'error'); };

  const oEC = window.enviarPedidoCliente;
  window.enviarPedidoCliente = async e => {
    e.preventDefault();
    await withLock('pedCli', 'btn-pedir-cli', async () => {
      const nom = $('ped-cliente')?.value.trim(), tel = $('ped-telefono')?.value.trim();
      if (nom) safeSet('domisaas_cli_nom', nom); if (tel) safeSet('domisaas_cli_tel', tel);
      const s = gps.cli;
      if (!s.dLat) {
        const d = normDir($('ped-direccion')?.value || '');
        if (d.length >= 4) { try { const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${encodeURIComponent(d+', Villavicencio, Meta, Colombia')}`), a = await r.json(); if (a?.[0]) { s.dLat = Number(a[0].lat); s.dLng = Number(a[0].lon); await calcRuta('cli'); } } catch (er) {} }
      }
      if (!s.dLat) return toast('📍 Ubica tu entrega con "🏁 Mi GPS" o en el mapa', 'warning');
      if (s.srv !== 'tienda' && !s.oLat) return toast('📍 Marca el punto de recogida', 'warning');
      await oEC(e);
      if (!$('ped-direccion')?.value) { gpsLimpiarRuta('cli'); if (nom) $('ped-cliente').value = nom; if (tel) $('ped-telefono').value = tel; }
    });
  };

  const oCG = window.crearPedidoGerente;
  window.crearPedidoGerente = async e => { await oCG(e); if (!$('gped-direccion')?.value) gpsLimpiarRuta('ger'); };

  const oDbS = window.dbSet;
  window.dbSet = async (col, id, data) => {
    if (col === 'pedidos') {
      const esG = !$('panel-gerente').classList.contains('hidden'), k = esG ? 'ger' : 'cli', s = gps[k];
      const tf = redMil(s.tar || cfgTar().min), emp = state.empresas.find(e => e.id === data.empresaId);
      const mc = Math.max(0, Math.round(Number($(esG ? 'ger-monto-compra' : 'cli-monto-compra')?.value || 0)));
      if (!esG) {
        const tg = s.srv==='mandado' ? '[📦 Mandado] ' : (s.srv==='compra' ? '[🛍️ Compra] ' : '');
        const dv = (data.pago==='Efectivo' && s.dev) ? ` • Devueltas de ${s.dev}` : '';
        data.detalle = `${tg}${data.detalle}${dv}`; data.valor = tf; data.propina = Number(s.prop || 0);
      } else { if (!data.valor) data.valor = tf; data.propina = 0; }
      data.montoCompra = mc; data.origenLat = s.oLat; data.origenLng = s.oLng; data.origenTexto = $(`${k}-gps-orig-txt`)?.value.trim() || '';
      data.destinoLat = s.dLat; data.destinoLng = s.dLng; data.distanciaKm = s.km || 0; data.tarifaDomicilio = tf;
      data.pagoDomiciliario = 0; data.notaPagoDomiciliario = ''; data.totalCobroFinal = Number(data.valor || tf); data.pctGerente = getPct(emp);
    }
    return oDbS(col, id, data);
  };

  const oAM = window.aceptarPedidoMoto;
  window.aceptarPedidoMoto = async pId => {
    const p = state.pedidos.find(x => x.id === pId);
    if (p && Number(p.montoCompra||0) > 0 && Number(currentUser?.baseEfectivo||0) < Number(p.montoCompra)) {
      if (!confirm(`🚨 ¡NO ALCANZA TU BASE!\nPagar: ${formatoPesos(p.montoCompra)} | Base: ${formatoPesos(currentUser?.baseEfectivo||0)}.\n¿Aceptar igual?`)) return;
    }
    return oAM(pId);
  };

  const oAV = window.avanzarEstadoPedido;
  window.avanzarEstadoPedido = async (pId, est) => {
    if (est !== 'entregado') return oAV(pId, est);
    const p = state.pedidos.find(x => x.id === pId); if (!p) return;
    const d = desglose(p, state.empresas.find(e => e.id === p.empresaId));
    cierrePedId = pId; asegurarModalCierre();
    $('cierre-resumen-box').innerHTML = `
      <div class="bg-slate-900 text-white p-3.5 rounded-2xl text-center"><p class="text-[10px] text-emerald-300 font-bold uppercase">Total a cobrar al cliente</p><p class="text-2xl font-black">${formatoPesos(d.totCli)}</p>${d.prop>0?`<p class="text-[10px] text-amber-300">Incluye ${formatoPesos(d.prop)} propina tuya</p>`:''}</div>
      <div class="grid grid-cols-2 gap-1.5 text-center text-xs"><div class="bg-blue-50 border p-2 rounded-xl"><p class="text-[10px] font-bold text-blue-800">🏢 Pasar Gerente</p><p class="font-black">${formatoPesos(d.pasarG)}</p></div><div class="bg-emerald-50 border p-2 rounded-xl"><p class="text-[10px] font-bold text-emerald-800">🏍️ Te quedas</p><p class="font-black text-emerald-800">${formatoPesos(d.ganMP)}</p></div></div>
      ${d.ext===0?'<div class="bg-amber-50 border border-amber-300 text-amber-900 p-2 rounded-xl text-[11px] font-bold text-center">⚠️ Si pagaste algo en recogida, cancela y regístralo primero.</div>':''}`;
    $('cierre-pin-inp').value = ''; $('cierre-pin-err').classList.add('hidden'); $('modal-cierre-pin').classList.remove('hidden');
    setTimeout(() => $('cierre-pin-inp')?.focus(), 150);
  };

  const oTO = window.toggleOnlineMoto;
  window.toggleOnlineMoto = async () => {
    const on = currentUser && !currentUser.online; let b = null;
    if (on) { const hoy = new Date().toDateString(), rep = currentUser.baseReportadaAt && new Date(currentUser.baseReportadaAt).toDateString()===hoy, r = prompt('💵 ¿Con cuánta BASE en efectivo arrancas hoy? (0 si no tienes)', rep?String(currentUser.baseEfectivo||0):'0'); if (r===null) return; b = Math.max(0, Math.round(Number(r||0))); }
    await oTO();
    if (on && currentUser) await dbUpdate('usuarios', currentUser.id, { ultimoEntregaAt:Date.now(), baseEfectivo:b, sinBaseAlerta:b<=0, baseReportadaAt:Date.now() });
  };

  const oRC = window.renderCliente;
  window.renderCliente = () => {
    oRC(); inyectarWidgets(); renderAnuncio('panel-cliente');
    const emp = state.empresas.find(e => e.slug === currentTiendaSlug) || state.empresas[0];
    precargarOrig('cli', emp); enriquecer('lista-pedidos-cliente', 'cliente');
    setTimeout(() => gps.cli.map?.invalidateSize(), 200);
  };

  const oRG = window.renderGerente;
  window.renderGerente = () => {
    oRG(); inyectarWidgets(); renderAnuncio('panel-gerente');
    const emp = empresaActual(); if (!emp) return;
    const pct = getPct(emp), pi = $('ger-pct-input'), pl = $('ger-pct-moto-lbl');
    if (pi && document.activeElement !== pi) pi.value = pct; if (pl) pl.textContent = `Moto: ${100-pct}%`;
    if ($('ger-gps-estado')) $('ger-gps-estado').textContent = emp.gpsDir ? `📍 ${emp.gpsDir}` : (emp.gpsLat ? '✅ Guardado' : 'Sin GPS');
    const com = Number(state.config?.comisionPorPedido||1000), rest = com>0 ? Math.floor((emp.saldo||0)/com) : 50;
    if ($('ger-trial-b')) $('ger-trial-b').textContent = emp.enPrueba ? `🎁 Prueba: ${rest} de ${emp.pruebaTotal||50} domicilios` : `💳 Cupos: ${rest}`;

    const per = periodos(), entA = state.pedidos.filter(p => p.empresaId===emp.id && p.estado==='entregado');
    const sg = d => entA.filter(p=>p.createdAt>=d).reduce((a,p)=>a+desglose(p,emp).comG,0), cd = d => entA.filter(p=>p.createdAt>=d).length;
    if ($('ger-gan-pro')) $('ger-gan-pro').innerHTML = `<div class="flex justify-between"><div><p class="text-[10px] uppercase text-emerald-300 font-bold">💎 Tus Ganancias (${pct}%)</p><p class="text-[11px] text-slate-300">Por toda tu flota</p></div><span class="bg-white/10 px-2 py-0.5 rounded-xl text-[10px]">${entA.length} tot.</span></div><div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center"><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Hoy (${cd(per.hoy)})</p><p class="font-black text-emerald-400">${formatoPesos(sg(per.hoy))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Semana (${cd(per.sem)})</p><p class="font-black text-amber-300">${formatoPesos(sg(per.sem))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Quincena (${cd(per.qui)})</p><p class="font-black text-blue-300">${formatoPesos(sg(per.qui))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Mes (${cd(per.mes)})</p><p class="font-black">${formatoPesos(sg(per.mes))}</p></div></div>`;

    const fl = state.usuarios.filter(u => u.rol==='moto' && u.empresaId===emp.id && u.activo!==false), pm = {};
    entA.filter(p=>p.createdAt>=per.hoy).forEach(p => { const k = p.repartidorNombre||'Sin asignar', d = desglose(p, emp); if (!pm[k]) pm[k] = { c:0,pa:0,qu:0,dm:0,pr:0 }; pm[k].c++; pm[k].pa+=d.pasarG; pm[k].qu+=d.ganM; pm[k].dm+=d.tar; });
    fl.forEach(m => { if (m.basePrestadaGerente>0 && new Date(m.baseReportadaAt||0).getTime()>=per.hoy) { if (!pm[m.nombre]) pm[m.nombre]={c:0,pa:0,qu:0,dm:0,pr:0}; pm[m.nombre].pr=Number(m.basePrestadaGerente); } });
    const tp = Object.values(pm).reduce((a,v)=>a+v.pa+v.pr,0);
    if ($('ger-corte-m')) $('ger-corte-m').innerHTML = `<div class="flex justify-between items-center"><span class="font-black">💼 Corte Hoy</span><div class="flex gap-2 items-center"><strong class="text-emerald-700">${formatoPesos(tp)}</strong><button type="button" onclick="gpsCopiarCorte()" class="bg-slate-900 text-white text-[10px] font-bold px-2 py-1 rounded-lg">📋 Copiar</button></div></div>${Object.entries(pm).map(([n,v])=>`<div class="bg-slate-50 border p-2 rounded-2xl"><div class="flex justify-between font-bold"><span>🏍️ ${escapeHtml(n)} (${v.c})</span><span>Dom: ${formatoPesos(v.dm)}</span></div><div class="flex justify-between text-[11px]"><span class="text-emerald-700 font-black">🏢 Te pasa: ${formatoPesos(v.pa+v.pr)}${v.pr>0?` (+${formatoPesos(v.pr)} base)`:''}</span><span class="text-blue-700 font-bold">🏍️ Queda: ${formatoPesos(v.qu)}</span></div></div>`).join('')||'<p class="text-[11px] text-slate-400">Sin entregas hoy.</p>'}`;

    const sb = fl.filter(m => m.online && !m.soloSinCompra && (Number(m.baseEfectivo||0)<=0 || m.sinBaseAlerta)), ab = $('ger-al-bases');
    if (ab) {
      if (!sb.length) ab.classList.add('hidden');
      else { ab.classList.remove('hidden'); ab.innerHTML = `<p class="font-black text-red-800">🚨 Repartidores SIN BASE hoy:</p>` + sb.map(m=>`<div class="bg-white border border-red-200 rounded-2xl p-2 space-y-1.5"><div class="flex justify-between"><strong>🏍️ ${escapeHtml(m.nombre)}</strong><span class="text-red-600 font-bold">$0</span></div><div class="grid grid-cols-2 gap-1"><button type="button" onclick="gpsPrestarBaseGerente('${m.id}')" class="bg-emerald-600 text-white font-bold py-1.5 rounded-xl">💵 Prestar Base</button><button type="button" onclick="gpsMarcarSoloSinCompra('${m.id}')" class="bg-amber-500 font-bold py-1.5 rounded-xl">🏷️ Sin Compra</button></div></div>`).join(''); }
      if (prevSinB !== -1 && sb.length > prevSinB) sonarAlertaGerente(); prevSinB = sb.length;
    }

    document.querySelectorAll('#ger-lista-flota > div').forEach((card, i) => {
      const m = fl[i]; if (!m || card.querySelector('.gf-ex')) return;
      const b = document.createElement('div'); b.className = 'gf-ex w-full mt-2 pt-2 border-t text-[11px] space-y-1.5';
      const bn = Number(m.baseEfectivo||0);
      b.innerHTML = `<div class="flex justify-between"><span>🕒 ${escapeHtml(m.horarioEntrada||'Sin horario')}</span><span class="${bn>0?'text-emerald-700':'text-red-600'} font-black">💵 Base: ${formatoPesos(bn)}</span></div><div class="flex flex-wrap gap-1.5"><button type="button" onclick="gpsAsignarHorarioMoto('${m.id}')" class="bg-slate-900 text-white font-bold px-2 py-1 rounded-lg">🕒 Horario</button><button type="button" onclick="gpsPrestarBaseGerente('${m.id}')" class="bg-blue-600 text-white font-bold px-2 py-1 rounded-lg">💵 Base</button><button type="button" onclick="gpsMarcarSoloSinCompra('${m.id}')" class="bg-amber-100 font-bold px-2 py-1 rounded-lg">${m.soloSinCompra?'Normal':'🏷️ Sin compra'}</button></div>`;
      card.classList.add('flex-wrap'); card.appendChild(b);
    });

    const cd = $('ger-cli-frec');
    if (cd) {
      const cm = {}; state.pedidos.filter(p=>p.empresaId===emp.id).forEach(p => { const k = (p.clienteTelefono||p.clienteNombre||'').trim(); if (!k) return; if (!cm[k]) cm[k]={n:p.clienteNombre,t:p.clienteTelefono,d:p.direccion,c:0}; cm[k].c++; });
      const lc = Object.values(cm).slice(0,15);
      cd.innerHTML = `<h4 class="font-black text-sm">👥 Clientes (${lc.length})</h4>` + (lc.map(c=>`<div class="bg-slate-50 p-2 rounded-xl"><strong>${escapeHtml(c.n)}</strong> (${c.c})<p class="text-[10px] text-slate-500">📞 ${escapeHtml(c.t)} • ${escapeHtml(c.d)}</p></div>`).join('')||'<p class="text-slate-400">Vacío.</p>');
    }

    const cl = colaTurnos(emp.id);
    if ($('ger-cola-t')) $('ger-cola-t').innerHTML = `<div class="flex justify-between"><span class="font-black">🚦 Cola Turnos</span><span>${cl.lib.length} libres</span></div><div class="flex gap-1.5 overflow-x-auto no-scrollbar">${cl.lib.map((m,i)=>`<span class="px-2.5 py-1 rounded-xl font-bold whitespace-nowrap ${i===0?'bg-emerald-600 text-white':'bg-slate-100'}">${i===0?'🥇 #1:':`#${i+1}`} ${escapeHtml(m.nombre)} (${formatoPesos(m.baseEfectivo||0)})</span>`).join('')||'<span class="text-slate-400">Sin libres</span>'}${cl.ruta.map(m=>`<span class="px-2.5 py-1 rounded-xl font-bold whitespace-nowrap bg-blue-50 text-blue-700">🏍️ ${escapeHtml(m.nombre)}</span>`).join('')}</div>`;

    const pds = state.pedidos.filter(p => p.empresaId===emp.id && p.estado==='pendiente').length;
    if (prevPend !== -1 && pds > prevPend) sonarAlertaGerente(); prevPend = pds;
    precargarOrig('ger', emp); enriquecer('ger-lista-pedidos', 'gerente');
    const bq = $('ger-busq'); if (bq?.value) gpsFiltrarLista('ger-lista-pedidos', bq.value);
    setTimeout(() => gps.ger.map?.invalidateSize(), 200);
  };

  const oRM = window.renderMoto;
  window.renderMoto = () => {
    oRM(); inyectarWidgets(); renderAnuncio('panel-moto');
    const emp = empresaActual(), pct = getPct(emp), hb = $('moto-hb-box');
    if (hb) {
      const ba = Number(currentUser.baseEfectivo||0), pr = Number(currentUser.basePrestadaGerente||0), foc = document.activeElement?.id==='moto-base-input';
      hb.innerHTML = `<div class="flex justify-between"><span>🕒 Horario: <strong>${escapeHtml(currentUser.horarioEntrada||'Pendiente')}</strong></span>${currentUser.soloSinCompra?'<span class="bg-amber-100 px-2 rounded-full font-bold text-[10px]">🏷️ Sin compra</span>':''}</div><div class="flex gap-1.5 items-center pt-1 border-t"><label class="font-bold">💵 Base:</label><input id="moto-base-input" type="number" min="0" step="5000" value="${foc?document.activeElement.value:ba}" class="flex-1 border rounded-xl p-2 font-black bg-slate-50"><button type="button" onclick="gpsReportarBaseMoto()" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl">Guardar</button></div>${ba<=0&&!currentUser.soloSinCompra?'<p class="text-[11px] font-bold text-red-600">⚠️ Base $0 — Avisado al gerente</p>':''}${pr>0?`<p class="text-[11px] font-bold text-blue-700">💼 Base prestada: ${formatoPesos(pr)} (devolver al corte)</p>`:''}`;
    }
    const cl = colaTurnos(currentUser.empresaId), pos = cl.lib.findIndex(m=>m.id===currentUser.id);
    if ($('moto-t-ban')) $('moto-t-ban').textContent = pos===0 ? `🥇 ¡TURNO #1! (${100-pct}% tuyo / ${pct}% ger.)` : (pos>0 ? `🚦 Turno #${pos+1} de ${cl.lib.length} • Tu %: ${100-pct}%` : (currentUser.online ? `🏍️ En ruta • Tu %: ${100-pct}%` : '🔴 Conéctate'));

    const per = periodos(), me = state.pedidos.filter(p => p.repartidorId===currentUser.id && p.estado==='entregado'), eh = me.filter(p=>p.createdAt>=per.hoy);
    const paH = eh.reduce((a,p)=>a+desglose(p,emp).pasarG,0) + (new Date(currentUser.baseReportadaAt||0).getTime()>=per.hoy?Number(currentUser.basePrestadaGerente||0):0);
    const quH = eh.reduce((a,p)=>a+desglose(p,emp).ganMP,0), prH = eh.reduce((a,p)=>a+desglose(p,emp).prop,0);
    if ($('moto-c-dia')) $('moto-c-dia').innerHTML = `<div class="flex justify-between font-black"><span>💼 Corte Hoy (${eh.length})</span><span>${100-pct}%/${pct}%</span></div><div class="grid grid-cols-3 gap-2 text-center pt-1"><div class="bg-emerald-50 p-2 rounded-xl"><p class="text-[9px] font-bold">🏍️ TE QUEDAS</p><p class="font-black text-emerald-700">${formatoPesos(quH)}</p></div><div class="bg-blue-50 p-2 rounded-xl"><p class="text-[9px] font-bold">🏢 GERENTE</p><p class="font-black text-blue-700">${formatoPesos(paH)}</p></div><div class="bg-amber-50 p-2 rounded-xl"><p class="text-[9px] font-bold">🎁 PROPINAS</p><p class="font-black text-amber-700">${formatoPesos(prH)}</p></div></div>`;

    const sm = d => me.filter(p=>p.createdAt>=d).reduce((a,p)=>a+desglose(p,emp).ganMP,0);
    if ($('moto-g-pro')) $('moto-g-pro').innerHTML = `<p class="text-[10px] uppercase text-amber-300 font-bold">💰 Tus Ganancias (${100-pct}% + Propinas)</p><div class="grid grid-cols-3 gap-2 text-center"><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Semana</p><p class="font-black text-emerald-400">${formatoPesos(sm(per.sem))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Quincena</p><p class="font-black text-amber-300">${formatoPesos(sm(per.qui))}</p></div><div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Mes</p><p class="font-black">${formatoPesos(sm(per.mes))}</p></div></div>`;

    const rc = state.pedidos.filter(p=>p.empresaId===currentUser.empresaId && p.estado==='pendiente').length, mc = state.pedidos.filter(p=>p.repartidorId===currentUser.id && ['asignado','en_camino'].includes(p.estado)).length;
    if ((prevRad!==-1 && rc>prevRad) || (prevMios!==-1 && mc>prevMios)) sonarAlertaDomiciliario();
    prevRad = rc; prevMios = mc;
    enriquecer('moto-mis-pedidos', 'moto_activo'); enriquecer('moto-radar-pedidos', 'moto_radar');
  };

  window.renderCajero = () => {
    const pc = $('panel-cajero'); if (!pc || !currentUser) return;
    const mv = state.recargas.filter(r=>r.cajeroId===currentUser.id && r.tipo==='movimiento_cajero'), db = mv.filter(r=>!r.liquidada).reduce((a,r)=>a+Number(r.monto||0),0);
    const ap = new Set(state.recargas.filter(r=>r.recargaOrigenId).map(r=>r.recargaOrigenId)), sl = state.recargas.filter(r=>r.estado==='pendiente' && !ap.has(r.id));
    pc.innerHTML = `<div class="bg-slate-900 text-white p-5 rounded-3xl space-y-3"><div class="flex justify-between"><div><span class="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full font-bold">Cajero (Solo Sumar)</span><h2 class="text-xl font-black mt-1">👷 ${escapeHtml(currentUser.nombre)}</h2></div><div class="text-right"><p class="text-[10px] text-slate-400">Por entregar</p><p class="text-2xl font-black text-amber-400">${formatoPesos(db)}</p></div></div><div class="bg-white/10 p-3 rounded-2xl text-xs">🏦 Cuenta: <strong class="text-emerald-300">${escapeHtml(currentUser.cuentaBanco||'Sin asignar')}</strong></div></div>
      <div class="bg-white p-4 rounded-3xl border space-y-2 text-xs"><h3 class="font-black text-sm">📥 Solicitudes (${sl.length})</h3>${sl.map(r=>`<div class="bg-amber-50 border p-3 rounded-2xl flex justify-between items-center"><div><strong>${escapeHtml(r.empresaNombre)}</strong> • ${formatoPesos(r.monto)}<p class="text-[10px]">Ref: ${escapeHtml(r.referencia)}</p></div><button onclick="cajeroSumarSaldo('${r.empresaId}',${r.monto},'${r.id}')" class="bg-emerald-600 text-white font-bold px-3 py-2 rounded-xl">+ Sumar</button></div>`).join('')||'<p class="text-slate-400">Ninguna.</p>'}</div>
      <div class="bg-white p-4 rounded-3xl border space-y-2 text-xs"><h3 class="font-black text-sm">🏢 Empresas — Sumar</h3>${state.empresas.map(e=>`<div class="border rounded-2xl p-3 space-y-2"><div class="flex justify-between"><strong>${escapeHtml(e.nombre)}</strong><strong class="text-emerald-600">${formatoPesos(e.saldo)}</strong></div><div class="grid grid-cols-3 gap-1.5"><button onclick="cajeroSumarSaldo('${e.id}',20000)" class="bg-emerald-50 text-emerald-700 font-bold py-2 rounded-xl">+$20k</button><button onclick="cajeroSumarSaldo('${e.id}',50000)" class="bg-emerald-50 text-emerald-700 font-bold py-2 rounded-xl">+$50k</button><button onclick="cajeroSumarSaldo('${e.id}')" class="bg-slate-900 text-white font-bold py-2 rounded-xl">+ Otro</button></div></div>`).join('')}</div>
      <div class="bg-white p-4 rounded-3xl border space-y-2 text-xs"><h3 class="font-black text-sm">🧾 Movimientos (No eliminables)</h3>${mv.slice(0,15).map(m=>`<div class="flex justify-between bg-slate-50 p-2 rounded-xl"><div><strong>${escapeHtml(m.empresaNombre)}</strong> +${formatoPesos(m.monto)}<p class="text-[10px] text-slate-500">${escapeHtml(m.referencia)}</p></div><span class="text-[10px] font-bold">${m.liquidada?'✅ Liquidado':'⏳ Pendiente'}</span></div>`).join('')||'<p class="text-slate-400">Sin movimientos.</p>'}</div>`;
  };

  const oRA2 = window.renderAdmin;
  window.renderAdmin = () => {
    oRA2();
    const cfg = cfgTar(), mv = state.pedidos.filter(p=>p.estado==='entregado').reduce((a,p)=>a+Number(p.tarifaDomicilio||p.valor||0),0), pr = state.pedidos.filter(p=>p.estado==='entregado').reduce((a,p)=>a+Number(p.propina||0),0);
    const cjs = state.usuarios.filter(u=>u.rol==='cajero'), mcj = state.recargas.filter(r=>r.tipo==='movimiento_cajero');
    let eb = $('adm-pro-tools'); if (!eb) { eb = document.createElement('div'); eb.id = 'adm-pro-tools'; eb.className = 'space-y-4 text-xs'; $('panel-admin').insertBefore(eb, $('panel-admin').children[1]); }
    const cjH = cjs.map(c => { const p = mcj.filter(r=>r.cajeroId===c.id && !r.liquidada), db = p.reduce((a,r)=>a+Number(r.monto||0),0); return `<div class="bg-slate-50 border rounded-2xl p-3 space-y-2"><div class="flex justify-between"><div><strong>👷 ${escapeHtml(c.nombre)}</strong><p class="text-[10px]">🏦 ${escapeHtml(c.cuentaBanco||'')}</p></div><strong class="text-red-600">${formatoPesos(db)}</strong></div><div class="flex flex-wrap gap-1.5"><button onclick="admEditarCuentaCajero('${c.id}')" class="bg-white border px-2 py-1 rounded-lg font-bold">✏️ Cuenta</button><button onclick="admAsignarCuentaCobro('${escapeHtml(c.cuentaBanco||'')} (${escapeHtml(c.nombre)})')" class="bg-blue-600 text-white px-2 py-1 rounded-lg font-bold">📢 Cobrar Aquí</button><button onclick="admLiquidarCajero('${c.id}')" class="bg-emerald-600 text-white px-2 py-1 rounded-lg font-bold">✅ Liquidar (${p.length})</button><button onclick="adminToggleUsuario('${c.id}')" class="ml-auto bg-slate-900 text-white px-2 py-1 rounded-lg font-bold">${c.activo!==false?'Bloquear':'Activar'}</button></div></div>`; }).join('');

    eb.innerHTML = `<div class="bg-white p-4 rounded-3xl border space-y-3"><div class="flex flex-wrap justify-between gap-2"><div><p class="font-black text-sm">⚡ Control Villavicencio</p><p class="text-[11px]">Doms: <strong class="text-emerald-600">${formatoPesos(mv)}</strong> • 🎁 Propinas: <strong class="text-amber-600">${formatoPesos(pr)}</strong></p></div><div class="flex gap-1.5"><button onclick="admToggleRecargo()" class="px-3 py-2 rounded-xl font-bold ${cfg.rec>0?'bg-amber-500':'bg-slate-900 text-white'}">${cfg.rec>0?`🌧️ +${formatoPesos(cfg.rec)}`:'☀️ Normal'}</button><button onclick="gpsExportarCSV(null)" class="bg-emerald-600 text-white font-bold px-3 py-2 rounded-xl">📊 CSV</button></div></div><div class="grid grid-cols-3 gap-2 pt-2 border-t"><input id="adm-tar-min" type="number" value="${cfg.min}" class="border rounded-xl p-2 font-bold"><input id="adm-tar-km" type="number" value="${cfg.km}" class="border rounded-xl p-2 font-bold"><button onclick="admGuardarTarifas()" class="bg-indigo-600 text-white font-bold rounded-xl">💾 Tarifas</button></div><div class="flex gap-1.5"><input id="adm-anuncio-txt" value="${escapeHtml(state.config?.anuncioGlobal||'')}" placeholder="📢 Anuncio global..." class="flex-1 border rounded-xl px-3 py-2"><button onclick="admGuardarAnuncio()" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl">Enviar</button></div></div>
      <form onsubmit="admCrearEmpresa(event)" class="bg-white p-4 rounded-3xl border space-y-2"><p class="font-black text-sm">🏢 Crear Empresa + Gerente (+50 Prueba)</p><div class="grid grid-cols-2 gap-2"><input id="adm-ne-negocio" required placeholder="Empresa" class="border rounded-xl p-2"><input id="adm-ne-gerente" required placeholder="Gerente" class="border rounded-xl p-2"><input id="adm-ne-clave" required placeholder="Clave" class="border rounded-xl p-2 uppercase"><input id="adm-ne-email" type="email" required placeholder="Correo" class="border rounded-xl p-2"></div><div class="flex gap-2"><input id="adm-ne-pass" type="password" required minlength="6" placeholder="Contraseña" class="flex-1 border rounded-xl p-2"><button type="submit" class="bg-emerald-600 text-white font-bold px-4 py-2 rounded-xl">Crear</button></div></form>
      <div class="bg-white p-4 rounded-3xl border space-y-2"><p class="font-black text-sm">👷 Cajeros (${cjs.length}) • Cuenta hoy: ${escapeHtml(state.config?.datosBanco||'')}</p>${cjH||'<p class="text-slate-400">Sin cajeros.</p>'}<form onsubmit="admCrearCajero(event)" class="pt-2 border-t grid grid-cols-2 gap-2"><input id="adm-nc-nombre" required placeholder="Nombre Cajero" class="border rounded-xl p-2"><input id="adm-nc-cuenta" required placeholder="Cuenta asignada" class="border rounded-xl p-2"><input id="adm-nc-email" type="email" required placeholder="Correo" class="border rounded-xl p-2"><input id="adm-nc-pass" type="password" required minlength="6" placeholder="Contraseña" class="border rounded-xl p-2"><button type="submit" class="col-span-2 bg-indigo-600 text-white font-bold py-2 rounded-xl">Registrar Cajero</button></form></div>`;

    document.querySelectorAll('#aview-empresas > div').forEach((card, i) => {
      const emp = state.empresas[i]; if (!emp || card.querySelector('.adm-ee')) return;
      const c = Number(state.config?.comisionPorPedido||1000), rs = c>0 ? Math.floor((emp.saldo||0)/c) : 50;
      const b = document.createElement('div'); b.className = 'adm-ee flex flex-wrap gap-1.5 pt-2 border-t text-[11px]';
      b.innerHTML = `<span class="bg-indigo-50 text-indigo-800 font-bold px-2 py-1 rounded-lg">🎁 ${rs} • Ger ${getPct(emp)}%</span><button onclick="admDarPrueba50('${emp.id}')" class="bg-indigo-600 text-white font-bold px-2 py-1 rounded-lg">+50 Prueba</button><button onclick="admRecargaCustom('${emp.id}')" class="bg-blue-600 text-white font-bold px-2 py-1 rounded-lg">💵 Exacta</button><button onclick="abrirPortalCliente('${escapeHtml(emp.slug)}')" class="bg-slate-100 font-bold px-2 py-1 rounded-lg">👁️ Ver</button>`;
      card.appendChild(b);
    });
    document.querySelectorAll('#aview-usuarios > div').forEach((card, i) => {
      const u = state.usuarios[i]; if (!u || card.querySelector('.adm-ui')) return;
      if (u.rol==='moto') { const p = document.createElement('p'); p.className='adm-ui text-[10px] text-slate-500'; p.textContent=`🕒 ${u.horarioEntrada||'Sin horario'} • 💵 ${formatoPesos(u.baseEfectivo||0)}`; card.children[0]?.appendChild(p); }
      else if (u.rol==='cajero') { const p = document.createElement('p'); p.className='adm-ui text-[10px] text-indigo-600'; p.textContent=`🏦 ${u.cuentaBanco||''}`; card.children[0]?.appendChild(p); }
    });
    document.querySelectorAll('#aview-pedidos > div').forEach((card, i) => {
      const p = state.pedidos[i]; if (!p) return;
      if ((p.propina>0 || p.montoCompra>0) && !card.querySelector('.adm-pt')) { const t = document.createElement('p'); t.className='adm-pt text-[10px] font-bold text-emerald-700'; t.textContent=`${p.montoCompra>0?`🛒 ${formatoPesos(p.montoCompra)} `:''}${p.propina>0?`🎁 Propina: ${formatoPesos(p.propina)}`:''}`; card.children[0]?.appendChild(t); }
      if (!card.querySelector('.adm-cp') && ['pendiente','asignado'].includes(p.estado)) { const b = document.createElement('button'); b.className='adm-cp ml-2 text-[10px] bg-red-50 text-red-600 font-bold px-2 py-1 rounded-lg'; b.textContent='Cancelar'; b.onclick=()=>cancelarPedido(p.id); card.appendChild(b); }
    });
  };

  setInterval(() => {
    if (!currentUser) return;
    if (currentUser.rol==='gerente' && state.pedidos.some(p=>p.empresaId===currentUser.empresaId && p.estado==='pendiente')) sonarAlertaGerente();
    if (!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement?.tagName)) renderAll();
  }, 30000);

  const oTG = window.cambiarTabGerente;
  window.cambiarTabGerente = t => { oTG(t); if (t==='nuevo') setTimeout(() => { mkMap('ger','ger-mapa-gps'); gps.ger.map?.invalidateSize(); }, 150); };
  window.addEventListener('DOMContentLoaded', () => setTimeout(initMaps, 400));
})();