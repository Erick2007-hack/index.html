(function () {
  const VILLA_LAT = 4.1420;
  const VILLA_LNG = -73.6350;
  const MIN_TARIFA = 8000;
  const TARIFA_KM = 2050;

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

  const gpsState = {
    cli: { oLat: null, oLng: null, dLat: null, dLng: null, km: 0, min: 0, tarifa: MIN_TARIFA, mode: 'dest', servicio: 'tienda', devuelta: '', map: null, mO: null, mD: null, routeLayer: null },
    ger: { oLat: null, oLng: null, dLat: null, dLng: null, km: 0, min: 0, tarifa: MIN_TARIFA, mode: 'dest', servicio: 'mandado', devuelta: '', map: null, mO: null, mD: null, routeLayer: null }
  };

  let searchTimers = {};

  function normalizarDirCol(txt) {
    return txt
      .replace(/[#°º]/g, ' ')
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
    const sub = [calle && p.name ? calle : '', p.district || p.suburb, p.city || p.town || 'Villavicencio'].filter(Boolean);
    return {
      titulo,
      subtitulo: [...new Set(sub)].join(', '),
      completo: [titulo, ...new Set(sub)].filter(Boolean).join(', '),
      lat: f.geometry.coordinates[1],
      lng: f.geometry.coordinates[0]
    };
  }

  async function reverseGeocode(lat, lng) {
    try {
      const r1 = await fetch(`https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}`);
      const d1 = await r1.json();
      if (d1.features && d1.features[0]) {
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

  async function calcularRuta(ctxKey) {
    const s = gpsState[ctxKey];
    const out = document.getElementById(`${ctxKey}-gps-resumen`);
    dibujarEnMapa(ctxKey, null);

    if (!s.oLat || !s.dLat) {
      if (out) out.innerHTML = `<div class="flex justify-between items-center text-slate-500"><span>📍 Marca recogida y entrega en Villavicencio</span><strong class="text-slate-800">Mín. $8.000</strong></div>`;
      return;
    }

    let km = haversineKm(s.oLat, s.oLng, s.dLat, s.dLng) * 1.25;
    let min = Math.max(5, Math.round(km * 3));
    let geo = null;

    try {
      const ctrl = new AbortController();
      setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${s.oLng},${s.oLat};${s.dLng},${s.dLat}?overview=full&geometries=geojson`, { signal: ctrl.signal });
      const data = await res.json();
      if (data.routes && data.routes[0]) {
        km = data.routes[0].distance / 1000;
        min = Math.max(4, Math.round(data.routes[0].duration / 60));
        geo = data.routes[0].geometry;
      }
    } catch (e) {}

    s.km = Math.max(0.1, Number(km.toFixed(2)));
    s.min = min;
    s.tarifa = Math.max(MIN_TARIFA, Math.round(s.km * TARIFA_KM));

    const fueraUrbano = haversineKm(s.dLat, s.dLng, VILLA_LAT, VILLA_LNG) > 16 || haversineKm(s.oLat, s.oLng, VILLA_LAT, VILLA_LNG) > 16;

    if (out) {
      out.innerHTML = `
        <div class="flex justify-between items-center">
          <div>
            <p class="text-[11px] font-bold text-slate-500 uppercase">Recorrido Villavicencio</p>
            <p class="text-sm font-black text-slate-900">🛣️ ${s.km} km <span class="font-normal text-xs text-slate-500">• ⏱️ ~${s.min} min</span></p>
          </div>
          <div class="text-right">
            <p class="text-[10px] font-bold text-emerald-700 uppercase">Valor Domicilio</p>
            <p class="text-lg font-black text-emerald-600">${formatoPesos(s.tarifa)}</p>
          </div>
        </div>
        <p class="text-[10px] text-slate-500 mt-1 border-t pt-1">Tarifa casco urbano: Mínima $8.000 • $2.050/km</p>
        ${fueraUrbano ? `<p class="text-[10px] font-bold text-amber-700 bg-amber-50 p-1.5 rounded-lg mt-1">⚠️ Uno de los puntos parece estar fuera del casco urbano de Villavicencio.</p>` : ''}`;
    }

    const valInput = document.getElementById(ctxKey === 'cli' ? 'ped-valor' : 'gped-valor');
    if (valInput && !valInput.dataset.manualEdit) valInput.value = s.tarifa;

    if (ctxKey === 'cli') {
      const btn = document.getElementById('btn-pedir-cli');
      if (btn) btn.textContent = `🚀 Confirmar Domicilio • ${formatoPesos(s.tarifa)} COP`;
    }

    dibujarEnMapa(ctxKey, geo);
  }

  function crearPinIcon(texto, bg) {
    return L.divIcon({
      className: '',
      html: `<div style="background:${bg};color:#fff;font-weight:800;font-size:11px;padding:4px 9px;border-radius:999px;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.35);white-space:nowrap;transform:translate(-50%,-50%)">${texto}</div>`,
      iconSize: [0, 0]
    });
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
      const s = gpsState[ctxKey], { lat, lng } = ev.latlng;
      const dirTxt = await reverseGeocode(lat, lng);
      if (s.mode === 'orig') {
        s.oLat = lat; s.oLng = lng;
        const inp = document.getElementById(`${ctxKey}-gps-orig-txt`);
        if (inp) inp.value = dirTxt;
        toast('📍 Recogida ubicada en mapa', 'info');
      } else {
        s.dLat = lat; s.dLng = lng;
        const inp = document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion');
        if (inp) inp.value = dirTxt;
        toast('🏁 Entrega ubicada en mapa', 'info');
      }
      calcularRuta(ctxKey);
    });
    gpsState[ctxKey].map = map;
    dibujarEnMapa(ctxKey, null);
  }

  window.gpsUsarActual = function (ctxKey, tipo) {
    if (!navigator.geolocation) return toast('Tu navegador no soporta GPS', 'error');
    toast('Buscando tu ubicación exacta por satélite...', 'info');
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude;
      const dirTxt = await reverseGeocode(lat, lng);
      const s = gpsState[ctxKey];
      if (tipo === 'orig') {
        s.oLat = lat; s.oLng = lng;
        const inp = document.getElementById(`${ctxKey}-gps-orig-txt`);
        if (inp) inp.value = dirTxt;
        toast('📍 Ubicación actual puesta como Recogida', 'success');
      } else {
        s.dLat = lat; s.dLng = lng;
        const inp = document.getElementById(ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion');
        if (inp) inp.value = dirTxt;
        toast('🏁 Ubicación actual puesta como Entrega', 'success');
      }
      calcularRuta(ctxKey);
    }, () => toast('Activa el GPS y permite ubicación en Chrome', 'error'), { enableHighAccuracy: true, timeout: 9000 });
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
    const s = gpsState[ctxKey];
    const tipo = s.mode === 'orig' ? 'orig' : 'dest';
    if (typeof idxOrBarrio === 'number') {
      const lug = LUGARES_VILLA[idxOrBarrio];
      gpsElegirSugerencia(ctxKey, tipo, lug.lat, lug.lng, lug.dir);
      toast(`Ubicado: ${lug.nombre}`, 'success');
      return;
    }
    toast(`Buscando ${idxOrBarrio}, Villavicencio...`, 'info');
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${encodeURIComponent(idxOrBarrio + ', Villavicencio, Meta, Colombia')}`);
      const arr = await res.json();
      if (arr && arr[0]) {
        gpsElegirSugerencia(ctxKey, tipo, Number(arr[0].lat), Number(arr[0].lon), `${idxOrBarrio}, Villavicencio`);
        toast(`Ubicado: ${idxOrBarrio}`, 'success');
      }
    } catch (e) {}
  };

  window.gpsBuscarExacto = async function (ctxKey, tipo) {
    const inp = document.getElementById(tipo === 'orig' ? `${ctxKey}-gps-orig-txt` : (ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion'));
    let q = normalizarDirCol(inp?.value || '');
    if (q.length < 3) return toast('Escribe al menos 3 letras de la dirección', 'warning');
    if (!q.toLowerCase().includes('villavicencio')) q += ', Villavicencio, Meta, Colombia';
    const box = document.getElementById(`${ctxKey}-sug-${tipo}`);
    box.innerHTML = `<div class="p-2.5 text-[11px] text-slate-400">Buscando en Villavicencio...</div>`;
    box.classList.remove('hidden');
    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=5&q=${encodeURIComponent(q)}`);
      const arr = await res.json();
      if (!arr.length) { box.innerHTML = `<div class="p-2.5 text-[11px] text-amber-700">No se halló exacta. Toca el mapa para poner el pin.</div>`; return; }
      box.innerHTML = arr.map(item => {
        const nom = item.display_name.split(',').slice(0, 3).join(', ');
        return `<button type="button" onclick="gpsElegirSugerencia('${ctxKey}','${tipo}',${item.lat},${item.lon},'${escapeHtml(nom).replace(/'/g, '')}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b last:border-0 text-[11px]">📍 <strong>${escapeHtml(nom)}</strong></button>`;
      }).join('');
    } catch (e) { box.classList.add('hidden'); }
  };

  function conectarAutocompletado(ctxKey, tipo, inputId) {
    const inp = document.getElementById(inputId);
    const box = document.getElementById(`${ctxKey}-sug-${tipo}`);
    if (!inp || !box || inp.dataset.gpsHook) return;
    inp.dataset.gpsHook = '1';
    inp.setAttribute('autocomplete', 'off');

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
          const feats = (data.features || []).filter(f => {
            const p = f.properties || {};
            return !p.countrycode || p.countrycode.toUpperCase() === 'CO';
          });
          let html = feats.map(f => {
            const info = formatearFeaturePhoton(f);
            return `<button type="button" onclick="gpsElegirSugerencia('${ctxKey}','${tipo}',${info.lat},${info.lng},'${escapeHtml(info.completo).replace(/'/g, '')}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-xs"><div class="font-bold text-slate-800">📍 ${escapeHtml(info.titulo)}</div><div class="text-[10px] text-slate-500">${escapeHtml(info.subtitulo)}</div></button>`;
          }).join('');
          html += `<button type="button" onclick="gpsBuscarExacto('${ctxKey}','${tipo}')" class="w-full text-left px-3 py-2 bg-slate-50 hover:bg-blue-50 text-blue-700 font-bold text-[11px]">🔍 Búsqueda exacta en Villavicencio para "${escapeHtml(raw)}"</button>`;
          box.innerHTML = html;
          box.classList.remove('hidden');
        } catch (e) {}
      }, 320);
    });
    document.addEventListener('click', ev => { if (!box.contains(ev.target) && ev.target !== inp) box.classList.add('hidden'); });
  }

  window.gpsSetModo = function (ctxKey, mode) {
    gpsState[ctxKey].mode = mode;
    toast(mode === 'orig' ? 'Toca el mapa para mover 📍 Recogida' : 'Toca el mapa para mover 🏁 Entrega', 'info');
  };

  window.gpsSetServicio = function (tipo) {
    gpsState.cli.servicio = tipo;
    ['tienda', 'mandado', 'compra'].forEach(t => {
      const b = document.getElementById(`cli-srv-${t}`);
      if (b) b.className = t === tipo
        ? 'py-2.5 px-2 rounded-xl text-[11px] font-black bg-slate-900 text-white shadow-sm transition'
        : 'py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
    });
    const det = document.getElementById('ped-detalle');
    if (det) {
      det.placeholder = tipo === 'tienda' ? '¿Qué deseas pedir de la tienda? (Ej: 2 Hamburguesas + Gaseosa)' :
        (tipo === 'mandado' ? '¿Qué paquete o llaves deseas enviar? (Describe tamaño o cuidado)' : '¿Qué debemos comprar o diligenciar por ti?');
    }
    if (tipo !== 'tienda') gpsSetModo('cli', 'orig');
  };

  window.gpsAddNota = function (txt) {
    const det = document.getElementById('ped-detalle');
    if (!det) return;
    if (!det.value.includes(txt)) det.value = det.value.trim() ? `${det.value.trim()} • ${txt}` : txt;
  };

  window.gpsSetDevuelta = function (val) {
    gpsState.cli.devuelta = val;
    toast(val ? `El domiciliario llevará devueltas de ${val}` : 'Pago exacto marcado', 'info');
  };

  window.gpsGuardarTienda = function () {
    const emp = empresaActual();
    if (!emp || !navigator.geolocation) return toast('Activa tu GPS primero', 'error');
    toast('Guardando ubicación GPS de tu negocio...', 'info');
    navigator.geolocation.getCurrentPosition(async pos => {
      const dir = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
      await dbUpdate('empresas', emp.id, { gpsLat: pos.coords.latitude, gpsLng: pos.coords.longitude, gpsDir: dir });
      toast(`📍 Guardado: ${dir}`, 'success');
    }, () => toast('Permiso de ubicación denegado en Chrome', 'error'), { enableHighAccuracy: true });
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
          <div class="flex justify-between items-center text-slate-500"><span>📍 Marca recogida y entrega en Villavicencio</span><strong class="text-slate-800">Mín. $8.000</strong></div>
        </div>
      </div>`;
  }

  function inyectarWidgets() {
    // 1. Mejorar visualmente el Portal Cliente para Villavicencio
    const cliCard = document.getElementById('cli-card-tienda');
    if (cliCard && !document.getElementById('cli-banner-villavo')) {
      const banner = document.createElement('div');
      banner.id = 'cli-banner-villavo';
      banner.className = 'mb-3 bg-gradient-to-r from-slate-900 to-emerald-950 text-white p-3.5 rounded-2xl flex justify-between items-center';
      banner.innerHTML = `
        <div>
          <p class="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">🌿 Cobertura Urbana Exclusiva</p>
          <p class="text-sm font-black">Villavicencio, Meta</p>
        </div>
        <div class="text-right text-[10px] bg-white/10 px-2.5 py-1.5 rounded-xl">
          <p class="font-bold text-emerald-300">Mínima: $8.000</p>
          <p class="text-slate-300">$2.050 / km urbano</p>
        </div>`;
      cliCard.insertBefore(banner, cliCard.firstChild);

      const srvBox = document.createElement('div');
      srvBox.className = 'grid grid-cols-3 gap-1.5 mb-3';
      srvBox.innerHTML = `
        <button type="button" id="cli-srv-tienda" onclick="gpsSetServicio('tienda')" class="py-2.5 px-2 rounded-xl text-[11px] font-black bg-slate-900 text-white shadow-sm">🍔 De la Tienda</button>
        <button type="button" id="cli-srv-mandado" onclick="gpsSetServicio('mandado')" class="py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600">📦 Mandado</button>
        <button type="button" id="cli-srv-compra" onclick="gpsSetServicio('compra')" class="py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600">🛍️ Diligencia</button>`;
      const formCli = document.getElementById('form-cliente-pedido');
      cliCard.insertBefore(srvBox, formCli);
    }

    // Chips de instrucciones + Devueltas en formulario Cliente
    const detCli = document.getElementById('ped-detalle');
    if (detCli && !document.getElementById('cli-chips-notas')) {
      const chips = document.createElement('div');
      chips.id = 'cli-chips-notas';
      chips.className = 'flex gap-1.5 overflow-x-auto no-scrollbar py-1';
      chips.innerHTML = ['🏢 Portería', '🏠 Casa', '🚪 Tocar timbre', '📞 Llamar al llegar', '⚠️ Frágil']
        .map(t => `<button type="button" onclick="gpsAddNota('${t}')" class="bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap">+ ${t}</button>`).join('');
      detCli.parentNode.insertBefore(chips, detCli.nextSibling);

      const pagoSel = document.getElementById('ped-pago');
      if (pagoSel) {
        const devBox = document.createElement('div');
        devBox.id = 'cli-box-devuelta';
        devBox.className = 'bg-amber-50 border border-amber-200 rounded-xl p-2 flex items-center justify-between gap-2 text-[11px]';
        devBox.innerHTML = `
          <span class="font-bold text-amber-900">💵 ¿Devueltas de?</span>
          <select onchange="gpsSetDevuelta(this.value)" class="bg-white border rounded-lg px-2 py-1 text-xs font-bold">
            <option value="">Pago exacto</option>
            <option value="$20.000">Billete $20.000</option>
            <option value="$50.000">Billete $50.000</option>
            <option value="$100.000">Billete $100.000</option>
          </select>`;
        pagoSel.parentNode.parentNode.insertBefore(devBox, pagoSel.parentNode.nextSibling);
        pagoSel.addEventListener('change', () => devBox.classList.toggle('hidden', pagoSel.value !== 'Efectivo'));
      }
    }

    // 2. Inyectar mapas y buscador estilo Google Maps en Cliente y Gerente
    [['cli', 'form-cliente-pedido', 'ped-direccion', 'btn-pedir-cli', 'ped-valor'], ['ger', 'gview-nuevo', 'gped-direccion', null, 'gped-valor']].forEach(([k, formId, dirId, btnId, valId]) => {
      const form = document.getElementById(formId), dirInp = document.getElementById(dirId);
      if (!form || !dirInp || document.getElementById(`${k}-mapa-gps`)) return;

      const wrapDest = document.createElement('div');
      wrapDest.className = 'relative space-y-1';
      dirInp.parentNode.insertBefore(wrapDest, dirInp);
      const rowDest = document.createElement('div');
      rowDest.className = 'flex gap-1.5';
      dirInp.className = 'flex-1 border rounded-xl p-3 text-sm bg-white';
      dirInp.placeholder = '🏁 Dirección de entrega en Villavicencio...';
      rowDest.appendChild(dirInp);
      const btnGpsDest = document.createElement('button');
      btnGpsDest.type = 'button';
      btnGpsDest.className = 'bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 rounded-xl text-xs whitespace-nowrap shadow-sm';
      btnGpsDest.textContent = '🏁 Mi GPS';
      btnGpsDest.onclick = () => gpsUsarActual(k, 'dest');
      rowDest.appendChild(btnGpsDest);
      wrapDest.appendChild(rowDest);

      const sugDest = document.createElement('div');
      sugDest.id = `${k}-sug-dest`;
      sugDest.className = 'hidden bg-white border border-slate-300 rounded-2xl shadow-xl max-h-52 overflow-y-auto z-30 relative';
      wrapDest.appendChild(sugDest);

      const box = document.createElement('div');
      box.innerHTML = widgetMapaHtml(k);
      const targetBtn = btnId ? document.getElementById(btnId) : form.querySelector('button[type="submit"]');
      form.insertBefore(box, targetBtn);

      conectarAutocompletado(k, 'orig', `${k}-gps-orig-txt`);
      conectarAutocompletado(k, 'dest', dirId);
      document.getElementById(valId)?.addEventListener('input', e => e.target.dataset.manualEdit = '1');
    });

    const panelGer = document.getElementById('panel-gerente');
    if (panelGer && !document.getElementById('ger-card-ubicacion')) {
      const card = document.createElement('div');
      card.id = 'ger-card-ubicacion';
      card.className = 'bg-white p-4 rounded-2xl border shadow-sm flex justify-between items-center gap-3 text-xs';
      card.innerHTML = `<div><p class="font-black text-slate-800">📍 GPS de Recogida de tu Tienda (Villavicencio)</p><p id="ger-gps-estado" class="text-[11px] text-slate-500">Guarda el punto exacto de tu negocio</p></div><button type="button" onclick="gpsGuardarTienda()" class="bg-blue-600 hover:bg-blue-700 text-white font-bold px-3 py-2 rounded-xl whitespace-nowrap">📡 Mi GPS Tienda</button>`;
      panelGer.insertBefore(card, panelGer.children[1]);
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

  function enriquecerTarjetas(containerId, mostrarBotones) {
    const cont = document.getElementById(containerId);
    if (!cont) return;
    Array.from(cont.children).forEach(card => {
      const ped = state.pedidos.find(p => card.textContent.includes(p.codigo));
      if (!ped || !ped.tarifaDomicilio || card.querySelector('.gps-badge-info')) return;
      const badge = document.createElement('div');
      badge.className = 'gps-badge-info mt-2 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-xs space-y-2';
      const urlO = ped.origenLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.origenLat},${ped.origenLng}` : null;
      const urlD = ped.destinoLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.destinoLat},${ped.destinoLng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ped.direccion + ', Villavicencio')}`;
      badge.innerHTML = `
        <div class="flex justify-between items-center">
          <span>🛣️ <strong>${ped.distanciaKm || 0} km</strong> (Villavicencio)</span>
          <span class="font-black text-emerald-700">💵 Domicilio: ${formatoPesos(ped.tarifaDomicilio)}</span>
        </div>
        ${ped.origenTexto ? `<p class="text-[11px] text-slate-600">📍 Recogida: ${escapeHtml(ped.origenTexto)}</p>` : ''}
        ${mostrarBotones ? `<div class="grid grid-cols-2 gap-1.5">${urlO ? `<a href="${urlO}" target="_blank" class="bg-blue-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">📍 GPS Recogida</a>` : `<span class="bg-slate-200 text-slate-600 font-bold py-2 rounded-lg text-center text-[11px]">📍 En Tienda</span>`}<a href="${urlD}" target="_blank" class="bg-emerald-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">🏁 GPS Entrega</a></div>` : ''}`;
      card.appendChild(badge);
    });
  }

  const origDbSet = window.dbSet;
  window.dbSet = async function (col, id, data) {
    if (col === 'pedidos') {
      const esGer = !document.getElementById('panel-gerente').classList.contains('hidden');
      const k = esGer ? 'ger' : 'cli', s = gpsState[k];
      if (!esGer) {
        const tag = s.servicio === 'mandado' ? '[📦 Mandado] ' : (s.servicio === 'compra' ? '[🛍️ Diligencia] ' : '');
        const dev = (data.pago === 'Efectivo' && s.devuelta) ? ` • Devueltas de ${s.devuelta}` : '';
        data.detalle = `${tag}${data.detalle}${dev}`;
      }
      data.origenLat = s.oLat; data.origenLng = s.oLng;
      data.origenTexto = document.getElementById(`${k}-gps-orig-txt`)?.value.trim() || '';
      data.destinoLat = s.dLat; data.destinoLng = s.dLng;
      data.distanciaKm = s.km || 0;
      data.tarifaDomicilio = s.tarifa || MIN_TARIFA;
      if (!data.valor) data.valor = data.tarifaDomicilio;
    }
    return origDbSet(col, id, data);
  };

  const origRenderCli = window.renderCliente;
  window.renderCliente = function () {
    origRenderCli(); inyectarWidgets();
    const emp = state.empresas.find(e => e.slug === currentTiendaSlug) || state.empresas[0];
    precargarOrigenEmpresa('cli', emp);
    enriquecerTarjetas('lista-pedidos-cliente', false);
    setTimeout(() => gpsState.cli.map?.invalidateSize(), 200);
  };

  const origRenderGer = window.renderGerente;
  window.renderGerente = function () {
    origRenderGer(); inyectarWidgets();
    const emp = empresaActual(), est = document.getElementById('ger-gps-estado');
    if (est && emp) est.textContent = emp.gpsDir ? `📍 ${emp.gpsDir}` : (emp.gpsLat ? `✅ GPS guardado (${emp.gpsLat.toFixed(4)}, ${emp.gpsLng.toFixed(4)})` : 'Sin GPS guardado aún');
    precargarOrigenEmpresa('ger', emp);
    enriquecerTarjetas('ger-lista-pedidos', true);
    setTimeout(() => gpsState.ger.map?.invalidateSize(), 200);
  };

  const origRenderMoto = window.renderMoto;
  window.renderMoto = function () {
    origRenderMoto();
    enriquecerTarjetas('moto-mis-pedidos', true);
    enriquecerTarjetas('moto-radar-pedidos', true);
  };

  const origTabGer = window.cambiarTabGerente;
  window.cambiarTabGerente = function (tab) {
    origTabGer(tab);
    if (tab === 'nuevo') setTimeout(() => { crearMapa('ger', 'ger-mapa-gps'); gpsState.ger.map?.invalidateSize(); }, 150);
  };

  window.addEventListener('DOMContentLoaded', () => { setTimeout(inicializarMapas, 400); });
})();
