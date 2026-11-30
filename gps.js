(function () {
  const V_LAT = 4.1420, V_LNG = -73.6350;
  const $ = id => document.getElementById(id);
  const locks = {};
  let audioCtx = null, sTimers = {};

  function limpiarInicioYPins() {
    ['tab-reg-gerente', 'tab-reg-moto',
      'form-reg-gerente', 'form-reg-moto'].forEach(id => $(id)?.remove());
    const tl = $('tab-login');
    if (tl?.parentNode) {
      tl.parentNode.className = 'grid grid-cols-1 border-b text-xs font-bold bg-slate-50';
    }
    $('form-login')?.classList.remove('hidden');
    const rIn = $('rastrear-codigo-input');
    if (rIn) {
      rIn.placeholder = '📱 Tu # de teléfono para ver pedidos';
      rIn.type = 'tel'; rIn.classList.remove('uppercase');
    }
    const cIn = $('cli-buscar-codigo');
    if (cIn) {
      cIn.placeholder = '📱 Ver mis pedidos con mi # de teléfono';
      cIn.type = 'tel'; cIn.classList.remove('uppercase');
    }
  }
  limpiarInicioYPins();

  window.registrarGerente = e => {
    e?.preventDefault?.();
    toast('⛔ Solo el SuperAdmin crea empresas', 'error');
  };
  window.registrarRepartidor = e => {
    e?.preventDefault?.();
    toast('⛔ Solo tu Gerente te registra en su flota', 'error');
  };

  const origToast = window.toast;
  window.toast = (msg, tipo) => {
    const clean = String(msg || '')
      .replace(/Tu PIN de entrega es \d+/gi, '¡Ya puedes seguirlo en vivo!');
    return origToast(clean, tipo);
  };

  async function withLock(k, btnId, fn) {
    if (locks[k]) return;
    locks[k] = true;
    const b = btnId ? $(btnId) : null, ot = b ? b.textContent : '';
    if (b) { b.disabled = true; b.textContent = '⏳ Guardando...'; }
    try { return await fn(); }
    finally {
      locks[k] = false;
      if (b) {
        b.disabled = false;
        if (b.textContent === '⏳ Guardando...') b.textContent = ot;
      }
    }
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
  function redMil(v, mb) {
    return Math.max(mb || cfgTar().min, Math.round(v / 1000) * 1000);
  }
  function getPct(emp, ped) {
    if (ped && typeof ped.pctGerente === 'number') return ped.pctGerente;
    if (emp && typeof emp.porcentajeGerente === 'number') {
      return emp.porcentajeGerente;
    }
    return 20;
  }
  function desglose(p, emp) {
    const tar = redMil(Number(p.tarifaDomicilio || cfgTar().min));
    const ext = Number(p.pagoDomiciliario || 0);
    const prop = Math.max(0, Number(p.propina || 0));
    const comp = Math.max(0, Number(p.montoCompra || 0));
    const totSP = Number(p.totalCobroFinal || p.valor || tar);
    const merc = Math.max(0, totSP - tar - ext);
    const pct = getPct(emp, p), comG = Math.round(tar * (pct / 100));
    const ganM = tar - comG;
    return {
      tar, ext, comp, merc, prop, totSP, pct, comG, ganM,
      ganMP: ganM + prop, pasarG: comG + merc, totCli: totSP + prop
    };
  }
  function periodos() {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth();
    const d = n.getDate(), dw = n.getDay() === 0 ? 7 : n.getDay();
    return {
      hoy: new Date(y, m, d).getTime(),
      sem: new Date(y, m, d - (dw - 1)).getTime(),
      qui: new Date(y, m, d <= 15 ? 1 : 16).getTime(),
      mes: new Date(y, m, 1).getTime()
    };
  }

  function getAC() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }
  const ulk = () => { try { getAC(); } catch (e) {} };
  document.addEventListener('touchstart', ulk, { once: true });
  document.addEventListener('click', ulk, { once: true });

  window.sonarAlertaDomiciliario = () => {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try { navigator.vibrate?.([450, 150, 450, 150, 700]); } catch (e) {}
    try {
      const ctx = getAC(), t = ctx.currentTime;
      [880, 1175, 880, 1175, 1397, 1175, 1397, 1568].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t + i * 0.3);
        g.gain.setValueAtTime(0.35, t + i * 0.3);
        g.gain.exponentialRampToValueAtTime(0.01, t + i * 0.3 + 0.28);
        o.connect(g); g.connect(ctx.destination);
        o.start(t + i * 0.3); o.stop(t + i * 0.3 + 0.29);
      });
    } catch (e) {}
  };
  window.sonarAlertaGerente = () => {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try { navigator.vibrate?.([250, 120, 250]); } catch (e) {}
    try {
      const ctx = getAC(), t = ctx.currentTime;
      [1046, 1318, 1046, 1318].forEach((f, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(f, t + i * 0.28);
        g.gain.setValueAtTime(0.45, t + i * 0.28);
        g.gain.exponentialRampToValueAtTime(0.005, t + i * 0.28 + 0.26);
        o.connect(g); g.connect(ctx.destination);
        o.start(t + i * 0.28); o.stop(t + i * 0.28 + 0.27);
      });
    } catch (e) {}
  };
  window.reproducirSonido = (f = 880) => {
    if (typeof audioEnabled !== 'undefined' && !audioEnabled) return;
    try {
      const ctx = getAC(), o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(f, ctx.currentTime);
      g.gain.setValueAtTime(0.18, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.3);
    } catch (e) {}
  };

 const LUGARES = [
    { n: 'C.C. Viva', lat: 4.1260, lng: -73.6373,
      d: 'C.C. Viva Villavicencio, Cl. 7 #45-185' },
    { n: 'Unicentro', lat: 4.1419, lng: -73.6339,
      d: 'C.C. Unicentro, Av. 40 #26C-10, Villavicencio' },
    { n: 'C.C. Único', lat: 4.1287, lng: -73.6245,
      d: 'C.C. Único Outlet, Cra. 22 #8C-67, Villavicencio' },
    { n: 'Centro', lat: 4.1528, lng: -73.6371,
      d: 'Centro, Villavicencio, Meta' }
  ];
  if (!window.L) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.appendChild(css);
    const js = document.createElement('script');
    js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    js.onload = () => { window._dpInitMaps?.(); };
    document.head.appendChild(js);
  }
  const mkCtx = () => ({
    oLat: null, oLng: null, dLat: null, dLng: null, km: 0, min: 0,
    tar: 8000, prop: 0, mode: 'dest', srv: 'tienda', dev: '',
    map: null, mO: null, mD: null, rL: null
  });
  const gps = { cli: mkCtx(), ger: mkCtx() };

  function normDir(t) {
    return t.replace(/[#°º]/g, ' ').replace(/\b(no|num|nro)\.?\s*/gi, ' ')
      .replace(/\b(cra|kr|krr|cr)\.?\b/gi, 'Carrera')
      .replace(/\b(cl|cll)\.?\b/gi, 'Calle')
      .replace(/\b(av|avda)\.?\b/gi, 'Avenida')
      .replace(/\b(dg|diag)\.?\b/gi, 'Diagonal')
      .replace(/\b(tv|transv)\.?\b/gi, 'Transversal')
      .replace(/\s+/g, ' ').trim();
  }
  function fmtPh(f) {
    const p = f.properties || {};
    const cl = [p.street, p.housenumber].filter(Boolean).join(' # ');
    const tit = p.name && p.name !== p.street
      ? p.name : (cl || p.district || p.city || 'Villavicencio');
    const sub = [...new Set([cl && p.name ? cl : '',
      p.district || p.suburb, p.city || p.town || 'Villavicencio']
      .filter(Boolean))];
    return {
      tit, sub: sub.join(', '),
      full: [tit, ...sub].filter(Boolean).join(', '),
      lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0]
    };
  }
  async function revGeo(lat, lng) {
    try {
      const r = await fetch(`https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}`);
      const d = await r.json();
      if (d.features?.[0]) {
        const x = fmtPh(d.features[0]).full; if (x) return x;
      }
    } catch (e) {}
    try {
      const u = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`;
      const r = await fetch(u), d = await r.json();
      if (d.display_name) return d.display_name.split(',').slice(0, 3).join(',').trim();
    } catch (e) {}
    return `Villavicencio (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
  }
  function hav(a, b, c, d) {
    const R = 6371, r = x => x * Math.PI / 180;
    const x = Math.sin(r(c - a) / 2) ** 2 +
      Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }
  function updBtnCli() {
    const s = gps.cli, b = $('btn-pedir-cli'), l = $('cli-tarifa-fija-lbl');
    const tot = s.tar + (s.prop || 0);
    if (l) {
      l.textContent = s.prop > 0
        ? `${formatoPesos(s.tar)} + ${formatoPesos(s.prop)} prop.`
        : formatoPesos(s.tar);
    }
    if (b) {
      b.textContent = s.dLat
        ? `🚀 Confirmar Domicilio • ${formatoPesos(tot)} COP`
        : '🚀 Solicitar Domicilio Ahora';
    }
  }
  async function calcRuta(k) {
    const s = gps[k], cfg = cfgTar(), out = $(`${k}-gps-resumen`);
    drawMap(k, null);
    if (!s.oLat || !s.dLat) {
      if (out) {
        out.innerHTML = `<div class="flex justify-between text-slate-500">` +
          `<span>📍 Marca recogida y entrega</span>` +
          `<strong>Mín. ${formatoPesos(cfg.min + cfg.rec)}</strong></div>`;
      }
      if (k === 'cli') updBtnCli();
      return;
    }
    let km = hav(s.oLat, s.oLng, s.dLat, s.dLng) * 1.25;
    let min = Math.max(5, Math.round(km * 3)), geo = null;
    try {
      const ct = new AbortController(); setTimeout(() => ct.abort(), 4500);
      const u = `https://router.project-osrm.org/route/v1/driving/` +
        `${s.oLng},${s.oLat};${s.dLng},${s.dLat}?overview=full&geometries=geojson`;
      const res = await fetch(u, { signal: ct.signal }), d = await res.json();
      if (d.routes?.[0]) {
        km = d.routes[0].distance / 1000;
        min = Math.max(4, Math.round(d.routes[0].duration / 60));
        geo = d.routes[0].geometry;
      }
    } catch (e) {}
    s.km = Math.max(0.1, Number(km.toFixed(2))); s.min = min;
    s.tar = redMil(s.km * cfg.km, cfg.min) + cfg.rec;
    const fu = hav(s.dLat, s.dLng, V_LAT, V_LNG) > 16 ||
      hav(s.oLat, s.oLng, V_LAT, V_LNG) > 16;
    if (out) {
      out.innerHTML = `<div class="flex justify-between items-center">` +
        `<div><p class="text-[11px] font-bold text-slate-500">VILLAVICENCIO</p>` +
        `<p class="text-sm font-black">🛣️ ${s.km} km ` +
        `<span class="text-xs font-normal text-slate-500">• ~${s.min}m</span></p></div>` +
        `<div class="text-right"><p class="text-[10px] font-bold text-emerald-700">TARIFA</p>` +
        `<p class="text-lg font-black text-emerald-600">${formatoPesos(s.tar)}</p></div></div>` +
        `<p class="text-[10px] text-slate-500 mt-1 border-t pt-1">Mín. ${formatoPesos(cfg.min)} • ` +
        `${formatoPesos(cfg.km)}/km ${cfg.rec > 0 ? `• ⚡ +${formatoPesos(cfg.rec)}` : ''}</p>` +
        `${fu ? '<p class="text-[10px] font-bold text-amber-700 mt-1">⚠️ Fuera de casco urbano.</p>' : ''}`;
    }
    if (k === 'cli') updBtnCli();
    else { const vg = $('gped-valor'); if (vg && !vg.dataset.me) vg.value = s.tar; }
    drawMap(k, geo);
  }
  function pinIc(t, bg) {
    const html = `<div style="background:${bg};color:#fff;font-weight:800;font-size:11px;` +
      `padding:4px 9px;border-radius:999px;border:2px solid #fff;` +
      `box-shadow:0 3px 8px rgba(0,0,0,.35);white-space:nowrap;` +
      `transform:translate(-50%,-50%)">${t}</div>`;
    return L.divIcon({ className: '', html, iconSize: [0, 0] });
  }
  function drawMap(k, geo) {
    const s = gps[k]; if (!window.L || !s.map) return;
    if (s.mO) s.map.removeLayer(s.mO);
    if (s.mD) s.map.removeLayer(s.mD);
    if (s.rL) s.map.removeLayer(s.rL);
    const b = [];
    if (s.oLat && s.oLng) {
      s.mO = L.marker([s.oLat, s.oLng], { draggable: true, icon: pinIc('📍 Recogida', '#2563eb') }).addTo(s.map);
      s.mO.on('dragend', async ev => {
        const ll = ev.target.getLatLng(); s.oLat = ll.lat; s.oLng = ll.lng;
        const i = $(`${k}-gps-orig-txt`); if (i) i.value = await revGeo(ll.lat, ll.lng);
        calcRuta(k);
      });
      b.push([s.oLat, s.oLng]);
    }
    if (s.dLat && s.dLng) {
      s.mD = L.marker([s.dLat, s.dLng], { draggable: true, icon: pinIc('🏁 Entrega', '#059669') }).addTo(s.map);
      s.mD.on('dragend', async ev => {
        const ll = ev.target.getLatLng(); s.dLat = ll.lat; s.dLng = ll.lng;
        const i = $(k === 'cli' ? 'ped-direccion' : 'gped-direccion');
        if (i) i.value = await revGeo(ll.lat, ll.lng);
        calcRuta(k);
      });
      b.push([s.dLat, s.dLng]);
    }
    if (geo) s.rL = L.geoJSON(geo, { style: { color: '#10b981', weight: 5, opacity: 0.9 } }).addTo(s.map);
    else if (b.length === 2) s.rL = L.polyline(b, { color: '#10b981', weight: 4, dashArray: '6,6' }).addTo(s.map);
    if (b.length === 2) s.map.fitBounds(b, { padding: [38, 38] });
    else if (b.length === 1) s.map.setView(b[0], 16);
  }
  function mkMap(k, id) {
    if (!window.L || gps[k].map || !$(id)) return;
    const map = L.map(id).setView([V_LAT, V_LNG], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OSM' }).addTo(map);
    map.on('click', async ev => {
      const s = gps[k], { lat, lng } = ev.latlng, txt = await revGeo(lat, lng);
      if (s.mode === 'orig') {
        s.oLat = lat; s.oLng = lng;
        const i = $(`${k}-gps-orig-txt`); if (i) i.value = txt; toast('📍 Recogida ubicada', 'info');
      } else {
        s.dLat = lat; s.dLng = lng;
        const i = $(k === 'cli' ? 'ped-direccion' : 'gped-direccion');
        if (i) i.value = txt; toast('🏁 Entrega ubicada', 'info');
      }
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
          const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=${V_LAT}&lon=${V_LNG}`;
          const r = await fetch(u), d = await r.json();
          const fs = (d.features || []).filter(f => !f.properties?.countrycode || f.properties.countrycode.toUpperCase() === 'CO');
          let h = fs.map(f => {
            const i = fmtPh(f), sf = escapeHtml(i.full).replace(/'/g, '');
            return `<button type="button" onclick="gpsElegirSugerencia('${k}','${tipo}',${i.lat},${i.lng},'${sf}')" ` +
              `class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-xs">` +
              `<div class="font-bold">📍 ${escapeHtml(i.tit)}</div>` +
              `<div class="text-[10px] text-slate-500">${escapeHtml(i.sub)}</div></button>`;
          }).join('');
          h += `<button type="button" onclick="gpsBuscarExacto('${k}','${tipo}')" ` +
            `class="w-full text-left px-3 py-2 bg-slate-50 text-blue-700 font-bold text-[11px]">` +
            `🔍 Búsqueda exacta en Villavicencio</button>`;
          box.innerHTML = h; box.classList.remove('hidden');
        } catch (e) {}
      }, 320);
    });
    document.addEventListener('click', ev => { if (!box.contains(ev.target) && ev.target !== inp) box.classList.add('hidden'); });
  }
  function buscarPorTel(telRaw) {
    const clean = String(telRaw || '').replace(/\D/g, '');
    if (clean.length < 7) return [];
    const ult = clean.slice(-10);
    const enc = state.pedidos.filter(p => String(p.clienteTelefono || '').replace(/\D/g, '').endsWith(ult));
    if (enc.length) {
      let ids = JSON.parse(safeGet('domisaas_prod_pedidos') || '[]');
      enc.forEach(p => { if (!ids.includes(p.id)) ids.unshift(p.id); });
      safeSet('domisaas_prod_pedidos', JSON.stringify(ids.slice(0, 30)));
    }
    return enc;
  }

  window.gpsLimpiarRuta = k => {
    const s = gps[k], c = cfgTar(); s.dLat = null; s.dLng = null; s.km = 0;
    s.min = 0; s.tar = c.min + c.rec; s.prop = 0; s.dev = '';
    if (k === 'cli') {
      const dv = document.querySelector('#cli-box-devuelta select'), mc = $('cli-monto-compra');
      if (dv) dv.value = ''; if (mc) mc.value = ''; gpsSetPropina(0);
    } else {
      const v = $('gped-valor'), mc = $('ger-monto-compra');
      if (v) delete v.dataset.me; if (mc) mc.value = '';
    }
    calcRuta(k);
  };
  window.gpsSetPropina = m => {
    if (m === 'custom') {
      const i = prompt('¿Propina para el domiciliario? ($)', '4000'); if (i === null) return;
      m = Math.max(0, Math.round(Number(i) / 500) * 500);
    }
    gps.cli.prop = Math.max(0, Number(m || 0));
    const on = 'py-1.5 px-2 rounded-xl text-[11px] font-black bg-emerald-600 text-white shadow-sm';
    const off = 'py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white border border-emerald-200 text-emerald-800';
    [0, 2000, 3000, 5000].forEach(v => { const b = $(`cli-prop-${v}`); if (b) b.className = gps.cli.prop === v ? on : off; });
    const bc = $('cli-prop-custom');
    if (bc) {
      const o = ![0, 2000, 3000, 5000].includes(gps.cli.prop);
      bc.className = o ? on : off; bc.textContent = o ? formatoPesos(gps.cli.prop) : 'Otro $';
    }
    updBtnCli();
  };
  window.gpsUsarActual = (k, tipo) => {
    if (!navigator.geolocation) return toast('Sin GPS', 'error');
    toast('Buscando ubicación...', 'info');
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude, txt = await revGeo(lat, lng), s = gps[k];
      if (tipo === 'orig') { s.oLat = lat; s.oLng = lng; $(`${k}-gps-orig-txt`).value = txt; toast('📍 Recogida capturada', 'success'); }
      else { s.dLat = lat; s.dLng = lng; $(k === 'cli' ? 'ped-direccion' : 'gped-direccion').value = txt; toast('🏁 Entrega capturada', 'success'); }
      calcRuta(k);
    }, () => toast('Activa GPS o toca el mapa', 'error'), { enableHighAccuracy: true, timeout: 9000 });
  };
  window.gpsElegirSugerencia = (k, tipo, lat, lng, txt) => {
    const s = gps[k];
    if (tipo === 'orig') { s.oLat = lat; s.oLng = lng; $(`${k}-gps-orig-txt`).value = txt; }
    else { s.dLat = lat; s.dLng = lng; $(k === 'cli' ? 'ped-direccion' : 'gped-direccion').value = txt; }
    $(`${k}-sug-${tipo}`).classList.add('hidden'); calcRuta(k);
  };
  window.gpsQuickLugar = async (k, idx) => {
    const s = gps[k], tipo = s.mode === 'orig' ? 'orig' : 'dest';
    if (typeof idx === 'number') { const l = LUGARES[idx]; gpsElegirSugerencia(k, tipo, l.lat, l.lng, l.d); return toast(`Ubicado: ${l.n}`, 'success'); }
    toast(`Buscando ${idx}...`, 'info');
    try {
      const u = `https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${encodeURIComponent(idx + ', Villavicencio, Meta, Colombia')}`;
      const r = await fetch(u), a = await r.json();
      if (a?.[0]) { gpsElegirSugerencia(k, tipo, Number(a[0].lat), Number(a[0].lon), `${idx}, Villavicencio`); toast(`Ubicado: ${idx}`, 'success'); }
    } catch (e) {}
  };
  window.gpsBuscarExacto = async (k, tipo) => {
    const id = tipo === 'orig' ? `${k}-gps-orig-txt` : (k === 'cli' ? 'ped-direccion' : 'gped-direccion');
    let q = normDir($(id)?.value || ''); if (q.length < 3) return toast('Mínimo 3 letras', 'warning');
    if (!q.toLowerCase().includes('villavicencio')) q += ', Villavicencio, Meta, Colombia';
    const box = $(`${k}-sug-${tipo}`); box.innerHTML = '<div class="p-2 text-[11px] text-slate-400">Buscando...</div>'; box.classList.remove('hidden');
    try {
      const u = `https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=5&q=${encodeURIComponent(q)}`;
      const r = await fetch(u), a = await r.json();
      if (!a.length) { box.innerHTML = '<div class="p-2 text-[11px] text-amber-700">No hallado. Toca el mapa.</div>'; return; }
      box.innerHTML = a.map(it => {
        const n = it.display_name.split(',').slice(0, 3).join(', '), sf = escapeHtml(n).replace(/'/g, '');
        return `<button type="button" onclick="gpsElegirSugerencia('${k}','${tipo}',${it.lat},${it.lon},'${sf}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-[11px]">📍 <strong>${escapeHtml(n)}</strong></button>`;
      }).join('');
    } catch (e) { box.classList.add('hidden'); }
  };
  window.gpsSetModo = (k, m) => { gps[k].mode = m; toast(m === 'orig' ? 'Toca mapa 📍 Recogida' : 'Toca mapa 🏁 Entrega', 'info'); };
  window.gpsSetServicio = t => {
    gps.cli.srv = t;
    ['tienda', 'mandado', 'compra'].forEach(x => {
      const b = $(`cli-srv-${x}`);
      if (b) b.className = x === t ? 'py-2.5 px-2 rounded-xl text-[11px] font-black bg-slate-900 text-white' : 'py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600';
    });
    const d = $('ped-detalle');
    if (d) d.placeholder = t === 'tienda' ? '¿Qué deseas pedir?' : (t === 'mandado' ? '¿Qué paquete envías?' : '¿Qué compramos por ti?');
    if (t !== 'tienda') gpsSetModo('cli', 'orig');
  };
  window.gpsAddNota = t => { const d = $('ped-detalle'); if (d && !d.value.includes(t)) d.value = d.value.trim() ? `${d.value.trim()} • ${t}` : t; };
  window.gpsSetDevuelta = v => { gps.cli.dev = v; toast(v ? `Devueltas de ${v}` : 'Pago exacto', 'info'); };

  window.rastrearPorCodigo = () => {
    const v = $('rastrear-codigo-input')?.value.trim() || '';
    if (!v) return toast('Ingresa tu número de teléfono', 'warning');
    const enc = buscarPorTel(v);
    if (!enc.length) return toast('No hay pedidos con ese número todavía', 'error');
    const emp = state.empresas.find(e => e.id === enc[0].empresaId);
    abrirPortalCliente(emp ? emp.slug : null); toast(`✅ ${enc.length} pedido(s)`, 'success');
  };
  window.buscarPedidoCliente = () => {
    const v = $('cli-buscar-codigo')?.value.trim() || '';
    if (!v) return toast('Ingresa tu teléfono', 'warning');
    const enc = buscarPorTel(v);
    if (!enc.length) return toast('Sin pedidos con ese teléfono', 'error');
    renderCliente(); toast(`✅ ${enc.length} pedido(s)`, 'success');
  };

  window._dp = { $, withLock, cfgTar, redMil, getPct, desglose, periodos, limpiarInicioYPins, buscarPorTel, gps, normDir, calcRuta, mkMap, hookAC, drawMap, revGeo, LUGARES };
})();
