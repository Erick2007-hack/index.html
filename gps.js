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
    const cont = document.getElementById(containerId); if (!cont) return;
    let box = cont.querySelector('.global-anuncio-box');
    const txt = (state.config?.anuncioGlobal || '').trim();
    const lluvia = state.config?.recargoActivo ? `🌧️ Tarifa ${state.config.recargoMotivo || 'Especial'} activa (+${formatoPesos(state.config.recargoMonto)})` : '';
    const msg = [lluvia, txt].filter(Boolean).join(' • ');
    if (!msg) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.className = 'global-anuncio-box bg-indigo-950 text-amber-300 px-4 py-2.5 rounded-2xl text-xs font-bold text-center shadow-sm'; cont.insertBefore(box, cont.firstChild); }
    box.textContent = `📢 ${msg}`;
  }

  function inyectarWidgets() {
    // OCULTAR registro público de Empresas y Repartidores (solo Admin crea empresas, solo Gerente crea motos)
    const tabG = document.getElementById('tab-reg-gerente'), tabM = document.getElementById('tab-reg-moto'), tabL = document.getElementById('tab-login');
    if (tabG && !tabG.classList.contains('hidden')) {
      tabG.classList.add('hidden'); tabM?.classList.add('hidden');
      if (tabL && tabL.parentNode) tabL.parentNode.className = 'grid grid-cols-1 border-b text-xs font-bold bg-slate-50';
      document.getElementById('form-reg-gerente')?.classList.add('hidden');
      document.getElementById('form-reg-moto')?.classList.add('hidden');
      document.getElementById('form-login')?.classList.remove('hidden');
    }

    // Crear Panel del Cajero si no existe
    if (!document.getElementById('panel-cajero')) {
      const sec = document.createElement('section');
      sec.id = 'panel-cajero'; sec.className = 'hidden max-w-2xl mx-auto p-4 space-y-4 animate-fade';
      document.body.appendChild(sec);
    }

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
      srvBox.innerHTML = `<button type="button" id="cli-srv-tienda" onclick="gpsSetServicio('tienda')" class="py-2.5 px-2 rounded-xl text-[11px] font-black bg-slate-900 text-white shadow-sm">🍔 Restaurante</button><button type="button" id="cli-srv-mandado" onclick="gpsSetServicio('mandado')" class="py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600">📦 Mandado</button><button type="button" id="cli-srv-compra" onclick="gpsSetServicio('compra')" class="py-2.5 px-2 rounded-xl text-[11px] font-bold bg-slate-100 text-slate-600">🛍️ Compra</button>`;
      cliCard.insertBefore(srvBox, document.getElementById('form-cliente-pedido'));

      const cNom = safeGet('domisaas_cli_nom'), cTel = safeGet('domisaas_cli_tel');
      if (cNom && document.getElementById('ped-cliente')) document.getElementById('ped-cliente').value = cNom;
      if (cTel && document.getElementById('ped-telefono')) document.getElementById('ped-telefono').value = cTel;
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
      lockBox.innerHTML = `<span class="text-[9px] font-bold uppercase text-emerald-700">🔒 Tarifa Domicilio (GPS)</span><strong id="cli-tarifa-fija-lbl" class="text-sm font-black text-emerald-800">${formatoPesos(cfg.min + cfg.recargo)}</strong>`;
      pedVal.parentNode.insertBefore(lockBox, pedVal);
    }

    const detCli = document.getElementById('ped-detalle');
    if (detCli && !document.getElementById('cli-chips-notas')) {
      const chips = document.createElement('div');
      chips.id = 'cli-chips-notas'; chips.className = 'flex gap-1.5 overflow-x-auto no-scrollbar py-1';
      chips.innerHTML = ['🏢 Portería', '🏠 Casa', '🚪 Tocar timbre', '📞 Llamar al llegar', '⚠️ Frágil'].map(t => `<button type="button" onclick="gpsAddNota('${t}')" class="bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap">+ ${t}</button>`).join('');
      detCli.parentNode.insertBefore(chips, detCli.nextSibling);

      // Campo de cuánto hay que pagar en restaurante / compra (para validar Base del repartidor)
      const compraBox = document.createElement('div');
      compraBox.className = 'bg-blue-50 border border-blue-200 rounded-xl p-2.5 space-y-1 text-xs';
      compraBox.innerHTML = `<label class="block font-bold text-blue-900 text-[11px]">💵 ¿El domiciliario debe pagar el pedido en tienda/restaurante? ($)</label><input id="cli-monto-compra" type="number" min="0" step="1000" placeholder="Ej: 50000 (Deja vacío si ya pagaste o es solo envío)" class="w-full border border-blue-200 rounded-lg p-2 text-xs bg-white font-bold">`;
      chips.parentNode.insertBefore(compraBox, chips.nextSibling);

      const pagoSel = document.getElementById('ped-pago');
      if (pagoSel) {
        const devBox = document.createElement('div');
        devBox.id = 'cli-box-devuelta'; devBox.className = 'bg-amber-50 border border-amber-200 rounded-xl p-2 flex items-center justify-between gap-2 text-[11px]';
        devBox.innerHTML = `<span class="font-bold text-amber-900">💵 ¿Devueltas de? (Efectivo al repartidor)</span><select onchange="gpsSetDevuelta(this.value)" class="bg-white border rounded-lg px-2 py-1 text-xs font-bold"><option value="">Pago exacto</option><option value="$20.000">Billete $20.000</option><option value="$50.000">Billete $50.000</option><option value="$100.000">Billete $100.000</option></select>`;

        const propBox = document.createElement('div');
        propBox.id = 'cli-box-propina'; propBox.className = 'bg-emerald-50 border border-emerald-200 rounded-2xl p-2.5 space-y-1.5 text-xs';
        propBox.innerHTML = `<div class="flex justify-between items-center"><span class="font-black text-emerald-900">🎁 Propina para tu domiciliario (100% suya)</span><span class="text-[10px] text-emerald-700 font-bold">Opcional</span></div>
          <div class="grid grid-cols-5 gap-1">
            <button type="button" id="cli-prop-0" onclick="gpsSetPropina(0)" class="py-1.5 px-2 rounded-xl text-[11px] font-black bg-emerald-600 text-white shadow-sm">$0</button>
            <button type="button" id="cli-prop-2000" onclick="gpsSetPropina(2000)" class="py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white border border-emerald-200 text-emerald-800">+$2k</button>
            <button type="button" id="cli-prop-3000" onclick="gpsSetPropina(3000)" class="py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white border border-emerald-200 text-emerald-800">+$3k</button>
            <button type="button" id="cli-prop-5000" onclick="gpsSetPropina(5000)" class="py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white border border-emerald-200 text-emerald-800">+$5k</button>
            <button type="button" id="cli-prop-custom" onclick="gpsSetPropina('custom')" class="py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white border border-emerald-200 text-emerald-800">Otro $</button>
          </div>`;

        pagoSel.parentNode.parentNode.insertBefore(devBox, pagoSel.parentNode.nextSibling);
        pagoSel.parentNode.parentNode.insertBefore(propBox, devBox.nextSibling);
        pagoSel.addEventListener('change', () => devBox.classList.toggle('hidden', pagoSel.value !== 'Efectivo'));
      }
    }

    const gerDet = document.getElementById('gped-detalle');
    if (gerDet && !document.getElementById('ger-monto-compra')) {
      const gComp = document.createElement('input');
      gComp.id = 'ger-monto-compra'; gComp.type = 'number'; gComp.min = '0'; gComp.step = '1000';
      gComp.placeholder = '💵 ¿Cuánto debe pagar el moto en tienda/restaurante? ($ opcional)';
      gComp.className = 'w-full border border-blue-200 bg-blue-50 rounded-xl p-3 text-xs font-bold';
      gerDet.parentNode.insertBefore(gComp, gerDet.nextSibling);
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

    const panelGer = document.getElementById('panel-gerente');
    if (panelGer && !document.getElementById('ger-card-ubicacion')) {
      const card = document.createElement('div');
      card.id = 'ger-card-ubicacion'; card.className = 'bg-white p-4 rounded-3xl border shadow-sm space-y-3 text-xs';
      card.innerHTML = `
        <div class="flex justify-between items-center gap-2">
          <div><p class="font-black text-slate-800">📍 GPS Recogida Tienda (Villavicencio)</p><p id="ger-gps-estado" class="text-[11px] text-slate-500">Guarda el punto exacto de tu negocio</p></div>
          <button type="button" onclick="gpsGuardarTienda()" class="bg-blue-600 text-white font-bold px-3 py-2 rounded-xl whitespace-nowrap">📡 Mi GPS</button>
        </div>
        <div class="bg-slate-50 border border-slate-200 rounded-2xl p-3 space-y-2">
          <div class="flex justify-between items-center"><span class="font-black text-slate-800">🤝 Acuerdo % con Domiciliarios</span><span id="ger-pct-moto-lbl" class="text-[11px] font-bold text-emerald-700">Moto gana: 80%</span></div>
          <div class="flex gap-2 items-center"><label class="text-[11px] text-slate-600 font-bold">Tu % Gerente:</label><input id="ger-pct-input" type="number" min="0" max="90" value="20" oninput="document.getElementById('ger-pct-moto-lbl').textContent='Moto gana: '+(100-Math.min(90,Math.max(0,Number(this.value||0))))+'%'" class="w-20 border rounded-xl p-2 text-center font-black bg-white"><button type="button" onclick="gpsGuardarPorcentaje()" class="flex-1 bg-slate-900 text-white font-bold py-2 rounded-xl">💾 Guardar Acuerdo</button></div>
        </div>
        <div id="ger-trial-banner" class="hidden bg-indigo-50 border border-indigo-200 text-indigo-900 p-2.5 rounded-xl font-bold flex justify-between items-center"></div>
        <div class="grid grid-cols-3 gap-1.5 pt-1">
          <button type="button" onclick="gpsCompartirTiendaWA()" class="bg-green-50 text-green-700 border border-green-200 font-bold py-2 rounded-xl">📲 Enviar WA</button>
          <button type="button" onclick="sonarAlertaGerente()" class="bg-slate-100 text-slate-800 font-bold py-2 rounded-xl">🔔 Tono</button>
          <button type="button" onclick="gpsExportarCSV(empresaActual()?.id)" class="bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold py-2 rounded-xl">📊 CSV</button>
        </div>`;
      panelGer.insertBefore(card, panelGer.children[1]);

      const ganDiv = document.createElement('div');
      ganDiv.id = 'ger-ganancias-pro'; ganDiv.className = 'bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950 text-white p-4 rounded-3xl shadow-lg space-y-3 text-xs';
      panelGer.insertBefore(ganDiv, card.nextSibling);

      const corteDiv = document.createElement('div');
      corteDiv.id = 'ger-corte-motos'; corteDiv.className = 'bg-white p-4 rounded-3xl border shadow-sm space-y-2 text-xs';
      panelGer.insertBefore(corteDiv, ganDiv.nextSibling);

      const alertaBaseDiv = document.createElement('div');
      alertaBaseDiv.id = 'ger-alerta-bases'; alertaBaseDiv.className = 'hidden bg-red-50 border-2 border-red-300 p-4 rounded-3xl space-y-2 text-xs';
      panelGer.insertBefore(alertaBaseDiv, corteDiv.nextSibling);

      const colaDiv = document.createElement('div');
      colaDiv.id = 'ger-cola-turnos'; colaDiv.className = 'bg-white p-4 rounded-2xl border shadow-sm space-y-2 text-xs';
      const busqGer = document.createElement('input');
      busqGer.id = 'ger-buscar-txt'; busqGer.type = 'text'; busqGer.placeholder = '🔎 Buscar pedido por código, cliente o barrio...';
      busqGer.className = 'w-full border rounded-2xl px-3.5 py-2.5 text-xs bg-white shadow-sm';
      busqGer.oninput = () => gpsFiltrarLista('ger-lista-pedidos', busqGer.value);
      const gviewPed = document.getElementById('gview-pedidos');
      gviewPed.insertBefore(busqGer, gviewPed.firstChild);
      gviewPed.insertBefore(colaDiv, busqGer);

      // Formulario exclusivo para que el Gerente contrate/registre a sus Domiciliarios
      const gviewFlota = document.getElementById('gview-flota');
      if (gviewFlota && !document.getElementById('ger-form-nuevo-moto')) {
        const fMoto = document.createElement('form');
        fMoto.id = 'ger-form-nuevo-moto';
        fMoto.onsubmit = e => gerCrearDomiciliario(e);
        fMoto.className = 'bg-white p-4 rounded-3xl border shadow-sm space-y-2.5 text-xs';
        fMoto.innerHTML = `
          <h4 class="font-black text-sm text-slate-900">➕ Contratar / Registrar Domiciliario</h4>
          <div class="grid grid-cols-2 gap-2">
            <input id="ger-nm-nombre" type="text" required placeholder="Nombre y Moto" class="border rounded-xl p-2.5">
            <input id="ger-nm-tel" type="tel" required placeholder="WhatsApp" class="border rounded-xl p-2.5">
          </div>
          <input id="ger-nm-horario" type="text" required placeholder="Horario (Ej: 8:00 AM - 6:00 PM)" class="w-full border rounded-xl p-2.5">
          <div class="grid grid-cols-2 gap-2">
            <input id="ger-nm-email" type="email" required placeholder="Correo acceso" class="border rounded-xl p-2.5">
            <input id="ger-nm-pass" type="password" required minlength="6" placeholder="Contraseña (mín 6)" class="border rounded-xl p-2.5">
          </div>
          <button type="submit" class="w-full bg-amber-500 hover:bg-amber-600 text-slate-950 font-black py-2.5 rounded-xl shadow-sm">Crear Domiciliario en mi Flota</button>`;
        gviewFlota.insertBefore(fMoto, gviewFlota.firstChild);

        const cliDirDiv = document.createElement('div');
        cliDirDiv.id = 'ger-clientes-frecuentes'; cliDirDiv.className = 'bg-white p-4 rounded-3xl border shad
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
      const notas = [880,1175,880,1175,1397,1175,1397,1568,880,1397,1568];
      notas.forEach((f, i) => {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t + i * 0.26);
        g.gain.setValueAtTime(0.32, t + i * 0.26);
        g.gain.exponentialRampToValueAtTime(0.01, t + i * 0.26 + 0.24);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(t + i * 0.26); osc.stop(t + i * 0.26 + 0.25);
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
      toast('⚡ Radar activo: no se apagará la pantalla', 'success');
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
      const r1 = await fetch(
        `https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}`
      );
      const d1 = await r1.json();
      if (d1.features?.[0]) {
        const txt = formatearFeaturePhoton(d1.features[0]).completo;
        if (txt) return txt;
      }
    } catch (e) {}
    try {
      const r2 = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
      );
      const d2 = await r2.json();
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
      Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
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
          <strong class="text-slate-800">Mín. ${formatoPesos(cfg.min + cfg.recargo)}</strong>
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
      const url = `https://router.project-osrm.org/route/v1/driving/` +
        `${s.oLng},${s.oLat};${s.dLng},${s.dLat}?overview=full&geometries=geojson`;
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
          Mín. ${formatoPesos(cfg.min)} • ${formatoPesos(cfg.km)}/km
          ${cfg.recargo > 0 ? `• ⚡ +${formatoPesos(cfg.recargo)}` : ''}
        </p>
        ${fuera ? '<p class="text-[10px] font-bold text-amber-700 mt-1">⚠️ Punto fuera del casco urbano.</p>' : ''}`;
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
        window.gpsLimpiarRuta = function (ctxKey) {
    const s = gpsState[ctxKey], cfg = getTarifaCfg();
    s.dLat = null; s.dLng = null; s.km = 0; s.min = 0;
    s.tarifa = cfg.min + cfg.recargo; s.propina = 0; s.devuelta = '';
    if (ctxKey === 'cli') {
      const dv = document.querySelector('#cli-box-devuelta select');
      if (dv) dv.value = '';
      const mc = document.getElementById('cli-monto-compra');
      if (mc) mc.value = '';
      gpsSetPropina(0);
    } else {
      const v = document.getElementById('gped-valor');
      if (v) delete v.dataset.manualEdit;
      const mc = document.getElementById('ger-monto-compra');
      if (mc) mc.value = '';
    }
    calcularRuta(ctxKey);
  };

  window.gpsSetPropina = function (monto) {
    if (monto === 'custom') {
      const inp = prompt('¿Propina para el domiciliario? ($ COP)', '4000');
      if (inp === null) return;
      monto = Math.max(0, Math.round(Number(inp) / 500) * 500);
    }
    gpsState.cli.propina = Math.max(0, Number(monto || 0));
    const onCls = 'py-1.5 px-2 rounded-xl text-[11px] font-black bg-emerald-600 text-white shadow-sm';
    const offCls = 'py-1.5 px-2 rounded-xl text-[11px] font-bold bg-white border border-emerald-200 text-emerald-800';
    [0, 2000, 3000, 5000].forEach(v => {
      const b = document.getElementById(`cli-prop-${v}`);
      if (b) b.className = gpsState.cli.propina === v ? onCls : offCls;
    });
    const bC = document.getElementById('cli-prop-custom');
    if (bC) {
      const otro = ![0, 2000, 3000, 5000].includes(gpsState.cli.propina);
      bC.className = otro ? onCls : offCls;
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
        toast('📍 Ubicación actual puesta como Recogida', 'success');
      } else {
        s.dLat = lat; s.dLng = lng;
        const id = ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion';
        document.getElementById(id).value = dirTxt;
        toast('🏁 Ubicación actual puesta como Entrega', 'success');
      }
      calcularRuta(ctxKey);
    }, () => toast('Activa el GPS o toca el mapa', 'error'),
    { enableHighAccuracy: true, timeout: 9000 });
  };

  window.gpsElegirSugerencia = function (ctxKey, tipo, lat, lng, texto) {
    const s = gpsState[ctxKey];
    if (tipo === 'orig') {
      s.oLat = lat; s.oLng = lng;
      document.getElementById(`${ctxKey}-gps-orig-txt`).value = texto;
    } else {
      s.dLat = lat; s.dLng = lng;
      const id = ctxKey === 'cli' ? 'ped-direccion' : 'gped-direccion';
      document.getElementById(id).value = texto;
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
      const q = encodeURIComponent(`${idxOrBarrio}, Villavicencio, Meta, Colombia`);
      const u = `https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=1&q=${q}`;
      const res = await fetch(u), arr = await res.json();
      if (arr?.[0]) {
        gpsElegirSugerencia(ctxKey, tipo, Number(arr[0].lat), Number(arr[0].lon), `${idxOrBarrio}, Villavicencio`);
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
    box.innerHTML = '<div class="p-2.5 text-[11px] text-slate-400">Buscando...</div>';
    box.classList.remove('hidden');
    try {
      const u = `https://nominatim.openstreetmap.org/search?format=json&viewbox=-73.73,4.04,-73.49,4.23&bounded=1&limit=5&q=${encodeURIComponent(q)}`;
      const res = await fetch(u), arr = await res.json();
      if (!arr.length) {
        box.innerHTML = '<div class="p-2.5 text-[11px] text-amber-700">No se halló. Toca el mapa.</div>';
        return;
      }
      box.innerHTML = arr.map(item => {
        const nom = item.display_name.split(',').slice(0, 3).join(', ');
        const safe = escapeHtml(nom).replace(/'/g, '');
        return `<button type="button" onclick="gpsElegirSugerencia('${ctxKey}','${tipo}',${item.lat},${item.lon},'${safe}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-[11px]">📍 <strong>${escapeHtml(nom)}</strong></button>`;
      }).join('');
    } catch (e) { box.classList.add('hidden'); }
  };

  function conectarAutocompletado(ctxKey, tipo, inputId) {
    const inp = document.getElementById(inputId);
    const box = document.getElementById(`${ctxKey}-sug-${tipo}`);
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
          const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6&lat=${VILLA_LAT}&lon=${VILLA_LNG}`;
          const res = await fetch(u), data = await res.json();
          const feats = (data.features || []).filter(f => !f.properties?.countrycode || f.properties.countrycode.toUpperCase() === 'CO');
          let html = feats.map(f => {
            const i = formatearFeaturePhoton(f), safe = escapeHtml(i.completo).replace(/'/g, '');
            return `<button type="button" onclick="gpsElegirSugerencia('${ctxKey}','${tipo}',${i.lat},${i.lng},'${safe}')" class="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b text-xs"><div class="font-bold text-slate-800">📍 ${escapeHtml(i.titulo)}</div><div class="text-[10px] text-slate-500">${escapeHtml(i.subtitulo)}</div></button>`;
          }).join('');
          html += `<button type="button" onclick="gpsBuscarExacto('${ctxKey}','${tipo}')" class="w-full text-left px-3 py-2 bg-slate-50 text-blue-700 font-bold text-[11px]">🔍 Búsqueda exacta en Villavicencio</button>`;
          box.innerHTML = html; box.classList.remove('hidden');
        } catch (e) {}
      }, 320);
    });
    document.addEventListener('click', ev => {
      if (!box.contains(ev.target) && ev.target !== inp) box.classList.add('hidden');
    });
          }
        
