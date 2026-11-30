(function () {
  const P = window._dp, $ = P.$;
  let cierrePedId = null, wakeLockObj = null;
  let prevPend = -1, prevRad = -1, prevMios = -1, prevSinB = -1;

  function motoMeta(m, emp) {
    const { hoy } = P.periodos();
    const hor = emp?.horariosMotos?.[m.id] || m.horarioEntrada || 'Sin horario';
    const solo = !!(emp?.soloSinCompraMotos?.[m.id]);
    const prObj = emp?.basesPrestadas?.[m.id];
    const prest = (prObj && prObj.at >= hoy) ? Number(prObj.monto || 0) : 0;
    const basePropia = (m.baseReportadaAt >= hoy) ? Number(m.baseEfectivo || 0) : 0;
    return { hor, solo, prest, basePropia, baseTotal: basePropia + prest };
  }

  window.toggleWakeLockMoto = async () => {
    const b = $('btn-moto-wakelock');
    if (wakeLockObj) {
      try { await wakeLockObj.release(); } catch (e) {}
      wakeLockObj = null;
      if (b) b.textContent = '🌙 Pantalla Normal';
      return toast('Pantalla normal', 'info');
    }
    if (!('wakeLock' in navigator)) return toast('Sin soporte pantalla fija', 'warning');
    try {
      wakeLockObj = await navigator.wakeLock.request('screen');
      if (b) b.textContent = '⚡ Pantalla Activa';
      toast('⚡ Radar activo: no se apagará la pantalla', 'success');
    } catch (e) { toast('No se pudo activar', 'error'); }
  };

  function colaTurnos(eId) {
    const ms = state.usuarios.filter(u =>
      u.rol === 'moto' && u.empresaId === eId && u.activo !== false
    );
    const act = new Set(state.pedidos.filter(p =>
      p.empresaId === eId &&
      ['asignado', 'en_camino'].includes(p.estado) &&
      p.repartidorId
    ).map(p => p.repartidorId));
    const lib = ms.filter(m => m.online && !act.has(m.id)).sort((a, b) =>
      (a.ultimoEntregaAt || a.createdAt || 0) -
      (b.ultimoEntregaAt || b.createdAt || 0)
    );
    return { lib, ruta: ms.filter(m => act.has(m.id)) };
  }

  function fmtWa(tel) {
    const n = String(tel || '').replace(/\D/g, '');
    return (n.length === 10 && n.startsWith('3')) ? `57${n}` : n;
  }

  function tBadge(p) {
    if (!['pendiente', 'asignado', 'en_camino'].includes(p.estado)) return '';
    const m = Math.max(0, Math.floor((Date.now() - Number(p.createdAt || Date.now())) / 60000));
    if (m >= 20) return `<span class="bg-red-600 text-white px-2 py-0.5 rounded-full text-[10px] font-black animate-pulse">🔴 ${m}m Atrasado</span>`;
    if (m >= 10) return `<span class="bg-amber-400 text-slate-950 px-2 py-0.5 rounded-full text-[10px] font-black">🟡 ${m}m</span>`;
    return `<span class="bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full text-[10px] font-bold">🟢 ${m}m</span>`;
  }

  window.gpsFiltrarLista = (cId, t) => {
    const q = (t || '').trim().toLowerCase(), c = $(cId);
    if (c) Array.from(c.children).forEach(e => {
      e.style.display = (!q || e.textContent.toLowerCase().includes(q)) ? '' : 'none';
    });
  };

  window.gpsGuardarTienda = () => {
    const emp = empresaActual();
    if (!emp || !navigator.geolocation) return toast('Activa GPS', 'error');
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = pos.coords.latitude, lng = pos.coords.longitude;
      const dir = await P.revGeo(lat, lng);
      await dbUpdate('empresas', emp.id, { gpsLat: lat, gpsLng: lng, gpsDir: dir });
      toast(`📍 Guardado: ${dir}`, 'success');
    }, () => toast('Sin permiso GPS', 'error'), { enableHighAccuracy: true });
  };

  window.gpsGuardarPorcentaje = async () => {
    const emp = empresaActual(); if (!emp) return;
    const pct = Math.min(90, Math.max(0, Math.round(Number($('ger-pct-input')?.value || 0))));
    await dbUpdate('empresas', emp.id, { porcentajeGerente: pct });
    toast(`🤝 Acuerdo: ${pct}% Gerente / ${100 - pct}% Moto`, 'success');
  };

  window.gpsCompartirTiendaWA = () => {
    const emp = empresaActual(); if (!emp) return;
    const t = `¡Pide directo en *${emp.nombre}* (Villavicencio)! 🚀👇\n${obtenerUrlTienda(emp.slug)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_blank');
  };

  window.gpsAsignarHorarioMoto = async mId => {
    const emp = empresaActual(), m = state.usuarios.find(u => u.id === mId);
    if (!emp || !m) return;
    const mt = motoMeta(m, emp);
    const h = prompt(`Horario entrada/turno para ${m.nombre}:`, mt.hor === 'Sin horario' ? '8:00 AM - 6:00 PM' : mt.hor);
    if (h === null) return;
    const map = { ...(emp.horariosMotos || {}), [mId]: h.trim() };
    await dbUpdate('empresas', emp.id, { horariosMotos: map });
    toast('🕒 Horario asignado ✅', 'success');
  };

  window.gpsReportarBaseMoto = async () => {
    if (!currentUser) return;
    const v = Math.max(0, Math.round(Number($('moto-base-input')?.value || 0)));
    await dbUpdate('usuarios', currentUser.id, {
      baseEfectivo: v, sinBaseAlerta: v <= 0, baseReportadaAt: Date.now()
    });
    toast(v > 0 ? `💵 Base reportada: ${formatoPesos(v)}` : '⚠️ Reportado SIN BASE ($0) al gerente',
      v > 0 ? 'success' : 'warning');
  };

  window.gpsPrestarBaseGerente = async mId => {
    const emp = empresaActual(), m = state.usuarios.find(u => u.id === mId);
    if (!emp || !m) return;
    const i = prompt(`¿Cuánto dinero de BASE le prestas hoy a ${m.nombre}? ($)`, '30000');
    if (i === null) return;
    const mo = Math.max(0, Math.round(Number(i)));
    const map = { ...(emp.basesPrestadas || {}), [mId]: { monto: mo, at: Date.now() } };
    await dbUpdate('empresas', emp.id, { basesPrestadas: map });
    toast(`💵 Base ${formatoPesos(mo)} prestada a ${m.nombre} (para devolver al corte)`, 'success');
  };

  window.gpsMarcarSoloSinCompra = async mId => {
    const emp = empresaActual(), m = state.usuarios.find(u => u.id === mId);
    if (!emp || !m) return;
    const n = !(emp.soloSinCompraMotos?.[mId]);
    const map = { ...(emp.soloSinCompraMotos || {}), [mId]: n };
    await dbUpdate('empresas', emp.id, { soloSinCompraMotos: map });
    toast(n ? '🏷️ Marcado: Solo sin compra' : '🔄 Restaurado normal', 'info');
  };

  window.gpsRegistrarPagoMoto = async pId => {
    const p = state.pedidos.find(x => x.id === pId); if (!p) return;
    const mo = Math.max(0, Math.round(Number($(`moto-gasto-${pId}`)?.value || 0)));
    const nt = ($(`moto-nota-${pId}`)?.value || '').trim();
    const tot = P.redMil(Number(p.tarifaDomicilio || P.cfgTar().min)) + mo;
    await dbUpdate('pedidos', pId, {
      pagoDomiciliario: mo, notaPagoDomiciliario: nt, totalCobroFinal: tot, valor: tot
    });
    reproducirSonido(980); toast(`✅ Cobro final: ${formatoPesos(tot)}`, 'success');
  };

  window.gpsRegistrarGP = async (e, rol) => {
    e.preventDefault();
    const pref = rol === 'gerente' ? 'ggp' : 'mgp';
    await P.withLock(`gp_${rol}`, null, async () => {
      const cat = $(`${pref}-tipo`).value, conc = $(`${pref}-conc`).value.trim();
      const mo = Math.max(100, Math.round(Number($(`${pref}-monto`).value || 0)));
      let mId = currentUser.id, mNom = currentUser.nombre;
      if (rol === 'gerente') {
        mId = $(`${pref}-moto`).value;
        const m = state.usuarios.find(u => u.id === mId);
        mNom = m ? m.nombre : 'Flota / Oficina';
      }
      const id = generarId('gp');
      await dbSet('recargas', id, {
        id, tipo: 'gasto_prestamo', categoria: cat, empresaId: currentUser.empresaId,
        motoId: mId, motoNombre: mNom, autorRol: rol, autorNombre: currentUser.nombre,
        concepto: conc, monto: mo, estado: 'registrado', createdAt: Date.now()
      });
      e.target.reset(); toast(`📝 ${cat === 'prestamo' ? 'Préstamo' : 'Gasto'} guardado`, 'success');
    });
  };

 window.gpsAsignarSiguiente = async pId => {
    const emp = empresaActual(); if (!emp) return;
    const c = colaTurnos(emp.id);
    if (!c.lib.length) return toast('Sin motos libres', 'warning');
    await asignarRepartidor(pId, c.lib[0].id);
  };

  window.gpsCopiarTicket = pId => {
    const p = state.pedidos.find(x => x.id === pId); if (!p) return;
    const d = P.desglose(p, state.empresas.find(e => e.id === p.empresaId));
    const lines = [
      `⚡ *${p.empresaNombre}*`, `👤 ${p.clienteNombre}`, `📦 ${p.detalle}`,
      `📍 Recogida: ${p.origenTexto || p.empresaNombre}`, `🏁 Entrega: ${p.direccion}`,
      `🛣️ ${p.distanciaKm || 0} km • 💵 Dom: ${formatoPesos(d.tar)}`,
      d.comp > 0 ? `🛒 Compra: ${formatoPesos(d.comp)}` : '',
      d.ext > 0 ? `🧾 Pagado moto: ${formatoPesos(d.ext)}` : '',
      `💰 *TOTAL: ${formatoPesos(d.totSP)}* (${p.pago})`,
      `🤝 Ger ${d.pct}% (${formatoPesos(d.comG)}) • Moto ${100 - d.pct}% (${formatoPesos(d.ganM)})`
    ].filter(Boolean).join('\n');
    copiarTexto(lines, '📋 Ticket copiado');
  };

  window.gpsCopiarCorte = () => {
    const emp = empresaActual(); if (!emp) return;
    const { hoy } = P.periodos();
    const ent = state.pedidos.filter(p => p.empresaId === emp.id && p.estado === 'entregado' && p.createdAt >= hoy);
    const ms = state.usuarios.filter(u => u.rol === 'moto' && u.empresaId === emp.id);
    const gp = state.recargas.filter(r => r.tipo === 'gasto_prestamo' && r.empresaId === emp.id && r.createdAt >= hoy);
    if (!ent.length && !ms.some(m => motoMeta(m, emp).prest > 0) && !gp.length) return toast('Sin movimientos hoy', 'warning');
    const pm = {};
    ent.forEach(p => {
      const k = p.repartidorNombre || 'Sin asignar', d = P.desglose(p, emp);
      if (!pm[k]) pm[k] = { c: 0, pa: 0, qu: 0, pr: 0, gs: 0 };
      pm[k].c++; pm[k].pa += d.pasarG; pm[k].qu += d.ganM;
    });
    ms.forEach(m => {
      const mt = motoMeta(m, emp);
      if (mt.prest > 0) {
        if (!pm[m.nombre]) pm[m.nombre] = { c: 0, pa: 0, qu: 0, pr: 0, gs: 0 };
        pm[m.nombre].pr += mt.prest;
      }
    });
    gp.forEach(g => {
      const k = g.motoNombre || 'Flota / Oficina';
      if (!pm[k]) pm[k] = { c: 0, pa: 0, qu: 0, pr: 0, gs: 0 };
      if (g.categoria === 'prestamo') pm[k].pr += Number(g.monto || 0); else pm[k].gs += Number(g.monto || 0);
    });
    let t = `💼 *CORTE HOY - ${emp.nombre}*\n\n`;
    Object.entries(pm).forEach(([n, v]) => {
      t += `🏍️ *${n}* (${v.c})\n • Pasar Gerente: *${formatoPesos(v.pa + v.pr)}*\n • Queda Moto: ${formatoPesos(v.qu - v.gs)}\n`;
    });
    copiarTexto(t, '📋 Corte copiado');
  };

  window.gpsExportarCSV = (eId = null) => {
    const ls = eId ? state.pedidos.filter(p => p.empresaId === eId) : state.pedidos;
    const { hoy } = P.periodos();
    const gp = (eId ? state.recargas.filter(r => r.empresaId === eId) : state.recargas)
      .filter(r => r.tipo === 'gasto_prestamo' && r.createdAt >= hoy);
    if (!ls.length && !gp.length) return toast('Sin datos', 'warning');
    const esA = !eId;
    const f = [esA
      ? ['Empresa','Cliente','Tel','Direccion','KM','Dom','Compra','Propina','Extra','TotCli','ComGer','GanMoto','Estado','Moto','Fecha']
      : ['Empresa','Cliente','Tel','Direccion','KM','Dom','Compra','Extra','Total','ComGer','GanMoto','Estado','Moto','Fecha']];
    let sDom = 0, sComG = 0, sGanM = 0, sProp = 0, sTot = 0;
    ls.forEach(p => {
      const d = P.desglose(p, state.empresas.find(e => e.id === p.empresaId));
      const dr = (p.direccion || '').replace(/,/g, ' '), fc = new Date(p.createdAt).toLocaleString('es-CO');
      if (p.estado === 'entregado') { sDom += d.tar; sComG += d.comG; sGanM += d.ganM; sProp += d.prop; sTot += (esA ? d.totCli : d.totSP); }
      f.push(esA
        ? [p.empresaNombre,p.clienteNombre,p.clienteTelefono,dr,p.distanciaKm||0,d.tar,d.comp,d.prop,d.ext,d.totCli,d.comG,d.ganMP,p.estado,p.repartidorNombre||'',fc]
        : [p.empresaNombre,p.clienteNombre,p.clienteTelefono,dr,p.distanciaKm||0,d.tar,d.comp,d.ext,d.totSP,d.comG,d.ganM,p.estado,p.repartidorNombre||'',fc]);
    });
    f.push([]);
    f.push(esA ? ['TOTAL ENTREGADOS','','','','',sDom,'',sProp,'',sTot,sComG,sGanM+sProp,'','','']
      : ['TOTAL ENTREGADOS','','','','',sDom,'','',sTot,sComG,sGanM,'','','']);
    if (gp.length) {
      f.push([]); f.push(['GASTOS Y PRESTAMOS HOY','Responsable','Tipo','Concepto','Monto','Fecha']);
      gp.forEach(g => f.push([g.autorNombre,g.motoNombre,g.categoria,g.concepto,g.monto,new Date(g.createdAt).toLocaleString('es-CO')]));
    }
    const csv = '\uFEFF' + f.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = `cuentas-domisaas-${Date.now()}.csv`; a.click();
    toast('📊 Excel/CSV listo', 'success');
  };

  async function crearSec(email, pass, doc) {
    const cfg = firebase.app().options;
    const app = firebase.apps.find(a => a.name === 'SecCreator') ||
      firebase.initializeApp(cfg, 'SecCreator');
    try {
      const cr = await app.auth().createUserWithEmailAndPassword(email, pass);
      doc.id = cr.user.uid;
      await app.firestore().collection('usuarios').doc(cr.user.uid).set(doc);
      return cr.user.uid;
    } finally { try { await app.auth().signOut(); } catch (e) {} }
  }

  window.admCrearEmpresa = async e => {
    e.preventDefault();
    await P.withLock('nEmp', null, async () => {
      if (currentUser?.rol !== 'admin') return;
      const neg = $('adm-ne-negocio').value.trim(), nom = $('adm-ne-gerente').value.trim();
      const clv = $('adm-ne-clave').value.trim().toUpperCase(), em = $('adm-ne-email').value.trim().toLowerCase();
      const pw = $('adm-ne-pass').value, saldoIni = Math.max(0, Math.round(Number($('adm-ne-saldo')?.value || 0)));
      if (state.empresas.some(x => x.claveEquipo.toUpperCase() === clv)) return toast('Clave ya existe', 'error');
      let slug = slugify(neg) || 'tienda';
      if (state.empresas.some(x => x.slug === slug)) slug += `-${Math.floor(100 + Math.random() * 899)}`;
      const empId = generarId('emp'), now = Date.now();
      try {
        await crearSec(em, pw, {
          nombre: nom, email: em, rol: 'gerente', empresaId: empId,
          telefono: '', online: true, activo: true, createdAt: now
        });
        await dbSet('empresas', empId, {
          id: empId, slug, nombre: neg, claveEquipo: clv, gerenteEmail: em,
          saldo: saldoIni, porcentajeGerente: 20, abierta: true, activa: true, createdAt: now
        });
        e.target.reset(); toast(`🏢 ${neg} creada`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  };

  window.gerCrearDomiciliario = async e => {
    e.preventDefault();
    await P.withLock('nMoto', null, async () => {
      const emp = empresaActual(); if (!emp || currentUser?.rol !== 'gerente') return;
      const nom = $('ger-nm-nombre').value.trim(), tel = $('ger-nm-tel').value.trim();
      const hor = $('ger-nm-horario').value.trim(), em = $('ger-nm-email').value.trim().toLowerCase();
      const pw = $('ger-nm-pass').value;
      try {
        const uid = await crearSec(em, pw, {
          nombre: nom, email: em, rol: 'moto', empresaId: emp.id, telefono: tel,
          horarioEntrada: hor || '8:00 AM - 6:00 PM', baseEfectivo: 0,
          sinBaseAlerta: false, online: false, activo: true, entregas: 0, createdAt: Date.now()
        });
        const mapH = { ...(emp.horariosMotos || {}), [uid]: hor || '8:00 AM - 6:00 PM' };
        await dbUpdate('empresas', emp.id, { horariosMotos: mapH });
        e.target.reset(); toast(`🏍️ ${nom} creado`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  };

  window.admCrearCajero = async e => {
    e.preventDefault();
    await P.withLock('nCaj', null, async () => {
      if (currentUser?.rol !== 'admin') return;
      const nom = $('adm-nc-nombre').value.trim(), cb = $('adm-nc-cuenta').value.trim();
      const em = $('adm-nc-email').value.trim().toLowerCase(), pw = $('adm-nc-pass').value;
      try {
        await crearSec(em, pw, {
          nombre: nom, email: em, rol: 'cajero', empresaId: null,
          cuentaBanco: cb, telefono: '', online: true, activo: true, createdAt: Date.now()
        });
        e.target.reset(); toast(`👷 Cajero ${nom} creado`, 'success');
      } catch (err) { toast(err.message, 'error'); }
    });
  };

  window.cajeroGuardarMiCuenta = async () => {
    if (currentUser?.rol !== 'cajero') return;
    const c = ($('caj-mi-cuenta')?.value || '').trim();
    if (!c) return toast('Escribe tu cuenta o Nequi', 'warning');
    await dbUpdate('usuarios', currentUser.id, { cuentaBanco: c });
    toast('🏦 Cuenta guardada', 'success');
  };

  window.cajeroSumarSaldo = async (eId, fijo = null, rOrig = null) => {
    if (currentUser?.rol !== 'cajero') return;
    const emp = state.empresas.find(x => x.id === eId); if (!emp) return;
    let m = fijo;
    if (!m) {
      const i = prompt(`SUMAR saldo a ${emp.nombre} ($):`, '20000');
      if (i === null) return; m = Math.round(Number(i));
    }
    if (!m || m <= 0) return toast('❌ Solo montos mayores a $0', 'error');
    const ref = prompt(`Referencia (${currentUser.cuentaBanco || 'Tu cuenta'}):`,
      'REC-' + Math.floor(1000 + Math.random() * 8999));
    if (!ref || !ref.trim()) return toast('Falta referencia', 'warning');
    await P.withLock('caj_' + eId, null, async () => {
      await dbUpdate('empresas', eId, { saldo: Number(emp.saldo || 0) + m });
      const id = generarId('caj');
      await dbSet('recargas', id, {
        id, tipo: 'movimiento_cajero', cajeroId: currentUser.id, cajeroNombre: currentUser.nombre,
        cuentaAsignada: currentUser.cuentaBanco || '', empresaId: emp.id, empresaNombre: emp.nombre,
        gerenteEmail: emp.gerenteEmail || '', monto: m, referencia: ref.trim(),
        recargaOrigenId: rOrig || null, estado: 'aplicada_cajero', liquidada: false, createdAt: Date.now()
      });
      reproducirSonido(960); toast(`✅ Sumado ${formatoPesos(m)}`, 'success');
    });
  };

 window.admLiquidarCajero = async cId => {
    if (currentUser?.rol !== 'admin') return;
    const p = state.recargas.filter(r => r.cajeroId === cId && r.tipo === 'movimiento_cajero' && !r.liquidada);
    if (!p.length) return toast('Sin saldo pendiente', 'info');
    const tot = p.reduce((a, r) => a + Number(r.monto || 0), 0);
    if (!confirm(`¿Recibiste ${formatoPesos(tot)} en el corte de este cajero?`)) return;
    const b = db.batch();
    p.forEach(r => b.update(db.collection('recargas').doc(r.id), { liquidada: true, liquidadaAt: Date.now() }));
    await b.commit(); toast('✅ Corte cobrado', 'success');
  };

  window.admToggleRecargo = async () => {
    const a = !state.config?.recargoActivo;
    let m = Number(state.config?.recargoMonto || 2000);
    if (a) {
      const i = prompt('Recargo lluvia/noche ($):', String(m));
      if (i === null) return; m = Math.max(0, Math.round(Number(i) / 1000) * 1000);
    }
    await dbUpdate('saas_config', 'global', { recargoActivo: a, recargoMonto: m, recargoMotivo: 'Lluvia / Nocturno' });
    toast(a ? `🌧️ +${formatoPesos(m)}` : '☀️ Normal', 'info');
  };
  window.admGuardarTarifas = async () => {
    await dbUpdate('saas_config', 'global', {
      tarifaMinima: Number($('adm-tar-min').value),
      tarifaKm: Number($('adm-tar-km').value)
    });
    toast('Tarifas guardadas ✅', 'success');
  };
  window.admGuardarMediosPago = async () => {
    const mp = $('adm-medios-txt').value.trim();
    if (mp) { await dbUpdate('saas_config', 'global', { datosBanco: mp }); toast('🏦 Medios guardados', 'success'); }
  };
  window.admGuardarAnuncio = async () => {
    await dbUpdate('saas_config', 'global', { anuncioGlobal: $('adm-anuncio-txt').value.trim() });
    toast('Anuncio publicado', 'success');
  };
  window.admRecargaCustom = async eId => {
    const m = prompt('Monto a recargar ($):', '50000');
    if (m && Number(m) > 0) await adminAjustarSaldo(eId, Number(m));
  };

  // CHAT SOLO MIENTRAS EL PEDIDO ESTÁ ACTIVO
  const origChat = window.enviarMensajeChat;
  window.enviarMensajeChat = async (pId, inpId, rol, nom) => {
    const p = state.pedidos.find(x => x.id === pId);
    if (!p || !['asignado', 'en_camino', 'pendiente'].includes(p.estado)) {
      return toast('🔒 El chat cerró porque el pedido ya finalizó', 'warning');
    }
    if (rol === 'moto' && (p.repartidorId !== currentUser?.id || !['asignado', 'en_camino'].includes(p.estado))) {
      return toast('🔒 Solo puedes chatear mientras entregas este pedido', 'warning');
    }
    return origChat(pId, inpId, rol, nom);
  };

  window.gpsEnviarRapido = async (pId, rol, nom, txt) => {
    const p = state.pedidos.find(x => x.id === pId);
    if (!p || !['asignado', 'en_camino'].includes(p.estado) || p.repartidorId !== currentUser?.id) {
      return toast('🔒 El pedido ya finalizó', 'warning');
    }
    const id = generarId('msg');
    await dbSet('mensajes', id, {
      id, pedidoId: pId, empresaId: p.empresaId,
      autorNombre: nom, autorRol: rol, texto: txt, createdAt: Date.now()
    });
    reproducirSonido(740);
  };

  function asegurarModalCierre() {
    if ($('modal-cierre-ok')) return;
    const d = document.createElement('div'); d.id = 'modal-cierre-ok';
    d.className = 'hidden fixed inset-0 z-[55] bg-slate-900/75 backdrop-blur-sm flex items-center justify-center p-4';
    d.innerHTML = `<div class="bg-white rounded-3xl max-w-sm w-full p-5 space-y-3 shadow-2xl">` +
      `<h3 class="font-black text-base text-center">✅ Confirmar Entrega y Cobro</h3>` +
      `<div id="cierre-resumen-box" class="space-y-2"></div>` +
      `<p id="cierre-err" class="hidden text-xs font-bold text-red-600 text-center bg-red-50 p-2 rounded-xl"></p>` +
      `<div class="grid grid-cols-2 gap-2"><button type="button" onclick="cerrarModal('modal-cierre-ok')" ` +
      `class="bg-slate-200 font-bold py-3 rounded-xl text-xs">Cancelar</button>` +
      `<button type="button" id="btn-confirmar-cierre-ok" onclick="confirmarEntregaDirecta()" ` +
      `class="bg-emerald-600 text-white font-black py-3 rounded-xl text-xs shadow">✅ Marcar Entregado</button></div></div>`;
    document.body.appendChild(d);
  }

  window.confirmarEntregaDirecta = async () => {
    await P.withLock('cierreOk', 'btn-confirmar-cierre-ok', async () => {
      const err = $('cierre-err'), ped = state.pedidos.find(p => p.id === cierrePedId);
      if (!ped) return;
      err.classList.add('hidden');
      const emp = state.empresas.find(e => e.id === ped.empresaId);
      const com = Number(state.config?.comisionPorPedido || 0), pct = P.getPct(emp, ped);
      try {
        await db.runTransaction(async tx => {
          const pR = db.collection('pedidos').doc(ped.id), eR = db.collection('empresas').doc(ped.empresaId);
          const mR = (ped.repartidorId && currentUser?.id === ped.repartidorId) ? db.collection('usuarios').doc(ped.repartidorId) : null;
          const pS = await tx.get(pR), eS = await tx.get(eR), mS = mR ? await tx.get(mR) : null;
          if (!pS.exists) throw new Error('Pedido no existe');
          if (pS.data().estado === 'entregado') throw new Error('Ya fue entregado');
          const now = Date.now();
          tx.update(pR, { estado: 'entregado', pctGerente: pct, updatedAt: now });
          if (eS.exists) tx.update(eR, { saldo: Math.max(0, Number(eS.data().saldo || 0) - com) });
          if (mS && mS.exists) tx.update(mR, { entregas: Number(mS.data().entregas || 0) + 1, ultimoEntregaAt: now });
        });
        cerrarModal('modal-cierre-ok'); reproducirSonido(1200); toast('✅ ¡Entrega confirmada!', 'success');
      } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); }
    });
  };

  const origAbrirRec = window.abrirModalRecarga;
  window.abrirModalRecarga = () => {
    origAbrirRec();
    if (!$('modal-recarga')) return;
    let suc = $('recarga-sucursales-box');
    if (!suc) {
      suc = document.createElement('div'); suc.id = 'recarga-sucursales-box';
      suc.className = 'bg-slate-50 border rounded-xl p-3 text-[11px] space-y-1.5 max-h-36 overflow-y-auto';
      const refB = $('recarga-info-banco')?.parentNode;
      if (refB) refB.parentNode.insertBefore(suc, refB.nextSibling);
    }
    const cjs = state.usuarios.filter(u => u.rol === 'cajero' && u.activo !== false && u.cuentaBanco);
    suc.innerHTML = `<p class="font-black text-slate-800">🏪 Sucursales Virtuales (Cajeros):</p>` +
      (cjs.length ? cjs.map(c =>
        `<div class="flex justify-between items-center bg-white border rounded-lg px-2 py-1">` +
        `<span>👷 <strong>${escapeHtml(c.nombre)}</strong>: ${escapeHtml(c.cuentaBanco)}</span>` +
        `<button type="button" onclick="copiarTexto('${escapeHtml(c.cuentaBanco).replace(/'/g, '')}','Copiado')" ` +
        `class="text-blue-600 font-bold">Copiar</button></div>`).join('')
        : '<p class="text-slate-500">Usa la cuenta principal de arriba.</p>');
  };

  function mapaHtml(k) {
    const btnsL = [0, 1, 2, 3].map(i =>
      `<button type="button" onclick="gpsQuickLugar('${k}',${i})" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">📍 ${P.LUGARES[i].n}</button>`
    ).join('');
    const btnsB = ['Barrio Barzal', 'Barrio La Esperanza', 'Ciudad Porfía'].map(b =>
      `<button type="button" onclick="gpsQuickLugar('${k}','${b}')" class="bg-white border px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap">${b.replace('Barrio ', '')}</button>`
    ).join('');
    return `<div class="bg-slate-50 border rounded-2xl p-3 space-y-2 text-xs">` +
      `<div class="flex justify-between"><span class="font-black">📍 Recogida (Villavicencio)</span>` +
      `<div class="flex gap-1"><button type="button" onclick="gpsSetModo('${k}','orig')" class="bg-white border px-2 py-0.5 rounded-lg font-bold text-[10px]">Pin Recogida</button>` +
      `<button type="button" onclick="gpsSetModo('${k}','dest')" class="bg-slate-900 text-white px-2 py-0.5 rounded-lg font-bold text-[10px]">Pin Entrega</button></div></div>` +
      `<div class="relative"><div class="flex gap-1.5"><input id="${k}-gps-orig-txt" placeholder="🔍 Lugar de recogida..." class="flex-1 border rounded-xl p-2.5 text-xs bg-white">` +
      `<button type="button" onclick="gpsUsarActual('${k}','orig')" class="bg-blue-600 text-white font-bold px-3 rounded-xl text-xs">📍 Mi GPS</button></div>` +
      `<div id="${k}-sug-orig" class="hidden mt-1 bg-white border rounded-2xl shadow-xl max-h-44 overflow-y-auto z-30 relative"></div></div>` +
      `<div class="flex gap-1.5 overflow-x-auto no-scrollbar">${btnsL}${btnsB}</div>` +
      `<div id="${k}-mapa-gps" class="w-full h-48 rounded-2xl border z-10"></div>` +
      `<div id="${k}-gps-resumen" class="bg-white border-2 border-emerald-200 rounded-2xl p-2.5">` +
      `<span class="text-slate-500">Marca recogida y entrega • Mín. ${formatoPesos(P.cfgTar().min)}</span></div></div>`;
  }

  function inyectarCli() {
    const cc = $('cli-card-tienda');
    if (cc && !$('cli-banner-v')) {
      const bn = document.createElement('div'); bn.id = 'cli-banner-v';
      bn.className = 'mb-3 bg-gradient-to-r from-slate-900 to-emerald-950 text-white p-3.5 rounded-2xl flex justify-between items-center';
      bn.innerHTML = `<div><p class="text-[10px] text-emerald-300 font-bold">🌿 COBERTURA URBANA</p><p class="text-sm font-black">Villavicencio, Meta</p></div>` +
        `<div class="text-right text-[10px] bg-white/10 px-2.5 py-1.5 rounded-xl"><p id="cli-t-min" class="font-bold text-emerald-300"></p><p id="cli-t-km"></p></div>`;
      cc.insertBefore(bn, cc.firstChild);
      const sv = document.createElement('div'); sv.className = 'grid grid-cols-3 gap-1.5 mb-3';
      sv.innerHTML = `<button type="button" id="cli-srv-tienda" onclick="gpsSetServicio('tienda')" class="py-2 rounded-xl text-[11px] font-black bg-slate-900 text-white">🍔 Restaurante</button>` +
        `<button type="button" id="cli-srv-mandado" onclick="gpsSetServicio('mandado')" class="py-2 rounded-xl text-[11px] font-bold bg-slate-100">📦 Mandado</button>` +
        `<button type="button" id="cli-srv-compra" onclick="gpsSetServicio('compra')" class="py-2 rounded-xl text-[11px] font-bold bg-slate-100">🛍️ Compra</button>`;
      cc.insertBefore(sv, $('form-cliente-pedido'));
      const cn = safeGet('domisaas_cli_nom'), ct = safeGet('domisaas_cli_tel');
      if (cn && $('ped-cliente')) $('ped-cliente').value = cn;
      if (ct && $('ped-telefono')) $('ped-telefono').value = ct;
    }
    if ($('cli-t-min')) { const c = P.cfgTar(); $('cli-t-min').textContent = `Mín: ${formatoPesos(c.min + c.rec)}`; $('cli-t-km').textContent = `${formatoPesos(c.km)}/km`; }
    const pv = $('ped-valor');
    if (pv && !$('cli-tarifa-lock')) {
      pv.type = 'hidden'; pv.value = P.cfgTar().min;
      const lk = document.createElement('div'); lk.id = 'cli-tarifa-lock';
      lk.className = 'border border-emerald-200 bg-emerald-50 rounded-xl px-3 py-2 flex flex-col justify-center';
      lk.innerHTML = `<span class="text-[9px] font-bold uppercase text-emerald-700">🔒 Tarifa GPS</span><strong id="cli-tarifa-fija-lbl" class="text-sm font-black text-emerald-800">${formatoPesos(P.cfgTar().min)}</strong>`;
      pv.parentNode.insertBefore(lk, pv);
    }
    const dc = $('ped-detalle');
    if (dc && !$('cli-chips-n')) {
      const ch = document.createElement('div'); ch.id = 'cli-chips-n'; ch.className = 'flex gap-1.5 overflow-x-auto no-scrollbar py-1';
      ch.innerHTML = ['🏢 Portería', '🏠 Casa', '🚪 Timbre', '📞 Llamar', '⚠️ Frágil'].map(t =>
        `<button type="button" onclick="gpsAddNota('${t}')" class="bg-slate-100 text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap">+ ${t}</button>`
      ).join('');
      dc.parentNode.insertBefore(ch, dc.nextSibling);
      const cb = document.createElement('div'); cb.className = 'bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-xs space-y-1';
      cb.innerHTML = `<label class="block font-bold text-blue-900 text-[11px]">💵 ¿El moto paga pedido en tienda/restaurante? ($)</label>` +
        `<input id="cli-monto-compra" type="number" min="0" step="1000" placeholder="Ej: 50000 (Vacío si ya pagaste)" class="w-full border rounded-lg p-2 bg-white font-bold">`;
      ch.parentNode.insertBefore(cb, ch.nextSibling);
      const ps = $('ped-pago');
      if (ps) {
        const dv = document.createElement('div'); dv.id = 'cli-box-devuelta'; dv.className = 'bg-amber-50 border border-amber-200 rounded-xl p-2 flex justify-between items-center text-[11px]';
        dv.innerHTML = `<span class="font-bold text-amber-900">💵 ¿Devueltas de?</span><select onchange="gpsSetDevuelta(this.value)" class="bg-white border rounded-lg px-2 py-1 font-bold"><option value="">Exacto</option><option value="$20.000">$20.000</option><option value="$50.000">$50.000</option><option value="$100.000">$100.000</option></select>`;
        const pr = document.createElement('div'); pr.className = 'bg-emerald-50 border border-emerald-200 rounded-2xl p-2.5 space-y-1.5 text-xs';
        const pBtns = [0, 2000, 3000, 5000].map(v =>
          `<button type="button" id="cli-prop-${v}" onclick="gpsSetPropina(${v})" class="py-1.5 rounded-xl text-[11px] font-bold ${v === 0 ? 'bg-emerald-600 text-white' : 'bg-white border text-emerald-800'}">${v === 0 ? '$0' : `+$${v / 1000}k`}</button>`
        ).join('');
        pr.innerHTML = `<div class="flex justify-between"><span class="font-black text-emerald-900">🎁 Propina domiciliario (100% suya)</span><span class="text-[10px]">Opcional</span></div><div class="grid grid-cols-5 gap-1">${pBtns}<button type="button" id="cli-prop-custom" onclick="gpsSetPropina('custom')" class="py-1.5 rounded-xl text-[11px] font-bold bg-white border text-emerald-800">Otro $</button></div>`;
        ps.parentNode.parentNode.insertBefore(dv, ps.parentNode.nextSibling);
        ps.parentNode.parentNode.insertBefore(pr, dv.nextSibling);
        ps.addEventListener('change', () => dv.classList.toggle('hidden', ps.value !== 'Efectivo'));
      }
    }
    }

 function inyectarWidgets() {
    P.limpiarInicioYPins();
    if (!$('panel-cajero')) { const s = document.createElement('section'); s.id = 'panel-cajero'; s.className = 'hidden max-w-2xl mx-auto p-4 space-y-4'; document.body.appendChild(s); }
    inyectarCli();
    const gd = $('gped-detalle');
    if (gd && !$('ger-monto-compra')) {
      const gc = document.createElement('input'); gc.id = 'ger-monto-compra'; gc.type = 'number'; gc.min = '0'; gc.step = '1000';
      gc.placeholder = '💵 ¿Cuánto paga el moto en tienda/restaurante? ($)'; gc.className = 'w-full border border-blue-200 bg-blue-50 rounded-xl p-3 text-xs font-bold';
      gd.parentNode.insertBefore(gc, gd.nextSibling);
      const gm = document.createElement('select'); gm.id = 'ger-moto-directo'; gm.className = 'w-full border rounded-xl p-3 text-xs bg-white font-bold';
      gd.parentNode.insertBefore(gm, gc.nextSibling);
    }
    [['cli', 'form-cliente-pedido', 'ped-direccion', 'btn-pedir-cli'], ['ger', 'gview-nuevo', 'gped-direccion', null]].forEach(([k, fId, dId, bId]) => {
      const fm = $(fId), di = $(dId); if (!fm || !di || $(`${k}-mapa-gps`)) return;
      const wr = document.createElement('div'); wr.className = 'relative space-y-1'; di.parentNode.insertBefore(wr, di);
      const rw = document.createElement('div'); rw.className = 'flex gap-1.5'; di.className = 'flex-1 border rounded-xl p-3 text-sm bg-white'; di.placeholder = '🏁 Dirección entrega Villavicencio...'; rw.appendChild(di);
      const bg = document.createElement('button'); bg.type = 'button'; bg.className = 'bg-emerald-600 text-white font-bold px-3 rounded-xl text-xs whitespace-nowrap'; bg.textContent = '🏁 Mi GPS'; bg.onclick = () => gpsUsarActual(k, 'dest');
      rw.appendChild(bg); wr.appendChild(rw);
      const sg = document.createElement('div'); sg.id = `${k}-sug-dest`; sg.className = 'hidden bg-white border rounded-2xl shadow-xl max-h-48 overflow-y-auto z-30 relative'; wr.appendChild(sg);
      const bx = document.createElement('div'); bx.innerHTML = mapaHtml(k); fm.insertBefore(bx, bId ? $(bId) : fm.querySelector('button[type="submit"]'));
      P.hookAC(k, 'orig', `${k}-gps-orig-txt`); P.hookAC(k, 'dest', dId);
      if (k === 'ger') $('gped-valor')?.addEventListener('input', e => e.target.dataset.me = '1');
    });
    const pg = $('panel-gerente');
    if (pg && !$('ger-card-ub')) {
      const cd = document.createElement('div'); cd.id = 'ger-card-ub'; cd.className = 'bg-white p-4 rounded-3xl border shadow-sm space-y-3 text-xs';
      cd.innerHTML = `<div class="flex justify-between items-center gap-2"><div><p class="font-black">📍 GPS Tienda (Villavicencio)</p><p id="ger-gps-estado" class="text-[11px] text-slate-500"></p></div><button type="button" onclick="gpsGuardarTienda()" class="bg-blue-600 text-white font-bold px-3 py-2 rounded-xl">📡 Mi GPS</button></div>` +
        `<div class="bg-slate-50 border rounded-2xl p-3 space-y-2"><div class="flex justify-between"><span class="font-black">🤝 Acuerdo %</span><span id="ger-pct-moto-lbl" class="font-bold text-emerald-700">Moto: 80%</span></div><div class="flex gap-2 items-center"><label class="font-bold">Tu %:</label><input id="ger-pct-input" type="number" min="0" max="90" value="20" oninput="$('ger-pct-moto-lbl').textContent='Moto: '+(100-Math.min(90,Math.max(0,Number(this.value||0))))+'%'" class="w-20 border rounded-xl p-2 text-center font-black bg-white"><button type="button" onclick="gpsGuardarPorcentaje()" class="flex-1 bg-slate-900 text-white font-bold py-2 rounded-xl">💾 Guardar</button></div></div>` +
        `<div id="ger-trial-b" class="bg-indigo-50 text-indigo-900 p-2.5 rounded-xl font-bold"></div>` +
        `<div class="grid grid-cols-3 gap-1.5"><button type="button" onclick="gpsCompartirTiendaWA()" class="bg-green-50 text-green-700 font-bold py-2 rounded-xl">📲 WA</button><button type="button" onclick="sonarAlertaGerente()" class="bg-slate-100 font-bold py-2 rounded-xl">🔔 Tono</button><button type="button" onclick="gpsExportarCSV(empresaActual()?.id)" class="bg-emerald-50 text-emerald-700 font-bold py-2 rounded-xl">📊 Excel</button></div>`;
      pg.insertBefore(cd, pg.children[1]);
      const gn = document.createElement('div'); gn.id = 'ger-gan-pro'; gn.className = 'bg-gradient-to-br from-slate-900 to-emerald-950 text-white p-4 rounded-3xl space-y-2 text-xs'; pg.insertBefore(gn, cd.nextSibling);
      const ct = document.createElement('div'); ct.id = 'ger-corte-m'; ct.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs'; pg.insertBefore(ct, gn.nextSibling);
      const ab = document.createElement('div'); ab.id = 'ger-al-bases'; ab.className = 'hidden bg-red-50 border-2 border-red-300 p-4 rounded-3xl space-y-2 text-xs'; pg.insertBefore(ab, ct.nextSibling);
      const gvp = $('gview-pedidos'), cl = document.createElement('div'); cl.id = 'ger-cola-t'; cl.className = 'bg-white p-4 rounded-2xl border space-y-2 text-xs';
      const bq = document.createElement('input'); bq.id = 'ger-busq'; bq.type = 'text'; bq.placeholder = '🔎 Buscar pedido, cliente o barrio...'; bq.className = 'w-full border rounded-2xl px-3 py-2 text-xs bg-white'; bq.oninput = () => gpsFiltrarLista('ger-lista-pedidos', bq.value);
      gvp.insertBefore(bq, gvp.firstChild); gvp.insertBefore(cl, bq);
      const gvf = $('gview-flota');
      if (gvf && !$('ger-form-nm')) {
        const fm = document.createElement('form'); fm.id = 'ger-form-nm'; fm.onsubmit = gerCrearDomiciliario; fm.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs';
        fm.innerHTML = `<h4 class="font-black text-sm">➕ Contratar Domiciliario</h4><div class="grid grid-cols-2 gap-2"><input id="ger-nm-nombre" required placeholder="Nombre y Moto" class="border rounded-xl p-2"><input id="ger-nm-tel" type="tel" required placeholder="WhatsApp" class="border rounded-xl p-2"></div><input id="ger-nm-horario" required placeholder="Horario (8:00 AM - 6:00 PM)" class="w-full border rounded-xl p-2"><div class="grid grid-cols-2 gap-2"><input id="ger-nm-email" type="email" required placeholder="Correo" class="border rounded-xl p-2"><input id="ger-nm-pass" type="password" required minlength="6" placeholder="Contraseña" class="border rounded-xl p-2"></div><button type="submit" class="w-full bg-amber-500 font-black py-2.5 rounded-xl">Crear Domiciliario</button>`;
        gvf.insertBefore(fm, gvf.firstChild);
        const gpF = document.createElement('form'); gpF.id = 'ger-form-gp'; gpF.onsubmit = e => gpsRegistrarGP(e, 'gerente'); gpF.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs mt-3';
        gpF.innerHTML = `<h4 class="font-black text-sm">📝 Registrar Gasto o Préstamo</h4><div class="grid grid-cols-2 gap-2"><select id="ggp-tipo" class="border rounded-xl p-2 bg-white font-bold"><option value="prestamo">💵 Préstamo a Moto</option><option value="gasto">🧾 Gasto Operativo</option></select><select id="ggp-moto" class="border rounded-xl p-2 bg-white font-bold"></select></div><div class="grid grid-cols-2 gap-2"><input id="ggp-conc" required placeholder="Concepto" class="border rounded-xl p-2"><input id="ggp-monto" type="number" required min="100" step="500" placeholder="Valor ($)" class="border rounded-xl p-2 font-bold"></div><button type="submit" class="w-full bg-slate-900 text-white font-bold py-2 rounded-xl">Guardar</button><div id="ggp-lista" class="space-y-1 pt-1"></div>`;
        gvf.appendChild(gpF);
        const cf = document.createElement('div'); cf.id = 'ger-cli-frec'; cf.className = 'bg-white p-4 rounded-3xl border space-y-2 text-xs mt-3'; gvf.appendChild(cf);
      }
    }
    const pm = $('panel-moto');
    if (pm && !$('moto-tools')) {
      const bx = document.createElement('div'); bx.id = 'moto-tools'; bx.className = 'space-y-3';
      bx.innerHTML = `<div id="moto-hb-box" class="bg-white p-4 rounded-3xl border space-y-2 text-xs"></div><div id="moto-t-ban" class="bg-amber-50 border-2 border-amber-300 p-3 rounded-2xl text-xs font-bold"></div><div id="moto-c-dia" class="bg-white p-3.5 rounded-2xl border space-y-2 text-xs"></div><div id="moto-g-pro" class="bg-gradient-to-br from-slate-900 to-indigo-950 text-white p-4 rounded-3xl space-y-2 text-xs"></div><form onsubmit="gpsRegistrarGP(event,'moto')" class="bg-white p-3.5 rounded-3xl border space-y-2 text-xs"><p class="font-black">📝 Mis Gastos / Préstamos Hoy</p><div class="grid grid-cols-3 gap-1.5"><select id="mgp-tipo" class="border rounded-xl p-2 bg-white font-bold"><option value="gasto">⛽ Gasto</option><option value="prestamo">💵 Préstamo</option></select><input id="mgp-conc" required placeholder="Concepto" class="border rounded-xl p-2"><input id="mgp-monto" type="number" required min="100" step="500" placeholder="$ Valor" class="border rounded-xl p-2 font-bold"></div><button type="submit" class="w-full bg-slate-900 text-white font-bold py-2 rounded-xl">Registrar</button><div id="mgp-lista" class="space-y-1"></div></form><div class="grid grid-cols-2 gap-2 text-xs"><button type="button" onclick="sonarAlertaDomiciliario()" class="bg-slate-900 text-amber-300 font-bold py-2.5 rounded-xl">🔊 Tono Largo</button><button type="button" id="btn-moto-wakelock" onclick="toggleWakeLockMoto()" class="bg-white border font-bold py-2.5 rounded-xl">🌙 Pantalla Normal</button></div>`;
      pm.insertBefore(bx, pm.children[1]);
    }
  }
  function initMaps() { inyectarWidgets(); P.mkMap('cli', 'cli-mapa-gps'); P.mkMap('ger', 'ger-mapa-gps'); }
  window._dpInitMaps = initMaps;
  function precargarOrig(k, emp) { const s = P.gps[k]; if (emp?.gpsLat && emp?.gpsLng && !s.oLat) { s.oLat = emp.gpsLat; s.oLng = emp.gpsLng; const i = $(`${k}-gps-orig-txt`); if (i) i.value = emp.gpsDir || `Tienda: ${emp.nombre}`; P.drawMap(k, null); } }
  function renderAnuncio(cId) {
    const c = $(cId); if (!c) return; let b = c.querySelector('.g-anuncio-box');
    const txt = (state.config?.anuncioGlobal || '').trim(), ll = state.config?.recargoActivo ? `🌧️ Lluvia/Noche (+${formatoPesos(state.config.recargoMonto)})` : '';
    const msg = [ll, txt].filter(Boolean).join(' • '); if (!msg) { b?.remove(); return; }
    if (!b) { b = document.createElement('div'); b.className = 'g-anuncio-box bg-indigo-950 text-amber-300 px-4 py-2 rounded-2xl text-xs font-bold text-center'; c.insertBefore(b, c.firstChild); }
    b.textContent = `📢 ${msg}`;
  }
  function limpiarPins(card) {
    card.querySelectorAll('span, p, div').forEach(el => { if ((el.children.length === 0 || el.tagName === 'SPAN') && (el.textContent.includes('PIN de entrega') || el.textContent.includes('🔐 PIN:'))) el.innerHTML = '✅ Entrega directa'; });
    card.querySelectorAll('button').forEach(b => { if (b.textContent.includes('(PIN)')) b.textContent = '✅ Marcar Entregado'; });
  }
  function enriquecer(cId, modo) {
    const cont = $(cId); if (!cont) return;
    Array.from(cont.children).forEach(card => {
      limpiarPins(card);
      const ped = state.pedidos.find(p => card.textContent.includes(p.codigo + ' '));
      if (!ped || card.querySelector('.gps-badge-info')) return;
      if (modo === 'cliente' && ['entregado', 'cancelado'].includes(ped.estado)) {
        const ch = card.querySelector('input[id^="chat-inp-"]');
        if (ch?.parentNode) ch.parentNode.innerHTML = '<p class="text-[11px] font-bold text-slate-400">🔒 Entrega finalizada • Chat con repartidor cerrado</p>';
      }
      if (modo === 'moto_activo' || modo === 'moto_radar') {
        card.querySelectorAll('a[href*="wa.me"]').forEach(a => {
          const b = document.createElement('button'); b.type = 'button'; b.className = 'bg-emerald-50 text-emerald-700 font-bold py-2.5 rounded-xl text-xs border border-emerald-200'; b.textContent = '💬 Chat en Vivo';
          b.onclick = () => { const i = $(`chat-inp-${ped.id}-moto`); i?.scrollIntoView({ behavior: 'smooth', block: 'center' }); i?.focus(); };
          a.replaceWith(b);
        });
      } else { card.querySelectorAll('a[href^="https://wa.me/"]').forEach(a => { const w = fmtWa(ped.clienteTelefono); if (w) a.href = `https://wa.me/${w}`; }); }
      const emp = state.empresas.find(e => e.id === ped.empresaId), d = P.desglose(ped, emp), verP = modo !== 'gerente';
      const uO = ped.origenLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.origenLat},${ped.origenLng}` : null;
      const uD = ped.destinoLat ? `https://www.google.com/maps/dir/?api=1&destination=${ped.destinoLat},${ped.destinoLng}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ped.direccion + ', Villavicencio')}`;
      let alC = '';
      if (d.comp > 0) {
        if (modo === 'moto_radar' || modo === 'moto_activo') {
          const mb = motoMeta(currentUser, emp).baseTotal;
          alC = mb < d.comp ? `<div class="bg-red-600 text-white p-2 rounded-xl font-black text-[11px] animate-pulse">🚨 ¡SIN BASE! Pagar ${formatoPesos(d.comp)}, tienes ${formatoPesos(mb)}</div>` : `<div class="bg-blue-100 text-blue-900 p-2 rounded-xl font-bold text-[11px]">💵 Compra: ${formatoPesos(d.comp)} • ✅ Base alcanza</div>`;
        } else if (modo === 'gerente' && ped.estado === 'pendiente') {
          const c = colaTurnos(ped.empresaId), t1 = c.lib[0], ok = c.lib.filter(m => motoMeta(m, emp).baseTotal >= d.comp);
          alC = (t1 && motoMeta(t1, emp).baseTotal < d.comp) ? `<div class="bg-red-100 border border-red-300 text-red-900 p-2 rounded-xl font-bold text-[11px]">⚠️ NO ALCANZA BASE DE ${escapeHtml(t1.nombre)} ($${motoMeta(t1, emp).baseTotal} vs ${formatoPesos(d.comp)}). ${ok.length ? '✅ Sí: ' + ok.map(x => escapeHtml(x.nombre)).join(', ') : '🚨 Ninguno tiene base.'}</div>` : `<div class="bg-blue-100 text-blue-900 p-2 rounded-xl font-bold text-[11px]">🛒 Compra: ${formatoPesos(d.comp)}</div>`;
        } else alC = `<div class="bg-blue-50 text-blue-900 p-2 rounded-xl font-bold text-[11px]">🛒 Compra: ${formatoPesos(d.comp)}</div>`;
      }
      let sp = '';
      if (modo === 'gerente') sp = `<div class="bg-white/90 border rounded-xl p-2 flex justify-between text-[11px]"><span>🏢 Gerente (${d.pct}%): <strong>${formatoPesos(d.comG)}</strong></span><span>🏍️ Moto (${100 - d.pct}%): <strong class="text-emerald-700">${formatoPesos(d.ganM)}</strong></span></div>`;
      else if (modo === 'moto_activo' || modo === 'moto_radar') sp = `<div class="bg-white/90 border rounded-xl p-2 space-y-1 text-[11px]"><div class="flex justify-between"><span>🏍️ Tu parte (${100 - d.pct}%): <strong class="text-emerald-700">${formatoPesos(d.ganM)}</strong></span><span>🏢 Gerente: <strong>${formatoPesos(d.comG)}</strong></span></div>${d.prop > 0 ? `<div class="bg-amber-100 text-amber-950 font-black px-2 py-1 rounded-lg text-center">🎁 PROPINA 100% TUYA: +${formatoPesos(d.prop)}</div>` : ''}</div>`;
      else if (modo === 'cliente' && d.prop > 0) sp = `<div class="bg-white/90 border rounded-xl p-2 text-[11px] flex justify-between"><span>🎁 Propina domiciliario:</span><strong class="text-emerald-700">+${formatoPesos(d.prop)}</strong></div>`;
      const totM = verP ? d.totCli : d.totSP;
      const exH = (d.ext > 0 || d.merc > 0 || (verP && d.prop > 0)) ? `<div class="bg-white/90 border border-emerald-200 rounded-xl p-2 space-y-0.5 text-[11px]"><div class="flex justify-between"><span>💵 Domicilio:</span><strong>${formatoPesos(d.tar)}</strong></div>${d.merc > 0 ? `<div class="flex justify-between text-blue-800"><span>🛍️ Mercancía:</span><strong>${formatoPesos(d.merc)}</strong></div>` : ''}${d.ext > 0 ? `<div class="flex justify-between text-amber-800"><span>🧾 Pagado moto:</span><strong>+${formatoPesos(d.ext)}</strong></div>` : ''}${verP && d.prop > 0 ? `<div class="flex justify-between text-emerald-700"><span>🎁 Propina:</span><strong>+${formatoPesos(d.prop)}</strong></div>` : ''}<div class="flex justify-between text-sm font-black border-t pt-1"><span>💰 TOTAL:</span><span class="text-emerald-700">${formatoPesos(totM)}</span></div></div>` : '';
      let mf = '';
      if (modo === 'moto_activo') {
        const nm = escapeHtml(currentUser?.nombre || 'Moto').replace(/['"]/g, '');
        const ch = ['🏍️ Voy en camino', '📍 Ya estoy afuera', '🏢 En portería', '⏳ Llego en 5 min'].map(t => `<button type="button" onclick="gpsEnviarRapido('${ped.id}','moto','${nm}','${t}')" class="bg-white border font-bold px-2.5 py-1 rounded-full text-[10px] whitespace-nowrap">${t}</button>`).join('');
        mf = `<div class="bg-slate-900 text-slate-200 rounded-xl p-2 text-[10px] font-bold text-center">🔒 Chat activo solo mientras entregas este pedido</div><div class="flex gap-1 overflow-x-auto no-scrollbar">${ch}</div><div class="bg-amber-50 border-2 border-amber-300 rounded-xl p-2.5 space-y-2"><p class="text-[11px] font-black text-amber-900">⚠️ Si pagaste algo en recogida, regístralo aquí:</p><div class="grid grid-cols-2 gap-1.5"><input id="moto-gasto-${ped.id}" type="number" min="0" step="500" value="${d.ext || ''}" placeholder="Pagado ($)" class="border rounded-lg p-2 text-xs bg-white font-bold"><input id="moto-nota-${ped.id}" type="text" value="${escapeHtml(ped.notaPagoDomiciliario || '')}" placeholder="Nota" class="border rounded-lg p-2 text-xs bg-white"></div><button type="button" onclick="gpsRegistrarPagoMoto('${ped.id}')" class="w-full bg-amber-500 text-slate-950 font-black py-2 rounded-lg text-[11px]">💾 Registrar Pago</button></div>`;
      }
      let gt = '';
      if (modo === 'gerente') {
        const c = colaTurnos(ped.empresaId), b1 = (ped.estado === 'pendiente' && c.lib.length) ? `<button type="button" onclick="gpsAsignarSiguiente('${ped.id}')" class="flex-1 bg-blue-600 text-white font-black py-2 rounded-xl text-[11px]">⚡ Turno #1: ${escapeHtml(c.lib[0].nombre)}</button>` : '';
        gt = `<div class="flex gap-1.5">${b1}<button type="button" onclick="gpsCopiarTicket('${ped.id}')" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl text-[11px]">📋 Ticket</button></div>`;
      }
      const bGps = modo !== 'cliente' ? `<div class="grid grid-cols-2 gap-1.5">${uO ? `<a href="${uO}" target="_blank" class="bg-blue-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">📍 GPS Recogida</a>` : '<span class="bg-slate-200 text-slate-600 font-bold py-2 rounded-lg text-center text-[11px]">📍 En Tienda</span>'}<a href="${uD}" target="_blank" class="bg-emerald-600 text-white font-bold py-2 rounded-lg text-center text-[11px]">🏁 GPS Entrega</a></div>` : '';
      const b = document.createElement('div'); b.className = 'gps-badge-info mt-2.5 bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-xs space-y-2';
      b.innerHTML = `<div class="flex justify-between items-center gap-1 flex-wrap"><span>🛣️ <strong>${ped.distanciaKm || 0} km</strong> ${tBadge(ped)}</span><span class="font-black text-emerald-700">💵 ${formatoPesos(d.tar)}</span></div>${ped.origenTexto ? `<p class="text-[11px] text-slate-600">📍 Recogida: ${escapeHtml(ped.origenTexto)}</p>` : ''}${alC}${sp}${exH}${gt}${mf}${bGps}`;
      card.appendChild(b);
    });
  }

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

const oEC = window.enviarPedidoCliente;
  window.enviarPedidoCliente = async e => {
    e.preventDefault();
    await P.withLock('pedCli', 'btn-pedir-cli', async () => {
      const nom = $('ped-cliente')?.value.trim();
      const tel = $('ped-telefono')?.value.trim();
      if (nom) safeSet('domisaas_cli_nom', nom);
      if (tel) safeSet('domisaas_cli_tel', tel);
      const s = P.gps.cli;
      if (!s.dLat) {
        const d = P.normDir($('ped-direccion')?.value || '');
        if (d.length >= 4) {
          try {
            const q = encodeURIComponent(d + ', Villavicencio, Meta, Colombia');
            const u = 'https://nominatim.openstreetmap.org/search?format=json' +
              `&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${q}`;
            const r = await fetch(u), a = await r.json();
            if (a?.[0]) {
              s.dLat = Number(a[0].lat); s.dLng = Number(a[0].lon);
              await P.calcRuta('cli');
            }
          } catch (er) {}
        }
      }
      if (!s.dLat) return toast('📍 Ubica tu entrega con "🏁 Mi GPS" o mapa', 'warning');
      if (s.srv !== 'tienda' && !s.oLat) return toast('📍 Marca recogida', 'warning');
      await oEC(e);
      if (!$('ped-direccion')?.value) {
        gpsLimpiarRuta('cli');
        if (nom) $('ped-cliente').value = nom;
        if (tel) $('ped-telefono').value = tel;
      }
    });
  };

  const oCG = window.crearPedidoGerente;
  window.crearPedidoGerente = async e => {
    await oCG(e);
    if (!$('gped-direccion')?.value) gpsLimpiarRuta('ger');
  };

  const oDbS = window.dbSet;
  window.dbSet = async (col, id, data) => {
    if (col === 'pedidos') {
      const esG = !$('panel-gerente').classList.contains('hidden');
      const k = esG ? 'ger' : 'cli', s = P.gps[k];
      const tf = P.redMil(s.tar || P.cfgTar().min);
      const emp = state.empresas.find(e => e.id === data.empresaId);
      const mcId = esG ? 'ger-monto-compra' : 'cli-monto-compra';
      const mc = Math.max(0, Math.round(Number($(mcId)?.value || 0)));
      if (!esG) {
        const tg = s.srv === 'mandado' ? '[📦 Mandado] '
          : (s.srv === 'compra' ? '[🛍️ Compra] ' : '');
        const dv = (data.pago === 'Efectivo' && s.dev) ? ` • Devueltas ${s.dev}` : '';
        data.detalle = `${tg}${data.detalle}${dv}`;
        data.valor = tf; data.propina = Number(s.prop || 0);
      } else {
        if (!data.valor) data.valor = tf; data.propina = 0;
        const mDir = $('ger-moto-directo')?.value;
        if (mDir) {
          const mt = state.usuarios.find(u => u.id === mDir);
          if (mt) {
            data.repartidorId = mt.id;
            data.repartidorNombre = mt.nombre;
            data.estado = 'asignado';
          }
        }
      }
      data.montoCompra = mc; data.origenLat = s.oLat; data.origenLng = s.oLng;
      data.origenTexto = $(`${k}-gps-orig-txt`)?.value.trim() || '';
      data.destinoLat = s.dLat; data.destinoLng = s.dLng;
      data.distanciaKm = s.km || 0; data.tarifaDomicilio = tf;
      data.pagoDomiciliario = 0; data.notaPagoDomiciliario = '';
      data.totalCobroFinal = Number(data.valor || tf);
      data.pctGerente = P.getPct(emp);
    }
    return oDbS(col, id, data);
  };

  const oAM = window.aceptarPedidoMoto;
  window.aceptarPedidoMoto = async pId => {
    const p = state.pedidos.find(x => x.id === pId), emp = empresaActual();
    const mb = motoMeta(currentUser, emp).baseTotal;
    if (p && Number(p.montoCompra || 0) > 0 && mb < Number(p.montoCompra)) {
      if (!confirm(`🚨 ¡NO ALCANZA TU BASE!\nPagar: ${formatoPesos(p.montoCompra)} | Base: ${formatoPesos(mb)}.\n¿Aceptar igual?`)) return;
    }
    return oAM(pId);
  };

  const oAV = window.avanzarEstadoPedido;
  window.avanzarEstadoPedido = async (pId, est) => {
    if (est !== 'entregado') return oAV(pId, est);
    const p = state.pedidos.find(x => x.id === pId); if (!p) return;
    const d = P.desglose(p, state.empresas.find(e => e.id === p.empresaId));
    cierrePedId = pId; asegurarModalCierre();
    $('cierre-resumen-box').innerHTML =
      `<div class="bg-slate-900 text-white p-3.5 rounded-2xl text-center">` +
      `<p class="text-[10px] text-emerald-300 font-bold uppercase">Total a cobrar</p>` +
      `<p class="text-2xl font-black">${formatoPesos(d.totCli)}</p>` +
      `${d.prop > 0 ? `<p class="text-[10px] text-amber-300">Incluye ${formatoPesos(d.prop)} propina</p>` : ''}</div>` +
      `<div class="grid grid-cols-2 gap-1.5 text-center text-xs">` +
      `<div class="bg-blue-50 border p-2 rounded-xl"><p class="text-[10px] font-bold">🏢 Gerente</p><p class="font-black">${formatoPesos(d.pasarG)}</p></div>` +
      `<div class="bg-emerald-50 border p-2 rounded-xl"><p class="text-[10px] font-bold">🏍️ Moto</p><p class="font-black text-emerald-800">${formatoPesos(d.ganMP)}</p></div></div>` +
      `${d.ext === 0 ? '<div class="bg-amber-50 border border-amber-300 text-amber-900 p-2 rounded-xl text-[11px] font-bold text-center">⚠️ Si pagaste algo, cancela y regístralo primero.</div>' : ''}`;
    $('cierre-err').classList.add('hidden');
    $('modal-cierre-ok').classList.remove('hidden');
  };

  const oTO = window.toggleOnlineMoto;
  window.toggleOnlineMoto = async () => {
    const on = currentUser && !currentUser.online; let b = null;
    if (on) {
      const hoy = new Date().toDateString();
      const rep = currentUser.baseReportadaAt && new Date(currentUser.baseReportadaAt).toDateString() === hoy;
      const r = prompt('💵 ¿Con cuánta BASE arrancas hoy? (0 si no tienes)',
        rep ? String(currentUser.baseEfectivo || 0) : '0');
      if (r === null) return; b = Math.max(0, Math.round(Number(r || 0)));
    }
    await oTO();
    if (on && currentUser) {
      await dbUpdate('usuarios', currentUser.id, {
        ultimoEntregaAt: Date.now(), baseEfectivo: b,
        sinBaseAlerta: b <= 0, baseReportadaAt: Date.now()
      });
    }
  };

  const oRC = window.renderCliente;
  window.renderCliente = () => {
    const telG = safeGet('domisaas_cli_tel'); if (telG) P.buscarPorTel(telG);
    oRC(); inyectarWidgets(); renderAnuncio('panel-cliente');
    const emp = state.empresas.find(e => e.slug === currentTiendaSlug) || state.empresas[0];
    precargarOrig('cli', emp); enriquecer('lista-pedidos-cliente', 'cliente');
    setTimeout(() => P.gps.cli.map?.invalidateSize(), 200);
  };

 const oRG = window.renderGerente;
  window.renderGerente = () => {
    oRG(); inyectarWidgets(); renderAnuncio('panel-gerente');
    const emp = empresaActual(); if (!emp) return;
    const pct = P.getPct(emp), pi = $('ger-pct-input'), pl = $('ger-pct-moto-lbl');
    if (pi && document.activeElement !== pi) pi.value = pct;
    if (pl) pl.textContent = `Moto: ${100 - pct}%`;
    if ($('ger-gps-estado')) {
      $('ger-gps-estado').textContent = emp.gpsDir ? `📍 ${emp.gpsDir}`
        : (emp.gpsLat ? '✅ Guardado' : 'Sin GPS');
    }
    const com = Number(state.config?.comisionPorPedido || 1000);
    const rest = com > 0 ? Math.floor((emp.saldo || 0) / com) : 0;
    if ($('ger-trial-b')) $('ger-trial-b').textContent = `💳 Domicilios disponibles: ${rest} ($1.000 c/u)`;

    const per = P.periodos();
    const entA = state.pedidos.filter(p => p.empresaId === emp.id && p.estado === 'entregado');
    const sg = d => entA.filter(p => p.createdAt >= d).reduce((a, p) => a + P.desglose(p, emp).comG, 0);
    const cd = d => entA.filter(p => p.createdAt >= d).length;
    if ($('ger-gan-pro')) {
      $('ger-gan-pro').innerHTML = `<div class="flex justify-between">` +
        `<div><p class="text-[10px] uppercase text-emerald-300 font-bold">💎 Tus Ganancias (${pct}%)</p>` +
        `<p class="text-[11px] text-slate-300">Por toda tu flota</p></div>` +
        `<span class="bg-white/10 px-2 py-0.5 rounded-xl text-[10px]">${entA.length} tot.</span></div>` +
        `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">` +
        `<div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Hoy (${cd(per.hoy)})</p><p class="font-black text-emerald-400">${formatoPesos(sg(per.hoy))}</p></div>` +
        `<div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Semana (${cd(per.sem)})</p><p class="font-black text-amber-300">${formatoPesos(sg(per.sem))}</p></div>` +
        `<div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Quincena (${cd(per.qui)})</p><p class="font-black text-blue-300">${formatoPesos(sg(per.qui))}</p></div>` +
        `<div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Mes (${cd(per.mes)})</p><p class="font-black">${formatoPesos(sg(per.mes))}</p></div></div>`;
    }

    const flAll = state.usuarios.filter(u => u.rol === 'moto' && u.empresaId === emp.id);
    const fl = flAll.filter(u => u.activo !== false), pm = {};
    const gpsHoy = state.recargas.filter(r => r.tipo === 'gasto_prestamo' && r.empresaId === emp.id && r.createdAt >= per.hoy);
    entA.filter(p => p.createdAt >= per.hoy).forEach(p => {
      const k = p.repartidorNombre || 'Sin asignar', d = P.desglose(p, emp);
      if (!pm[k]) pm[k] = { c: 0, pa: 0, qu: 0, dm: 0, pr: 0, gs: 0 };
      pm[k].c++; pm[k].pa += d.pasarG; pm[k].qu += d.ganM; pm[k].dm += d.tar;
    });
    fl.forEach(m => {
      const mt = motoMeta(m, emp);
      if (mt.prest > 0) {
        if (!pm[m.nombre]) pm[m.nombre] = { c: 0, pa: 0, qu: 0, dm: 0, pr: 0, gs: 0 };
        pm[m.nombre].pr += mt.prest;
      }
    });
    gpsHoy.forEach(g => {
      const k = g.motoNombre || 'Flota';
      if (!pm[k]) pm[k] = { c: 0, pa: 0, qu: 0, dm: 0, pr: 0, gs: 0 };
      if (g.categoria === 'prestamo') pm[k].pr += Number(g.monto || 0); else pm[k].gs += Number(g.monto || 0);
    });
    const tp = Object.values(pm).reduce((a, v) => a + v.pa + v.pr, 0);
    if ($('ger-corte-m')) {
      $('ger-corte-m').innerHTML = `<div class="flex justify-between items-center"><span class="font-black">💼 Corte Hoy</span>` +
        `<div class="flex gap-2 items-center"><strong class="text-emerald-700">${formatoPesos(tp)}</strong>` +
        `<button type="button" onclick="gpsCopiarCorte()" class="bg-slate-900 text-white text-[10px] font-bold px-2 py-1 rounded-lg">📋 Copiar</button></div></div>` +
        (Object.entries(pm).map(([n, v]) =>
          `<div class="bg-slate-50 border p-2 rounded-2xl"><div class="flex justify-between font-bold">` +
          `<span>🏍️ ${escapeHtml(n)} (${v.c})</span><span>Dom: ${formatoPesos(v.dm)}</span></div>` +
          `<div class="flex justify-between text-[11px]"><span class="text-emerald-700 font-black">` +
          `🏢 Te pasa: ${formatoPesos(v.pa + v.pr)}${v.pr > 0 ? ` (+${formatoPesos(v.pr)} prést)` : ''}</span>` +
          `<span class="text-blue-700 font-bold">🏍️ Queda: ${formatoPesos(v.qu - v.gs)}</span></div></div>`
        ).join('') || '<p class="text-[11px] text-slate-400">Sin entregas hoy.</p>');
    }

    const sb = fl.filter(m => { const mt = motoMeta(m, emp); return m.online && !mt.solo && mt.baseTotal <= 0; });
    const ab = $('ger-al-bases');
    if (ab) {
      if (!sb.length) ab.classList.add('hidden');
      else {
        ab.classList.remove('hidden');
        ab.innerHTML = `<p class="font-black text-red-800">🚨 Repartidores SIN BASE hoy:</p>` +
          sb.map(m => `<div class="bg-white border border-red-200 rounded-2xl p-2 space-y-1.5">` +
            `<div class="flex justify-between"><strong>🏍️ ${escapeHtml(m.nombre)}</strong><span class="text-red-600 font-bold">$0</span></div>` +
            `<div class="grid grid-cols-2 gap-1"><button type="button" onclick="gpsPrestarBaseGerente('${m.id}')" class="bg-emerald-600 text-white font-bold py-1.5 rounded-xl">💵 Prestar Base</button>` +
            `<button type="button" onclick="gpsMarcarSoloSinCompra('${m.id}')" class="bg-amber-500 font-bold py-1.5 rounded-xl">🏷️ Sin Compra</button></div></div>`).join('');
      }
      if (prevSinB !== -1 && sb.length > prevSinB) sonarAlertaGerente(); prevSinB = sb.length;
    }

    document.querySelectorAll('#ger-lista-flota > div').forEach((card, i) => {
      const m = flAll[i]; if (!m || card.querySelector('.gf-ex')) return;
      const mt = motoMeta(m, emp), b = document.createElement('div');
      b.className = 'gf-ex w-full mt-2 pt-2 border-t text-[11px] space-y-1.5';
      b.innerHTML = `<div class="flex justify-between"><span>🕒 ${escapeHtml(mt.hor)}</span>` +
        `<span class="${mt.baseTotal > 0 ? 'text-emerald-700' : 'text-red-600'} font-black">💵 Base: ${formatoPesos(mt.baseTotal)}</span></div>` +
        `<div class="flex flex-wrap gap-1.5"><button type="button" onclick="gpsAsignarHorarioMoto('${m.id}')" class="bg-slate-900 text-white font-bold px-2 py-1 rounded-lg">🕒 Horario</button>` +
        `<button type="button" onclick="gpsPrestarBaseGerente('${m.id}')" class="bg-blue-600 text-white font-bold px-2 py-1 rounded-lg">💵 Base</button>` +
        `<button type="button" onclick="gpsMarcarSoloSinCompra('${m.id}')" class="bg-amber-100 font-bold px-2 py-1 rounded-lg">${mt.solo ? 'Normal' : '🏷️ Sin compra'}</button></div>`;
      card.classList.add('flex-wrap'); card.appendChild(b);
    });

    const gmD = $('ger-moto-directo');
    if (gmD) {
      const v = gmD.value;
      gmD.innerHTML = `<option value="">📡 Enviar a Cola/Radar (Libre)</option>` +
        fl.map(m => `<option value="${m.id}">${m.online ? '🟢' : '🔴'} ${escapeHtml(m.nombre)} (${formatoPesos(motoMeta(m, emp).baseTotal)})</option>`).join('');
      if (v) gmD.value = v;
    }
    const gmSel = $('ggp-moto');
    if (gmSel) {
      const v = gmSel.value;
      gmSel.innerHTML = `<option value="flota">🏢 Oficina / General</option>` +
        flAll.map(m => `<option value="${m.id}">🏍️ ${escapeHtml(m.nombre)}</option>`).join('');
      if (v) gmSel.value = v;
    }
    if ($('ggp-lista')) {
      $('ggp-lista').innerHTML = gpsHoy.slice(0, 8).map(g =>
        `<div class="flex justify-between bg-slate-50 p-1.5 rounded-lg text-[10px]">` +
        `<span>${g.categoria === 'prestamo' ? '💵 Prést' : '🧾 Gasto'} • <strong>${escapeHtml(g.motoNombre)}</strong> (${escapeHtml(g.concepto)})</span>` +
        `<strong>${formatoPesos(g.monto)}</strong></div>`).join('');
    }
    const cd = $('ger-cli-frec');
    if (cd) {
      const cm = {}; state.pedidos.filter(p => p.empresaId === emp.id).forEach(p => {
        const k = (p.clienteTelefono || p.clienteNombre || '').trim(); if (!k) return;
        if (!cm[k]) cm[k] = { n: p.clienteNombre, t: p.clienteTelefono, d: p.direccion, c: 0 }; cm[k].c++;
      });
      const lc = Object.values(cm).slice(0, 30);
      cd.innerHTML = `<h4 class="font-black text-sm">👥 Todos tus Clientes (${lc.length})</h4>` +
        (lc.map(c => `<div class="bg-slate-50 p-2 rounded-xl flex justify-between items-center">` +
          `<div><strong>${escapeHtml(c.n)}</strong> (${c.c} ped.)<p class="text-[10px] text-slate-500">📞 ${escapeHtml(c.t)} • ${escapeHtml(c.d)}</p></div>` +
          `<a href="https://wa.me/${fmtWa(c.t)}" target="_blank" class="bg-green-100 text-green-700 px-2 py-1 rounded-lg font-bold text-[10px]">💬</a></div>`).join('') || '<p class="text-slate-400">Vacío.</p>');
    }
    const cl = colaTurnos(emp.id);
    if ($('ger-cola-t')) {
      $('ger-cola-t').innerHTML = `<div class="flex justify-between"><span class="font-black">🚦 Cola Turnos</span><span>${cl.lib.length} libres</span></div>` +
        `<div class="flex gap-1.5 overflow-x-auto no-scrollbar">` +
        (cl.lib.map((m, i) => `<span class="px-2.5 py-1 rounded-xl font-bold whitespace-nowrap ${i === 0 ? 'bg-emerald-600 text-white' : 'bg-slate-100'}">${i === 0 ? '🥇 #1:' : `#${i + 1}`} ${escapeHtml(m.nombre)} (${formatoPesos(motoMeta(m, emp).baseTotal)})</span>`).join('') || '<span class="text-slate-400">Sin libres</span>') +
        cl.ruta.map(m => `<span class="px-2.5 py-1 rounded-xl font-bold whitespace-nowrap bg-blue-50 text-blue-700">🏍️ ${escapeHtml(m.nombre)}</span>`).join('') + `</div>`;
    }
    const pds = state.pedidos.filter(p => p.empresaId === emp.id && p.estado === 'pendiente').length;
    if (prevPend !== -1 && pds > prevPend) sonarAlertaGerente(); prevPend = pds;
    precargarOrig('ger', emp); enriquecer('ger-lista-pedidos', 'gerente');
    const bq = $('ger-busq'); if (bq?.value) gpsFiltrarLista('ger-lista-pedidos', bq.value);
    setTimeout(() => P.gps.ger.map?.invalidateSize(), 200);
  };

 const oRM = window.renderMoto;
  window.renderMoto = () => {
    oRM(); inyectarWidgets(); renderAnuncio('panel-moto');
    const emp = empresaActual(), pct = P.getPct(emp), hb = $('moto-hb-box'), mt = motoMeta(currentUser, emp);
    if (hb) {
      const foc = document.activeElement?.id === 'moto-base-input';
      const vI = foc ? document.activeElement.value : mt.basePropia;
      hb.innerHTML = `<div class="flex justify-between"><span>🕒 Horario: <strong>${escapeHtml(mt.hor)}</strong></span>` +
        `${mt.solo ? '<span class="bg-amber-100 px-2 rounded-full font-bold text-[10px]">🏷️ Sin compra</span>' : ''}</div>` +
        `<div class="flex gap-1.5 items-center pt-1 border-t"><label class="font-bold">💵 Base Propia:</label>` +
        `<input id="moto-base-input" type="number" min="0" step="5000" value="${vI}" class="flex-1 border rounded-xl p-2 font-black bg-slate-50">` +
        `<button type="button" onclick="gpsReportarBaseMoto()" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl">Guardar</button></div>` +
        `${mt.baseTotal <= 0 && !mt.solo ? '<p class="text-[11px] font-bold text-red-600">⚠️ Base $0 — Avisado al gerente</p>' : ''}` +
        `${mt.prest > 0 ? `<p class="text-[11px] font-bold text-blue-700">💼 Base prestada: ${formatoPesos(mt.prest)} (Total: ${formatoPesos(mt.baseTotal)})</p>` : ''}`;
    }
    const cl = colaTurnos(currentUser.empresaId), pos = cl.lib.findIndex(m => m.id === currentUser.id);
    if ($('moto-t-ban')) {
      $('moto-t-ban').textContent = pos === 0 ? `🥇 ¡TURNO #1! (${100 - pct}% tuyo / ${pct}% ger.)`
        : (pos > 0 ? `🚦 Turno #${pos + 1} de ${cl.lib.length} • Tu %: ${100 - pct}%`
          : (currentUser.online ? `🏍️ En ruta • Tu %: ${100 - pct}%` : '🔴 Conéctate'));
    }
    const per = P.periodos(), me = state.pedidos.filter(p => p.repartidorId === currentUser.id && p.estado === 'entregado');
    const eh = me.filter(p => p.createdAt >= per.hoy);
    const gpH = state.recargas.filter(r => r.tipo === 'gasto_prestamo' && r.motoId === currentUser.id && r.createdAt >= per.hoy);
    const prGP = gpH.filter(g => g.categoria === 'prestamo').reduce((a, g) => a + Number(g.monto || 0), 0);
    const gsGP = gpH.filter(g => g.categoria === 'gasto').reduce((a, g) => a + Number(g.monto || 0), 0);
    const paH = eh.reduce((a, p) => a + P.desglose(p, emp).pasarG, 0) + mt.prest + prGP;
    const quH = eh.reduce((a, p) => a + P.desglose(p, emp).ganMP, 0) - gsGP;
    const proH = eh.reduce((a, p) => a + P.desglose(p, emp).prop, 0);
    if ($('moto-c-dia')) {
      $('moto-c-dia').innerHTML = `<div class="flex justify-between font-black"><span>💼 Corte Hoy (${eh.length})</span><span>${100 - pct}%/${pct}%</span></div>` +
        `<div class="grid grid-cols-3 gap-2 text-center pt-1">` +
        `<div class="bg-emerald-50 p-2 rounded-xl"><p class="text-[9px] font-bold">🏍️ TE QUEDAS</p><p class="font-black text-emerald-700">${formatoPesos(quH)}</p></div>` +
        `<div class="bg-blue-50 p-2 rounded-xl"><p class="text-[9px] font-bold">🏢 AL GERENTE</p><p class="font-black text-blue-700">${formatoPesos(paH)}</p></div>` +
        `<div class="bg-amber-50 p-2 rounded-xl"><p class="text-[9px] font-bold">🎁 PROPINAS</p><p class="font-black text-amber-700">${formatoPesos(proH)}</p></div></div>`;
    }
    if ($('mgp-lista')) {
      $('mgp-lista').innerHTML = gpH.slice(0, 6).map(g =>
        `<div class="flex justify-between bg-slate-50 p-1.5 rounded-lg text-[10px]">` +
        `<span>${g.categoria === 'prestamo' ? '💵 Préstamo' : '⛽ Gasto'}: ${escapeHtml(g.concepto)}</span><strong>${formatoPesos(g.monto)}</strong></div>`
      ).join('');
    }
    const sm = d => me.filter(p => p.createdAt >= d).reduce((a, p) => a + P.desglose(p, emp).ganMP, 0);
    if ($('moto-g-pro')) {
      $('moto-g-pro').innerHTML = `<p class="text-[10px] uppercase text-amber-300 font-bold">💰 Tus Ganancias (${100 - pct}% + Propinas)</p>` +
        `<div class="grid grid-cols-3 gap-2 text-center">` +
        `<div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Semana</p><p class="font-black text-emerald-400">${formatoPesos(sm(per.sem))}</p></div>` +
        `<div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Quincena</p><p class="font-black text-amber-300">${formatoPesos(sm(per.qui))}</p></div>` +
        `<div class="bg-white/10 p-2 rounded-2xl"><p class="text-[10px]">Mes</p><p class="font-black">${formatoPesos(sm(per.mes))}</p></div></div>`;
    }
    const rc = state.pedidos.filter(p => p.empresaId === currentUser.empresaId && p.estado === 'pendiente').length;
    const mc = state.pedidos.filter(p => p.repartidorId === currentUser.id && ['asignado', 'en_camino'].includes(p.estado)).length;
    if ((prevRad !== -1 && rc > prevRad) || (prevMios !== -1 && mc > prevMios)) sonarAlertaDomiciliario();
    prevRad = rc; prevMios = mc;
    enriquecer('moto-mis-pedidos', 'moto_activo'); enriquecer('moto-radar-pedidos', 'moto_radar');
  };

  window.renderCajero = () => {
    const pc = $('panel-cajero'); if (!pc || !currentUser) return;
    const mv = state.recargas.filter(r => r.cajeroId === currentUser.id && r.tipo === 'movimiento_cajero');
    const debo = mv.filter(r => !r.liquidada).reduce((a, r) => a + Number(r.monto || 0), 0);
    const ap = new Set(state.recargas.filter(r => r.recargaOrigenId).map(r => r.recargaOrigenId));
    const sl = state.recargas.filter(r => r.estado === 'pendiente' && !ap.has(r.id));
    const focC = document.activeElement?.id === 'caj-mi-cuenta', valC = focC ? document.activeElement.value : (currentUser.cuentaBanco || '');
    pc.innerHTML = `<div class="bg-slate-900 text-white p-5 rounded-3xl space-y-3">` +
      `<div class="flex justify-between"><div><span class="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full font-bold">Cajero (Solo Sumar)</span>` +
      `<h2 class="text-xl font-black mt-1">👷 ${escapeHtml(currentUser.nombre)}</h2></div>` +
      `<div class="text-right"><p class="text-[10px] text-slate-400">Por entregar</p><p class="text-2xl font-black text-amber-400">${formatoPesos(debo)}</p></div></div>` +
      `<div class="bg-white/10 p-3 rounded-2xl text-xs space-y-1.5"><p class="font-bold">🏦 Pon tu cuenta para recibir recargas (Sucursal Virtual):</p>` +
      `<div class="flex gap-1.5"><input id="caj-mi-cuenta" value="${escapeHtml(valC)}" placeholder="Ej: Nequi 310 555 1234" class="flex-1 rounded-xl p-2 text-slate-900 font-bold">` +
      `<button type="button" onclick="cajeroGuardarMiCuenta()" class="bg-emerald-500 text-slate-950 font-black px-3 rounded-xl">Guardar</button></div></div></div>` +
      `<div class="bg-white p-4 rounded-3xl border space-y-2 text-xs"><h3 class="font-black text-sm">📥 Solicitudes (${sl.length})</h3>` +
      (sl.map(r => `<div class="bg-amber-50 border p-3 rounded-2xl flex justify-between items-center"><div><strong>${escapeHtml(r.empresaNombre)}</strong> • ${formatoPesos(r.monto)}<p class="text-[10px]">Ref: ${escapeHtml(r.referencia)}</p></div><button onclick="cajeroSumarSaldo('${r.empresaId}',${r.monto},'${r.id}')" class="bg-emerald-600 text-white font-bold px-3 py-2 rounded-xl">+ Sumar</button></div>`).join('') || '<p class="text-slate-400">Ninguna.</p>') + `</div>` +
      `<div class="bg-white p-4 rounded-3xl border space-y-2 text-xs"><h3 class="font-black text-sm">🏢 Empresas — Sumar Saldo</h3>` +
      state.empresas.map(e => `<div class="border rounded-2xl p-3 space-y-2"><div class="flex justify-between"><strong>${escapeHtml(e.nombre)}</strong><strong class="text-emerald-600">${formatoPesos(e.saldo)}</strong></div><div class="grid grid-cols-3 gap-1.5"><button onclick="cajeroSumarSaldo('${e.id}',20000)" class="bg-emerald-50 text-emerald-700 font-bold py-2 rounded-xl">+$20k</button><button onclick="cajeroSumarSaldo('${e.id}',50000)" class="bg-emerald-50 text-emerald-700 font-bold py-2 rounded-xl">+$50k</button><button onclick="cajeroSumarSaldo('${e.id}')" class="bg-slate-900 text-white font-bold py-2 rounded-xl">+ Otro</button></div></div>`).join('') + `</div>` +
      `<div class="bg-white p-4 rounded-3xl border space-y-2 text-xs"><h3 class="font-black text-sm">🧾 Movimientos (No eliminables)</h3>` +
      (mv.slice(0, 15).map(m => `<div class="flex justify-between bg-slate-50 p-2 rounded-xl"><div><strong>${escapeHtml(m.empresaNombre)}</strong> +${formatoPesos(m.monto)}<p class="text-[10px] text-slate-500">${escapeHtml(m.referencia)}</p></div><span class="text-[10px] font-bold">${m.liquidada ? '✅ Liquidado' : '⏳ Pendiente'}</span></div>`).join('') || '<p class="text-slate-400">Sin movimientos.</p>') + `</div>`;
  };

  const oRA2 = window.renderAdmin;
  window.renderAdmin = () => {
    oRA2();
    const cfg = P.cfgTar();
    const mv = state.pedidos.filter(p => p.estado === 'entregado').reduce((a, p) => a + Number(p.tarifaDomicilio || p.valor || 0), 0);
    const pr = state.pedidos.filter(p => p.estado === 'entregado').reduce((a, p) => a + Number(p.propina || 0), 0);
    const cjs = state.usuarios.filter(u => u.rol === 'cajero'), mcj = state.recargas.filter(r => r.tipo === 'movimiento_cajero');
    let eb = $('adm-pro-tools');
    if (!eb) {
      eb = document.createElement('div'); eb.id = 'adm-pro-tools'; eb.className = 'space-y-4 text-xs';
      eb.innerHTML = `<div id="adm-dyn-stats"></div>` +
        `<form onsubmit="admCrearEmpresa(event)" class="bg-white p-4 rounded-3xl border space-y-2">` +
        `<p class="font-black text-sm">🏢 Crear Empresa + Gerente (Solo SuperAdmin)</p>` +
        `<div class="grid grid-cols-2 gap-2"><input id="adm-ne-negocio" required placeholder="Empresa" class="border rounded-xl p-2"><input id="adm-ne-gerente" required placeholder="Gerente" class="border rounded-xl p-2"><input id="adm-ne-clave" required placeholder="Clave Equipo" class="border rounded-xl p-2 uppercase"><input id="adm-ne-email" type="email" required placeholder="Correo" class="border rounded-xl p-2"><input id="adm-ne-pass" type="password" required minlength="6" placeholder="Contraseña" class="border rounded-xl p-2"><input id="adm-ne-saldo" type="number" min="0" step="1000" value="0" placeholder="Saldo inicial ($)" class="border rounded-xl p-2 font-bold"></div>` +
        `<button type="submit" class="w-full bg-emerald-600 text-white font-bold py-2.5 rounded-xl">Crear Empresa</button></form>` +
        `<div class="bg-white p-4 rounded-3xl border space-y-2"><div id="adm-caj-dyn"></div><form onsubmit="admCrearCajero(event)" class="pt-2 border-t grid grid-cols-2 gap-2"><input id="adm-nc-nombre" required placeholder="Nombre Cajero" class="border rounded-xl p-2"><input id="adm-nc-cuenta" required placeholder="Cuenta inicial" class="border rounded-xl p-2"><input id="adm-nc-email" type="email" required placeholder="Correo" class="border rounded-xl p-2"><input id="adm-nc-pass" type="password" required minlength="6" placeholder="Contraseña" class="border rounded-xl p-2"><button type="submit" class="col-span-2 bg-indigo-600 text-white font-bold py-2.5 rounded-xl">Registrar Cajero</button></form></div>`;
      $('panel-admin').insertBefore(eb, $('panel-admin').children[1]);
    }
    const stD = $('adm-dyn-stats');
    if (stD && !stD.contains(document.activeElement)) {
      stD.innerHTML = `<div class="bg-white p-4 rounded-3xl border space-y-3">` +
        `<div class="flex flex-wrap justify-between gap-2"><div><p class="font-black text-sm">⚡ Control Villavicencio</p><p class="text-[11px]">Doms: <strong class="text-emerald-600">${formatoPesos(mv)}</strong> • 🎁 Propinas: <strong class="text-amber-600">${formatoPesos(pr)}</strong></p></div>` +
        `<div class="flex gap-1.5"><button onclick="admToggleRecargo()" class="px-3 py-2 rounded-xl font-bold ${cfg.rec > 0 ? 'bg-amber-500' : 'bg-slate-900 text-white'}">${cfg.rec > 0 ? `🌧️ +${formatoPesos(cfg.rec)}` : '☀️ Normal'}</button><button onclick="gpsExportarCSV(null)" class="bg-emerald-600 text-white font-bold px-3 py-2 rounded-xl">📊 Excel</button></div></div>` +
        `<div class="grid grid-cols-3 gap-2 pt-2 border-t"><input id="adm-tar-min" type="number" value="${cfg.min}" class="border rounded-xl p-2 font-bold"><input id="adm-tar-km" type="number" value="${cfg.km}" class="border rounded-xl p-2 font-bold"><button onclick="admGuardarTarifas()" class="bg-indigo-600 text-white font-bold rounded-xl">💾 Tarifas</button></div>` +
        `<div class="flex gap-1.5"><input id="adm-medios-txt" value="${escapeHtml(state.config?.datosBanco || '')}" placeholder="🏦 Medios de pago oficiales..." class="flex-1 border rounded-xl px-3 py-2"><button onclick="admGuardarMediosPago()" class="bg-blue-600 text-white font-bold px-3 py-2 rounded-xl">Medios Pago</button></div>` +
        `<div class="flex gap-1.5"><input id="adm-anuncio-txt" value="${escapeHtml(state.config?.anuncioGlobal || '')}" placeholder="📢 Anuncio global..." class="flex-1 border rounded-xl px-3 py-2"><button onclick="admGuardarAnuncio()" class="bg-slate-900 text-white font-bold px-3 py-2 rounded-xl">Enviar</button></div></div>`;
    }
    const cjD = $('adm-caj-dyn');
    if (cjD) {
      const cjH = cjs.map(c => {
        const p = mcj.filter(r => r.cajeroId === c.id && !r.liquidada), debe = p.reduce((a, r) => a + Number(r.monto || 0), 0), totC = mcj.filter(r => r.cajeroId === c.id).reduce((a, r) => a + Number(r.monto || 0), 0);
        return `<div class="bg-slate-50 border rounded-2xl p-3 space-y-2"><div class="flex justify-between"><div><strong>👷 ${escapeHtml(c.nombre)}</strong> (${escapeHtml(c.email)})<p class="text-[10px]">🏦 ${escapeHtml(c.cuentaBanco || 'Sin cuenta')} • Histórico: ${formatoPesos(totC)}</p></div><div class="text-right"><p class="text-[10px]">Por cobrar:</p><strong class="text-red-600 text-sm">${formatoPesos(debe)}</strong></div></div>` +
          `<div class="flex flex-wrap gap-1.5"><button onclick="admLiquidarCajero('${c.id}')" class="bg-emerald-600 text-white px-2.5 py-1 rounded-lg font-bold">✅ Cobrar Corte (${p.length})</button><button onclick="adminToggleUsuario('${c.id}')" class="ml-auto ${c.activo !== false ? 'bg-red-600' : 'bg-emerald-600'} text-white px-2.5 py-1 rounded-lg font-bold">${c.activo !== false ? '🔒 Bloquear' : 'Activar'}</button></div></div>`;
      }).join('');
      cjD.innerHTML = `<p class="font-black text-sm mb-2">👷 Cajeros (${cjs.length}) • Saldos cargados</p>${cjH || '<p class="text-slate-400">Sin cajeros.</p>'}`;
    }
    document.querySelectorAll('#aview-empresas > div').forEach((card, i) => {
      const emp = state.empresas[i]; if (!emp || card.querySelector('.adm-ee')) return;
      const c = Number(state.config?.comisionPorPedido || 1000), rs = c > 0 ? Math.floor((emp.saldo || 0) / c) : 0;
      const b = document.createElement('div'); b.className = 'adm-ee flex flex-wrap gap-1.5 pt-2 border-t text-[11px]';
      b.innerHTML = `<span class="bg-indigo-50 text-indigo-800 font-bold px-2 py-1 rounded-lg">💳 Cupos: ${rs} • Ger ${P.getPct(emp)}%</span><button onclick="admRecargaCustom('${emp.id}')" class="bg-blue-600 text-white font-bold px-2 py-1 rounded-lg">💵 Recargar</button><button onclick="abrirPortalCliente('${escapeHtml(emp.slug)}')" class="bg-slate-100 font-bold px-2 py-1 rounded-lg">👁️ Ver</button>`;
      card.appendChild(b);
    });
    document.querySelectorAll('#aview-usuarios > div').forEach((card, i) => {
      const u = state.usuarios[i]; if (!u || card.querySelector('.adm-ui')) return;
      if (u.rol === 'moto') { const p = document.createElement('p'); p.className = 'adm-ui text-[10px] text-slate-500'; p.textContent = `🕒 ${motoMeta(u, state.empresas.find(e => e.id === u.empresaId)).hor} • 💵 ${formatoPesos(u.baseEfectivo || 0)}`; card.children[0]?.appendChild(p); }
      else if (u.rol === 'cajero') { const p = document.createElement('p'); p.className = 'adm-ui text-[10px] text-indigo-600'; p.textContent = `🏦 ${u.cuentaBanco || ''}`; card.children[0]?.appendChild(p); }
    });
    document.querySelectorAll('#aview-pedidos > div').forEach((card, i) => {
      limpiarPins(card); const p = state.pedidos[i]; if (!p) return;
      if ((p.propina > 0 || p.montoCompra > 0) && !card.querySelector('.adm-pt')) { const t = document.createElement('p'); t.className = 'adm-pt text-[10px] font-bold text-emerald-700'; t.textContent = `${p.montoCompra > 0 ? `🛒 ${formatoPesos(p.montoCompra)} ` : ''}${p.propina > 0 ? `🎁 Propina: ${formatoPesos(p.propina)}` : ''}`; card.children[0]?.appendChild(t); }
      if (!card.querySelector('.adm-cp') && ['pendiente', 'asignado'].includes(p.estado)) { const b = document.createElement('button'); b.className = 'adm-cp ml-2 text-[10px] bg-red-50 text-red-600 font-bold px-2 py-1 rounded-lg'; b.textContent = 'Cancelar'; b.onclick = () => cancelarPedido(p.id); card.appendChild(b); }
    });
  };

  setInterval(() => {
    if (!currentUser) return;
    if (currentUser.rol === 'gerente' && state.pedidos.some(p => p.empresaId === currentUser.empresaId && p.estado === 'pendiente')) sonarAlertaGerente();
    if (currentUser.rol === 'moto' && (state.pedidos.some(p => p.empresaId === currentUser.empresaId && p.estado === 'pendiente') || state.pedidos.some(p => p.repartidorId === currentUser.id && ['asignado', 'en_camino'].includes(p.estado)))) sonarAlertaDomiciliario();
    if (!['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) renderAll();
  }, 30000);

  const oTG = window.cambiarTabGerente;
  window.cambiarTabGerente = t => { oTG(t); if (t === 'nuevo') setTimeout(() => { P.mkMap('ger', 'ger-mapa-gps'); P.gps.ger.map?.invalidateSize(); }, 150); };
  window.addEventListener('DOMContentLoaded', () => setTimeout(() => { P.limpiarInicioYPins(); initMaps(); }, 150));
})();

