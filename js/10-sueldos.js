// Ventana de sueldos y horas extras.
// Parte de index.html: se carga como script clásico, en orden; comparte el ámbito global con los demás módulos.
    // ==============================================================
    // 1. GESTIÓN DEFINITIVA DE SALARIOS (DIEGO & SOLEDAD)
    // ==============================================================
    let currentSalaryModalTarget = 'Diego';

    async function openSalaryModal(target = 'Diego') {
      currentSalaryModalTarget = target;
      const modal = document.getElementById('modalSalary');
      if (modal) {
        modal.style.display = 'flex';
        renderSalaryModalContent();
      } else {
        // Fallback robusto en caso de que el modal no esté disponible en el DOM
        const currentVal = target === 'Diego' ? userProfile.diegoSalary : userProfile.soledadSalary;
        const promptVal = await pedirTexto(`Ingresa el sueldo líquido final de ${target} ($ CLP):`, currentVal);
        if (promptVal !== null) {
          const num = parseInt(promptVal.replace(/[^0-9]/g, ''), 10);
          if (num > 0) aplicarYGuardarSueldos(target, num);
        }
      }
    }

    function closeSalaryModal() {
      const modal = document.getElementById('modalSalary');
      if (modal) modal.style.display = 'none';
    }

    function switchSalaryModalTarget(target) {
      currentSalaryModalTarget = target;
      renderSalaryModalContent();
    }

    function renderSalaryModalContent() {
      const isDiego = currentSalaryModalTarget === 'Diego';
      const val = isDiego ? userProfile.diegoSalary : userProfile.soledadSalary;
      const titleEl = document.getElementById('salaryModalTitle');
      const labelEl = document.getElementById('salaryModalLabel');
      const inputEl = document.getElementById('salaryModalInput');
      const tabDiego = document.getElementById('salaryTabDiego');
      const tabSole = document.getElementById('salaryTabSole');

      if (titleEl) {
        titleEl.innerHTML = isDiego 
          ? '<span style="color:var(--accent-diego);">🔵 Sueldo Líquido de Diego</span>'
          : '<span style="color:var(--accent-soledad);">🟣 Sueldo Líquido de Soledad</span>';
      }
      if (labelEl) {
        labelEl.textContent = isDiego 
          ? 'Ingresa el monto final que te llegó a la cuenta bancaria (sueldo + horas extras):'
          : 'Ingresa el monto final que le llegó a Soledad a su cuenta bancaria:';
      }
      if (inputEl) {
        inputEl.value = val;
        setTimeout(() => { inputEl.focus(); inputEl.select(); }, 60);
      }
      if (tabDiego && tabSole) {
        tabDiego.classList.toggle('active', isDiego);
        tabSole.classList.toggle('active', !isDiego);
      }
    }

    function handleSalaryModalSave(e) {
      if (e) e.preventDefault();
      const inputEl = document.getElementById('salaryModalInput');
      const val = parseInt(inputEl.value, 10);
      if (!val || isNaN(val) || val <= 0) {
        alert('Por favor ingresa un monto válido (ejemplo: 1214038).');
        return;
      }
      aplicarYGuardarSueldos(currentSalaryModalTarget, val);
      closeSalaryModal();
    }

    function guardarSueldoDirecto(target) {
      const inputId = target === 'Diego' ? 'directDiegoSalaryInput' : 'directSoleSalaryInput';
      const inputEl = document.getElementById(inputId);
      if (!inputEl) return;
      const val = parseInt(inputEl.value, 10);
      if (!val || isNaN(val) || val <= 0) {
        alert('Por favor ingresa un monto válido.');
        return;
      }
      aplicarYGuardarSueldos(target, val);
    }

    // Función MAESTRA que sincroniza y guarda los sueldos en toda la app
    function aplicarYGuardarSueldos(target, val) {
      if (target === 'Diego') {
        userProfile.diegoSalary = val;
        userProfile.diegoBase = val;
        userProfile.diegoOvertime = 0;
        localStorage.setItem('diego_salary', val);
      } else {
        userProfile.soledadSalary = val;
        localStorage.setItem('soledad_salary', val);
      }

      // Con el modo transición activo, los recortes se recalculan con el sueldo nuevo
      if (target === 'Diego' && userProfile.modoTransicion?.activo) aplicarTransicion();

      // Guardar perfil completo en localStorage
      saveUserProfile();

      // Sincronizar todos los inputs y visualizadores en pantalla
      syncProfileToInputs();
      updateHeaderSalaries();
      renderAuditTable();
      if (typeof renderDashboardCharts === 'function') renderDashboardCharts();
      if (typeof renderAnalisisMesActual === 'function') renderAnalisisMesActual();

      // Actualizar inputs directos en tab-cuentas
      const inDiego = document.getElementById('directDiegoSalaryInput');
      const inSole = document.getElementById('directSoleSalaryInput');
      if (inDiego) inDiego.value = userProfile.diegoSalary;
      if (inSole) inSole.value = userProfile.soledadSalary;

      // Recalcular componentes financieros
      renderAuditTable();
      renderChecklist();
      if (typeof updateDiegoColchonDisplay === 'function') updateDiegoColchonDisplay();
      if (typeof updateSoleMargenDisplay === 'function') updateSoleMargenDisplay();

      // Sincronizar gráficos
      if (chartAportes && chartAportes.data && chartAportes.data.datasets) {
        chartAportes.data.datasets[0].data = [userProfile.diegoSalary, userProfile.soledadSalary];
        chartAportes.update();
      }

      triggerAutoSyncToCloud();
      showToast(`✅ Sueldo de ${target} guardado definitivamente: ${formatCLP(val)}`);
    }

    function updateHeaderSalaries() {
      const diegoDisplay = document.getElementById('headerDiegoSalary');
      const soleDisplay = document.getElementById('headerSoledadSalary');
      const totalDisplay = document.getElementById('headerTotalSalary');
      const total = userProfile.diegoSalary + userProfile.soledadSalary;

      if (diegoDisplay) diegoDisplay.textContent = formatCLP(userProfile.diegoSalary);
      if (soleDisplay) soleDisplay.textContent = formatCLP(userProfile.soledadSalary);
      if (totalDisplay) totalDisplay.textContent = `💰 Total: ${formatCLP(total)}`;

      const cuentasDiego = document.getElementById('cuentasDiegoSalaryDisplay');
      const cuentasSole = document.getElementById('cuentasSoleSalaryDisplay');
      if (cuentasDiego) cuentasDiego.textContent = `${formatCLP(userProfile.diegoSalary)} / mes`;
      if (cuentasSole) cuentasSole.textContent = `${formatCLP(userProfile.soledadSalary)} / mes`;
    }

    // ==========================================
    // MODO TRANSICIÓN: mes con sueldo bajo de Diego (entre contratos)
    // Lo indispensable de Diego no se toca; lo flexible se recorta en este orden hasta que alcance
    // y, si sobra, vuelve en orden inverso (el ahorro es lo primero que se corta y lo último que vuelve).
    // ==========================================
    const TRANSICION_RECORTES = [
      { id: 'item-16', min: 0 },      // Fondo de emergencia Mercado Pago (ahorro)
      { id: 'item-31', min: 30000 },  // Salidas y panoramas
      { id: 'item-27', min: 30000 },  // Comida fuera y delivery
      { id: 'item-36', min: 0 },      // Accesorios y juguetes michis
      { id: 'item-8', min: 0 },       // Crunchyroll
      { id: 'item-15', min: 70000 },  // Bolsillo Mach
      { id: 'item-14', min: 60000 },  // Snacks de viaje: solo un ajuste, es comida
      { id: 'item-12', min: 30000 }   // Uber: solo un ajuste, es movilización
    ];

    function montoActualTransicion(id) {
      if (id === 'item-16') return userProfile.cofresDiego?.mpAhorro ?? 0;
      // Mach: lo planificado (monto de cada lunes × lunes del mes), no lo ya liberado, que depende de los fondos de la Cuenta Fan
      if (id === 'item-15') { const m = getMachSemanal(); return m.monto * m.lunes.length; }
      return Number(currentAuditItems.find(it => it.id === id)?.base) || 0;
    }

    function planTransicion() {
      const normales = userProfile.modoTransicion?.activo ? (userProfile.modoTransicion.normales || {}) : {};
      // Aporte ya hecho: el ahorro del mes ya está en Mercado Pago, no se recorta y pasa a ser parte del fondo
      const mantenerMp = !!userProfile.modoTransicion?.mantenerMp;
      const items = TRANSICION_RECORTES.map(r => {
        const it = currentAuditItems.find(x => x.id === r.id);
        const normal = normales[r.id] ?? montoActualTransicion(r.id);
        // Lo ya gastado este mes no se puede recortar (en Mercado Pago el "real" es el mismo aporte, no un gasto)
        const gastado = r.id === 'item-16' ? (mantenerMp ? normal : 0) : Number(it?.actual) || 0;
        return { id: r.id, nombre: it?.name || r.id, existe: !!it, normal, min: Math.min(normal, Math.max(r.min, gastado)) };
      }).filter(r => r.existe);
      const flex = new Set(items.map(r => r.id));
      const indispensable = currentAuditItems
        .filter(it => it.resp === 'Diego' && !flex.has(it.id) && !it.fromQuickBill)
        .reduce((s, it) => s + (Number(it.base) || 0), 0);
      const rem = userProfile.remanentes || {};
      const extraMp = ingresosExtra('Diego', 'mpDiego'); // lo que entra directo a Mercado Pago es parte del fondo
      const remanentes = (rem.fanDiego || 0) + (rem.tenpoDiego || 0) + (rem.machDiego || 0) + ingresosExtra('Diego') - extraMp;
      const sueldo = userProfile.diegoSalary || 0;
      let libre = sueldo + remanentes - indispensable - items.reduce((s, r) => s + r.min, 0);
      [...items].reverse().forEach(r => {
        const extra = Math.max(0, Math.min(r.normal - r.min, libre));
        r.ajustado = r.min + extra;
        libre -= extra;
      });
      const falta = Math.max(0, -libre);
      const fondo = (rem.mpDiego || 0) + extraMp + (mantenerMp ? items.find(r => r.id === 'item-16')?.ajustado || 0 : 0);
      const desdeFondo = Math.min(falta, fondo);
      const recorte = items.reduce((s, r) => s + r.normal - r.ajustado, 0);
      return { mantenerMp, items, indispensable, remanentes, sueldo, falta, fondo, desdeFondo, conTarjeta: falta - desdeFondo, recorte, sobra: Math.max(0, libre) };
    }

    // Deja cada ítem flexible en el monto pedido (Mercado Pago y Mach tienen su propio origen: el cofre y el monto de cada lunes)
    function fijarMontosTransicion(montos, machMonto) {
      Object.entries(montos).forEach(([id, monto]) => {
        const it = currentAuditItems.find(x => x.id === id);
        if (!it) return;
        if (id === 'item-16') {
          userProfile.cofresDiego = { ...(userProfile.cofresDiego || {}), mpAhorro: monto };
          it.base = monto; it.actual = monto;
        } else if (id === 'item-15') {
          const lunes = getMachSemanal().lunes.length || 4;
          userProfile.machSemanal = { ...(userProfile.machSemanal || {}), monto: machMonto ?? Math.round(monto / lunes) };
          sincronizarItemMach(getMachSemanal());
        } else {
          it.base = monto;
        }
      });
    }

    function guardarYDibujarTransicion() {
      persistirBoletasActivas();
      saveUserProfile();
      syncProfileToInputs();
      if (typeof updateDiegoColchonDisplay === 'function') updateDiegoColchonDisplay();
      renderAuditTable();
      renderCardAnalysis();
      renderModoTransicion();
      triggerAutoSyncToCloud(true);
    }

    // Recalcula según el sueldo actual (se llama al guardar el sueldo de Diego con el modo activo)
    function aplicarTransicion() {
      const plan = planTransicion();
      fijarMontosTransicion(Object.fromEntries(plan.items.map(r => [r.id, r.ajustado])));
    }

    async function cambiarModoTransicion() {
      const mt = userProfile.modoTransicion;
      if (mt?.activo) {
        if (!(await confirmar('¿Volver al presupuesto normal? Cada ítem recortado vuelve a su monto de siempre.', 'Volver al normal'))) return;
        fijarMontosTransicion(mt.normales || {}, mt.machMonto);
        userProfile.modoTransicion = { activo: false };
        guardarYDibujarTransicion();
        showToast('✅ Presupuesto normal restaurado');
        return;
      }
      const normales = Object.fromEntries(TRANSICION_RECORTES.map(r => [r.id, montoActualTransicion(r.id)]));
      userProfile.modoTransicion = { activo: true, normales, machMonto: getMachSemanal().monto };
      aplicarTransicion();
      guardarYDibujarTransicion();
      const plan = planTransicion();
      showToast(`📉 Modo transición: se recortan ${formatCLP(plan.recorte)}${plan.falta > 0 ? ` y faltan ${formatCLP(plan.falta)}` : ''}`);
    }

    function cambiarMantenerMp(mantener) {
      if (!userProfile.modoTransicion?.activo) return;
      userProfile.modoTransicion.mantenerMp = !!mantener;
      aplicarTransicion();
      guardarYDibujarTransicion();
    }

    function renderModoTransicion() {
      const caja = document.getElementById('modoTransicionDetalle');
      const btn = document.getElementById('btnModoTransicion');
      if (!caja) return;
      const activo = !!userProfile.modoTransicion?.activo;
      const plan = planTransicion();
      if (btn) btn.textContent = activo ? 'Volver al normal' : 'Activar';
      if (!activo) {
        caja.innerHTML = plan.recorte > 0 || plan.falta > 0
          ? `<p class="transicion-nota">Con el sueldo de Diego (${formatCLP(plan.sueldo)}) habría que recortar <strong>${formatCLP(plan.recorte)}</strong>${plan.falta > 0 ? ` y aun así faltarían <strong>${formatCLP(plan.falta)}</strong>` : ''}. Actívalo para aplicarlo.</p>`
          : `<p class="transicion-nota">El sueldo de Diego alcanza para el presupuesto normal.</p>`;
        return;
      }
      const filas = plan.items.map(r => `<tr><td>${r.nombre}</td><td>${formatCLP(r.normal)}</td><td class="${r.ajustado < r.normal ? 'transicion-baja' : ''}">${formatCLP(r.ajustado)}</td></tr>`).join('');
      const puente = plan.falta > 0
        ? `<p class="transicion-falta">⚠️ Faltan <strong>${formatCLP(plan.falta)}</strong>: paga ${formatCLP(plan.desdeFondo)} con la tarjeta de Mercado Pago a medida que lo necesites (sale del fondo, que tiene ${formatCLP(plan.fondo)}; registra esos gastos con la cuenta Mercado Pago)${plan.conTarjeta > 0 ? ` y ${formatCLP(plan.conTarjeta)} con la tarjeta de crédito BCI, pagándola completa el mes siguiente` : ''}. Si llega plata extra (anexo, aguinaldo), anótala en Ingresos extra y el plan se recalcula.</p>`
        : plan.recorte === 0 ? `<p class="transicion-nota">✅ El sueldo ya alcanza para el presupuesto normal: puedes volver al normal.</p>` : '';
      caja.innerHTML = `
        <div class="transicion-resumen">
          <div><span>Sueldo Diego, ingresos extra y remanentes</span><strong>${formatCLP(plan.sueldo + plan.remanentes)}</strong></div>
          <div><span>Indispensable (no se toca)</span><strong>${formatCLP(plan.indispensable)}</strong></div>
          <div><span>Recortado este mes</span><strong>${formatCLP(plan.recorte)}</strong></div>
        </div>
        <label class="transicion-nota" style="display:flex; gap:0.5rem; align-items:flex-start; cursor:pointer;"><input type="checkbox" ${plan.mantenerMp ? 'checked' : ''} onchange="cambiarMantenerMp(this.checked)"> El aporte a Mercado Pago de este mes ya se hizo (no se recorta y queda en el fondo)</label>
        ${puente}
        <table class="transicion-tabla"><thead><tr><th>Flexible</th><th>Normal</th><th>Este mes</th></tr></thead><tbody>${filas}</tbody></table>`;
    }
