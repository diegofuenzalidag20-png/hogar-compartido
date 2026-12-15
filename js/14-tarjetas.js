// Saldos por cuenta/cofre (disponible, liquidez, meta, Smart Visa, Mach semanal) y análisis por tarjeta.
// Parte de index.html: se carga como script clásico, en orden; comparte el ámbito global con los demás módulos.
    // ==============================================================
    // ANÁLISIS DE GASTOS POR TARJETA / COFRE CON TRANSFERENCIAS INTERNAS
    // ==============================================================
    let isCardAnalysisOpen = true;
    const expandedCardKeys = new Set();
    const cardChartDrawers = {};
let currentCardAnalysisFilter = 'all';
    let cardDoughnutCharts = {};

    function toggleCardAnalysisSection() {
      const container = document.getElementById('containerCardAnalysisContent');
      const btn = document.getElementById('btnToggleCardAnalysis');
      const icon = document.getElementById('iconToggleCardAnalysis');
      const text = document.getElementById('textToggleCardAnalysis');
      if (!container) return;

      isCardAnalysisOpen = !isCardAnalysisOpen;
      if (isCardAnalysisOpen) {
        container.style.display = 'block';
        if (icon) icon.style.transform = 'rotate(180deg)';
        if (text) text.textContent = 'Ocultar Análisis por Tarjeta';
        if (btn) {
          btn.style.background = 'rgba(239, 68, 68, 0.15)';
          btn.style.borderColor = 'rgba(239, 68, 68, 0.4)';
          btn.style.color = '#FCA5A5';
        }
        setTimeout(() => {
          renderCardAnalysis();
        }, 50);
      } else {
        container.style.display = 'none';
        if (icon) icon.style.transform = 'rotate(0deg)';
        if (text) text.textContent = 'Ver Análisis por Tarjeta';
        if (btn) {
          btn.style.background = 'rgba(59, 130, 246, 0.15)';
          btn.style.borderColor = 'rgba(59, 130, 246, 0.4)';
          btn.style.color = '#93C5FD';
        }
      }
    }

    function filterCardAnalysis(filter, btn) {
      currentCardAnalysisFilter = filter;
      document.querySelectorAll('#containerCardAnalysisContent .chip-btn').forEach(b => b.classList.remove('active'));
      if (btn) btn.classList.add('active');
      renderCardAnalysis();
    }

    // --- Saldos de cofres: una sola fuente para todas las pantallas ---

    // Acepta $0; solo una casilla vacía conserva el valor anterior
    function readMoney(id, fallback) {
      const value = parseInt(document.getElementById(id)?.value, 10);
      return Number.isNaN(value) ? fallback : value;
    }

    // Plata que se mueve entre cuentas propias (traspasos): lo que entra menos lo que sale de una cuenta. No es gasto.
    // antesDe (AAAA-MM-DD) cuenta solo los traspasos de días anteriores.
    function netoTraspasos(key, antesDe) {
      return traspasos.reduce((acc, t) => {
        if (antesDe && !((t.date || '') < antesDe)) return acc;
        const monto = Number(t.amount) || 0;
        return acc + (normalizeAccountKey(t.to) === key ? monto : 0) - (normalizeAccountKey(t.from) === key ? monto : 0);
      }, 0);
    }

    // Plata que entra y no es sueldo (aguinaldo, reembolso): se guarda como un traspaso desde fuera, así sube el saldo de su cuenta
    const ORIGEN_INGRESO = 'Ingreso extra';
    function ingresosExtra(owner, key) {
      return traspasos.reduce((s, t) => t.from === ORIGEN_INGRESO && (!owner || duenoDeCuenta(t.to) === owner) && (!key || normalizeAccountKey(t.to) === key) ? s + (Number(t.amount) || 0) : s, 0);
    }

    function getCuentaPrincipalDisponible(owner) {
      const key = owner === 'Diego' ? 'fanDiego' : 'chequeraSole';
      const cfg = CARDS_ANALYSIS_CONFIG.find(c => c.key === key);
      const gastado = expenses.reduce((acc, e) => normalizeAccountKey(e.account) === key ? acc + (Number(e.amount) || 0) : acc, 0);
      return cfg.getRemanente() + cfg.getBudget() - gastado + netoTraspasos(key);
    }

    // Fondos del mes de todas las cuentas de una persona (sin la tarjeta de crédito) y lo gastado en ellas
    function getLiquidezPersona(owner) {
      let fondos = 0, usado = 0;
      CARDS_ANALYSIS_CONFIG.filter(c => c.owner === owner && !c.esCredito).forEach(cfg => {
        // Un traspaso entre cuentas de la misma persona suma y resta lo mismo; entre personas mueve liquidez
        fondos += cfg.getRemanente() + cfg.getBudget() + netoTraspasos(cfg.key);
        usado += expenses.reduce((acc, e) => normalizeAccountKey(e.account) === cfg.key ? acc + (Number(e.amount) || 0) : acc, 0);
      });
      if (owner === 'Diego') {
        const ajuste = getMachSemanal().ajuste;
        if (ajuste < 0) usado -= ajuste;
        // El pago de la tarjeta BCI sale de la cuenta principal: es plata del mes ya usada
        const pagoBci = pagoBciMes();
        fondos += pagoBci;
        usado += pagoBci;
      } else {
        // La cuota Smart Visa y el pago de sus compras nuevas salen de la Chequera: es plata del mes ya usada
        const cuota = getSmartReservaChequera();
        const pagoCompras = userProfile.smartVisaConfig?.pagoCompras ?? 0;
        fondos += cuota + pagoCompras;
        usado += cuota + pagoCompras;
      }
      return { fondos, usado, pct: fondos > 0 ? Math.round(usado / fondos * 100) : 0 };
    }

    // TARJETA BCI: además del cupo nacional en pesos tiene un cupo internacional en dólares (US$100).
    // Es la misma cuenta: una compra con monto en dólares (usd) usa el cupo internacional; sin él, el nacional. En el presupuesto cuenta en pesos.
    const DOLAR_INICIAL = 950;
    function leerDecimal(id, fallback) {
      const v = parseFloat(String(document.getElementById(id)?.value ?? '').replace(',', '.'));
      return Number.isNaN(v) ? fallback : v;
    }
    const esTarjetaBci = (cuenta) => normalizeAccountKey(cuenta) === 'tcBciDiego';
    function dolarBci(c = userProfile.tcBciConfig || {}) {
      return Number(c.dolar) || DOLAR_INICIAL;
    }
    // Lo que sale de la cuenta principal para pagar la tarjeta este mes: pesos más los dólares pagados, en pesos
    function pagoBciMes(c = userProfile.tcBciConfig || {}) {
      return (c.pagoMes || 0) + Math.round((c.pagoUsd || 0) * dolarBci(c));
    }

    function estadoBci(c = userProfile.tcBciConfig || {}) {
      const compras = expenses.filter(g => normalizeAccountKey(g.account) === 'tcBciDiego');
      const enUsd = compras.filter(g => Number(g.usd) > 0);
      const comprasNac = compras.filter(g => !enUsd.includes(g)).reduce((s, g) => s + (Number(g.amount) || 0), 0);
      const comprasUsd = Math.round(enUsd.reduce((s, g) => s + Number(g.usd), 0) * 100) / 100;
      const cupoNac = c.cupoTotal ?? 900000, cupoUsd = c.cupoUsd ?? 100;
      const deudaNac = Math.max(0, (c.deudaPrevia || 0) + comprasNac - (c.pagoMes || 0));
      const deudaUsd = Math.max(0, Math.round(((c.deudaPreviaUsd || 0) + comprasUsd - (c.pagoUsd || 0)) * 100) / 100);
      return { cupoNac, comprasNac, deudaNac, libreNac: Math.max(0, cupoNac - deudaNac), cupoUsd, comprasUsd, deudaUsd, libreUsd: Math.max(0, Math.round((cupoUsd - deudaUsd) * 100) / 100) };
    }
    const formatUSD = (v) => `US$${(Math.round(v * 100) / 100).toLocaleString('es-CL', { maximumFractionDigits: 2 })}`;

    function getMetaMensual() {
      return currentAuditItems.filter(it => !esAhorroPropio(it)).reduce((acc, it) => acc + (Number(it.base) || 0), 0);
    }

    function getCompromisosPorPersona() {
      const total = { diego: 0, soledad: 0 };
      currentAuditItems.forEach(item => {
        if (esAhorroPropio(item)) return;
        const monto = item.actual > 0 ? item.actual : item.base;
        if (item.resp === 'Soledad') total.soledad += monto;
        else total.diego += monto;
      });
      return total;
    }

    // Cuota pagada desde otra cuenta; las compras hechas con la tarjeta no cuentan
    function getSmartCuotaPagada() {
      return expenses.reduce((acc, e) => normalizeAccountKey(e.account) !== 'smartVisaSole' && /smart\s*visa/i.test(`${e.category} ${e.desc}`) ? acc + (Number(e.amount) || 0) : acc, 0);
    }

    function getSmartCuotaDelMes(cuotaPlanificada = userProfile.cofresSoledad?.smartVisa ?? 0) {
      return getSmartCuotaPagada() || cuotaPlanificada;
    }

    // Si la cuota ya está registrada como gasto, reservarla además la descontaría dos veces
    function getSmartReservaChequera(cuotaPlanificada = userProfile.cofresSoledad?.smartVisa ?? 0) {
      return getSmartCuotaPagada() > 0 ? 0 : cuotaPlanificada;
    }

    function overAssignWarning(asignado, sueldo) {
      return asignado > sueldo ? `<br><strong style="color:#F43F5E;">⚠️ Asignaste ${formatCLP(asignado - sueldo)} más que el sueldo.</strong>` : '';
    }

    // Diego lo marca en Cuentas cuando su sueldo empiece a caer en la cuenta corriente BCI (no tiene fecha fija: el cambio se atrasó)
    function bciEsPrincipal() {
      return userProfile?.bciPrincipal === true;
    }

    // Saldo de la cuenta corriente BCI que viene del mes anterior. Si el cierre no lo guardó (cierre de noviembre 2026, antes de v88), se calcula del mes cerrado en el historial
    let cacheSaldoBciAnterior = { raw: null, mes: null, valor: 0 };
    function remanenteBci() {
      const guardado = userProfile.remanentes?.bciDiego;
      if (Number.isFinite(guardado)) return guardado;
      const raw = localStorage.getItem('db_historial_meses');
      if (cacheSaldoBciAnterior.raw === raw && cacheSaldoBciAnterior.mes === currentActiveMonth) return cacheSaldoBciAnterior.valor;
      const anterior = parseSeguro(raw, []).find(m => m && m.estado === 'Cerrado' && getNextMonthLabel(m.nombre) === currentActiveMonth);
      let valor = 0;
      if (anterior) {
        const entra = (anterior.traspasos || []).reduce((acc, t) => acc + (normalizeAccountKey(t.to) === 'bciDiego' ? Number(t.amount) || 0 : 0) - (normalizeAccountKey(t.from) === 'bciDiego' ? Number(t.amount) || 0 : 0), 0);
        const gastado = (anterior.gastosDiarios || []).reduce((acc, e) => acc + (normalizeAccountKey(e.account) === 'bciDiego' ? Number(e.amount) || 0 : 0), 0);
        valor = Math.max(0, entra - gastado);
      }
      cacheSaldoBciAnterior = { raw, mes: currentActiveMonth, valor };
      return valor;
    }

    function cuentaPrincipalDiego() {
      return bciEsPrincipal() ? 'BCI Cuenta Corriente' : 'Cuenta Fan';
    }

    // Mach recibe una transferencia cada lunes desde Cuenta Fan, solo si Fan tenía fondos ese día
    function getMachSemanal(tenpo = userProfile.cofresDiego?.tenpoHuasco ?? 0, mp = userProfile.cofresDiego?.mpAhorro ?? 0, pagoBci = pagoBciMes()) {
      const cfg = userProfile.machSemanal || {};
      const monto = cfg.monto ?? 35000;
      const ajuste = cfg.ajuste ?? 0;
      const excepciones = cfg.excepciones || {};
      const meses = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      const [nombreMes, anioMes] = String(currentActiveMonth).trim().split(/\s+/);
      const mes = meses.indexOf(String(nombreMes).toLowerCase());
      const anio = parseInt(anioMes, 10);
      const hoy = getLocalDateISO();
      const fondoFan = (userProfile.diegoSalary || 0) - tenpo - mp - pagoBci;
      const gastosFan = expenses.filter(e => normalizeAccountKey(e.account) === 'fanDiego');
      const lunes = [];
      let liberado = 0;
      for (let d = new Date(anio, mes, 1); d.getMonth() === mes; d.setDate(d.getDate() + 1)) {
        if (d.getDay() !== 1) continue;
        const fecha = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const futuro = fecha > hoy;
        // Lo que salió de Fan antes del lunes (gastos y traspasos) resta fondos; lo que entró suma
        const gastadoAntes = gastosFan.reduce((acc, e) => e.date < fecha ? acc + (Number(e.amount) || 0) : acc, 0) - netoTraspasos('fanDiego', fecha);
        const automatico = fondoFan - gastadoAntes - liberado >= monto;
        const transferido = !futuro && (excepciones[fecha] ?? automatico);
        if (transferido) liberado += monto;
        lunes.push({ fecha, etiqueta: d.toLocaleDateString('es-CL', { day: 'numeric', month: 'short' }), futuro, transferido, automatico });
      }
      const pendientes = lunes.filter(l => l.futuro);
      const gastado = expenses.reduce((acc, e) => normalizeAccountKey(e.account) === 'machDiego' ? acc + (Number(e.amount) || 0) : acc, 0);
      return {
        monto, ajuste, lunes, liberado, gastado,
        porLiberar: pendientes.length * monto,
        totalMes: liberado + pendientes.length * monto,
        proximo: pendientes[0] || null,
        disponible: (userProfile.remanentes?.machDiego ?? 0) + liberado + ajuste + netoTraspasos('machDiego') - gastado
      };
    }

    function sincronizarItemMach(plan) {
      const item = currentAuditItems.find(it => it.id === 'item-15' || it.name.includes('Bolsillo Mach'));
      if (reflejarEnItem(item, plan.totalMes, plan.liberado)) item.name = 'Bolsillo Mach (semanal)';
    }

    // Ítems que copian un cofre (Mach, Mercado Pago): si quedaron distintos, manda el cofre
    function reflejarEnItem(item, base, actual) {
      if (!item || (item.base === base && item.actual === actual)) return false;
      item.base = base;
      item.actual = actual;
      const code = getMonthCode(currentActiveMonth);
      if (document.getElementById('audit-month-select')?.value === code) {
        localStorage.setItem(`audit_${code}`, JSON.stringify(currentAuditItems));
      }
      return true;
    }

    function renderMachSemanal(plan) {
      const cont = document.getElementById('machSemanasDisplay');
      if (!cont) return;
      const chips = plan.lunes.map(l => {
        const icono = l.futuro ? '⏳' : l.transferido ? '✅' : '❌';
        return `<button type="button" class="mach-lunes" ${l.futuro ? 'disabled' : `onclick="toggleMachLunes('${l.fecha}')"`}>${l.etiqueta} ${icono}</button>`;
      }).join('');
      const proximo = plan.proximo ? ` · Próximo: ${plan.proximo.etiqueta}` : '';
      const ajuste = plan.ajuste ? `<div class="mach-nota">Ajuste a saldo real: ${plan.ajuste > 0 ? '+' : '-'}${formatCLP(Math.abs(plan.ajuste))}</div>` : '';
      cont.innerHTML = `<div class="mach-nota">Liberado ${formatCLP(plan.liberado)} · Por liberar ${formatCLP(plan.porLiberar)}${proximo}</div><div class="mach-lunes-fila">${chips}</div>${ajuste}<div class="mach-nota">Toca un lunes pasado si la transferencia no coincide.</div>`;
    }

    function toggleMachLunes(fecha) {
      const item = getMachSemanal().lunes.find(l => l.fecha === fecha);
      if (!item || item.futuro) return;
      const excepciones = { ...(userProfile.machSemanal?.excepciones || {}) };
      const nuevo = !item.transferido;
      if (nuevo === item.automatico) delete excepciones[fecha];
      else excepciones[fecha] = nuevo;
      userProfile.machSemanal = { ...(userProfile.machSemanal || {}), excepciones };
      syncProfileToInputs();
      saveUserProfile();
    }

    function ajustarSaldoMach() {
      const real = readMoney('inputMachSaldoReal', null);
      if (real === null || real < 0) {
        alert('Escribe cuánto tienes hoy en Mach.');
        return;
      }
      const plan = getMachSemanal();
      userProfile.machSemanal = { ...(userProfile.machSemanal || {}), ajuste: plan.ajuste + real - plan.disponible };
      document.getElementById('inputMachSaldoReal').value = '';
      syncProfileToInputs();
      saveUserProfile();
      showToast(`💰 Saldo de Mach ajustado a ${formatCLP(real)}`);
    }

    function normalizeAccountKey(acc) {
      // Palabras completas: "mp" dentro de "Compartida" o "rut" dentro de "Frutería" no son esas cuentas
      const a = textoRegla(acc).trim();
      const sole = /\bsole(dad)?\b/.test(a);
      if (a.includes('tenpo') && (a.includes('diego') || a.includes('huasco') || !sole)) return 'tenpoDiego';
      if (a.includes('tenpo') && sole) return 'tenpoSoledad';
      if (a.includes('mach')) return 'machDiego';
      if (/\bmp\b|mercado ?pago/.test(a)) return sole ? 'mpSoledad' : 'mpDiego';
      if (a.includes('bci') && (a.includes('cred') || a.includes('tarjeta'))) return 'tcBciDiego';
      // Mientras el sueldo no caiga en BCI, la cuenta corriente BCI tiene su propio saldo (solo recibe traspasos); después es el fondo principal, junto con la Cuenta Fan
      if (a.includes('bci')) return bciEsPrincipal() ? 'fanDiego' : 'bciDiego';
      if (a.includes('fan') || a.includes('chile')) return 'fanDiego';
      // Solo la Smart Visa de Soledad: otra tarjeta Visa no es suya
      if (a.includes('smart')) return 'smartVisaSole';
      if (a.includes('reserva') || (a.includes('ahorro') && a.includes('bancoestado'))) return 'reservaSole';
      if (a.includes('chequera') || a.includes('bancoestado') || /\brut\b/.test(a) || a.includes('limache')) return 'chequeraSole';
      if (a.includes('efectivo') || a.includes('cash')) return 'efectivo';
      return 'otra';
    }

    const CARDS_ANALYSIS_CONFIG = [
      {
        key: 'tenpoDiego',
        name: 'Tenpo Prepago Diego',
        desc: 'Operaciones Huasco (Pasajes, Uber, Metro, Turno)',
        owner: 'Diego',
        isPrimary: false,
        get sourceAccount() { return cuentaPrincipalDiego(); },
        getBudget: () => userProfile.cofresDiego?.tenpoHuasco ?? PERFIL_INICIAL.cofresDiego.tenpoHuasco,
        getRemanente: () => userProfile.remanentes?.tenpoDiego ?? 0,
        color: '#F59E0B',
        badgeClass: 'badge-amber',
        icon: '🚌'
      },
      {
        key: 'machDiego',
        name: 'Mach Prepago Diego',
        desc: 'Bolsillo Semanal ($35k/sem) & Modo Recuperación',
        owner: 'Diego',
        isPrimary: false,
        get sourceAccount() { return cuentaPrincipalDiego(); },
        getBudget: () => getMachSemanal().liberado,
        getRemanente: () => (userProfile.remanentes?.machDiego ?? 0) + Math.max(0, getMachSemanal().ajuste),
        color: '#06B6D4',
        badgeClass: 'badge-blue',
        icon: '⚡'
      },
      {
        key: 'mpDiego',
        name: 'Mercado Pago Diego',
        desc: 'Ahorro Activo & Fondo de Emergencia con Rendimiento',
        owner: 'Diego',
        isPrimary: false,
        get sourceAccount() { return cuentaPrincipalDiego(); },
        getBudget: () => userProfile.cofresDiego?.mpAhorro ?? PERFIL_INICIAL.cofresDiego.mpAhorro,
        getRemanente: () => userProfile.remanentes?.mpDiego ?? 0,
        color: '#10B981',
        badgeClass: 'badge-emerald',
        icon: '📈'
      },
      {
        key: 'tcBciDiego',
        name: 'Tarjeta de Crédito BCI',
        desc: 'Mastercard Platinum · cupo nacional en pesos y cupo internacional en dólares',
        owner: 'Diego',
        isPrimary: false,
        esCredito: true,
        sourceAccount: 'Cupo BCI',
        getBudget: () => userProfile.tcBciConfig?.cupoTotal ?? 900000,
        getRemanente: () => (userProfile.tcBciConfig?.deudaPrevia ?? 0) + Math.round((userProfile.tcBciConfig?.deudaPreviaUsd ?? 0) * dolarBci()),
        // El pago no es un gasto: sale de la cuenta principal y solo baja la deuda (las compras ya cuentan en su mes)
        getPago: () => pagoBciMes(),
        color: '#F43F5E',
        badgeClass: 'badge-rose',
        icon: '💳'
      },
      {
        key: 'fanDiego',
        get name() { return bciEsPrincipal() ? 'Cuenta Corriente BCI (+ Cuenta Fan)' : 'Cuenta Fan Banco de Chile'; },
        get desc() { return bciEsPrincipal() ? 'Cuenta Principal Diego (Sueldo, Dividendo, Arriendo, Michis, Fijos)' : 'Cuenta Principal Diego (Dividendo, Arriendo, Michis, Fijos)'; },
        owner: 'Diego',
        isPrimary: true,
        sourceAccount: 'Sueldo Líquido Diego',
        getBudget: () => {
          const sal = userProfile.diegoSalary || PERFIL_INICIAL.diegoSalary;
          const trans = (userProfile.cofresDiego?.tenpoHuasco ?? PERFIL_INICIAL.cofresDiego.tenpoHuasco) + getMachSemanal().liberado + (userProfile.cofresDiego?.mpAhorro ?? PERFIL_INICIAL.cofresDiego.mpAhorro) + pagoBciMes();
          return Math.max(0, sal - trans);
        },
        getTotalSalary: () => userProfile.diegoSalary || PERFIL_INICIAL.diegoSalary,
        getTotalTransfersOut: () => (userProfile.cofresDiego?.tenpoHuasco ?? PERFIL_INICIAL.cofresDiego.tenpoHuasco) + getMachSemanal().liberado + (userProfile.cofresDiego?.mpAhorro ?? PERFIL_INICIAL.cofresDiego.mpAhorro) + pagoBciMes(),
        getRemanente: () => userProfile.remanentes?.fanDiego ?? 0,
        color: '#3B82F6',
        badgeClass: 'badge-blue',
        icon: '🏦'
      },
      {
        // Solo mientras BCI no sea la principal: después sus gastos y traspasos van al fondo principal (fanDiego) y este cofre se oculta
        key: 'bciDiego',
        name: 'Cuenta Corriente BCI',
        desc: 'Cuenta nueva de Diego: por ahora solo tiene lo que le traspasas y lo que sobró del mes pasado.',
        owner: 'Diego',
        isPrimary: false,
        soloSi: () => !bciEsPrincipal(),
        sourceAccount: 'Traspasos',
        getBudget: () => 0,
        getRemanente: () => remanenteBci(),
        color: '#0EA5E9',
        badgeClass: 'badge-blue',
        icon: '🏦'
      },
      {
        key: 'chequeraSole',
        name: 'Chequera Electrónica BancoEstado',
        desc: 'Cuenta Principal Soledad (Cuentas Hogar Limache, Servicios)',
        owner: 'Soledad',
        isPrimary: true,
        sourceAccount: 'Sueldo Líquido Soledad',
        getBudget: () => {
          const sal = userProfile.soledadSalary || PERFIL_INICIAL.soledadSalary;
          const trans = (userProfile.cofresSoledad?.tenpoBolsillo ?? PERFIL_INICIAL.cofresSoledad.tenpoBolsillo) + (userProfile.cofresSoledad?.mpAhorro ?? PERFIL_INICIAL.cofresSoledad.mpAhorro) + (userProfile.cofresSoledad?.bancoReserva ?? PERFIL_INICIAL.cofresSoledad.bancoReserva) + getSmartReservaChequera() + (userProfile.smartVisaConfig?.pagoCompras ?? 0);
          return Math.max(0, sal - trans);
        },
        getTotalSalary: () => userProfile.soledadSalary || PERFIL_INICIAL.soledadSalary,
        getTotalTransfersOut: () => (userProfile.cofresSoledad?.tenpoBolsillo ?? PERFIL_INICIAL.cofresSoledad.tenpoBolsillo) + (userProfile.cofresSoledad?.mpAhorro ?? PERFIL_INICIAL.cofresSoledad.mpAhorro) + (userProfile.cofresSoledad?.bancoReserva ?? PERFIL_INICIAL.cofresSoledad.bancoReserva) + getSmartReservaChequera() + (userProfile.smartVisaConfig?.pagoCompras ?? 0),
        getRemanente: () => userProfile.remanentes?.chequeraSole ?? 0,
        color: '#A855F7',
        badgeClass: 'badge-purple',
        icon: '🏡'
      },
      {
        key: 'tenpoSoledad',
        name: 'Tenpo Soledad',
        desc: 'Bolsillo Personal & Compras Personales Soledad',
        owner: 'Soledad',
        isPrimary: false,
        sourceAccount: 'Chequera BancoEstado',
        getBudget: () => userProfile.cofresSoledad?.tenpoBolsillo ?? PERFIL_INICIAL.cofresSoledad.tenpoBolsillo,
        getRemanente: () => userProfile.remanentes?.tenpoSoledad ?? 0,
        color: '#C084FC',
        badgeClass: 'badge-purple',
        icon: '👜'
      },
      {
        key: 'smartVisaSole',
        name: 'Tarjeta Smart Visa BancoEstado',
        desc: 'Línea de Crédito en Cuotas Programadas',
        owner: 'Soledad',
        isPrimary: false,
        esCredito: true,
        sourceAccount: 'Cupo BancoEstado',
        getBudget: () => userProfile.smartVisaConfig?.cupoTotal ?? PERFIL_INICIAL.smartVisaConfig.cupoTotal,
        getRemanente: () => userProfile.smartVisaConfig?.deudaPrevia ?? 0,
        // La cuota paga la deuda antigua (cuenta como gasto); el pago de compras nuevas no es gasto: baja la deuda de lo que ya contó al comprar
        getPago: () => getSmartCuotaDelMes() + (userProfile.smartVisaConfig?.pagoCompras ?? 0),
        color: '#F43F5E',
        badgeClass: 'badge-rose',
        icon: '💳'
      },
      {
        key: 'mpSoledad',
        name: 'Mercado Pago Soledad',
        desc: 'Ahorro Diario Remunerado Soledad',
        owner: 'Soledad',
        isPrimary: false,
        sourceAccount: 'Chequera BancoEstado',
        getBudget: () => userProfile.cofresSoledad?.mpAhorro ?? PERFIL_INICIAL.cofresSoledad.mpAhorro,
        getRemanente: () => userProfile.remanentes?.mpSoledad ?? 0,
        color: '#34D399',
        badgeClass: 'badge-emerald',
        icon: '✨'
      },
      {
        key: 'reservaSole',
        name: 'Cuenta Ahorro Reserva (BancoEstado)',
        desc: 'Fondo de Reserva para Imprevistos Soledad',
        owner: 'Soledad',
        isPrimary: false,
        sourceAccount: 'Chequera BancoEstado',
        getBudget: () => userProfile.cofresSoledad?.bancoReserva ?? PERFIL_INICIAL.cofresSoledad.bancoReserva,
        getRemanente: () => userProfile.remanentes?.bancoSole ?? 0,
        color: '#8B5CF6',
        badgeClass: 'badge-purple',
        icon: '🛡️'
      }
    ];

    function getCardExpenseCategory(item, cardKey) {
      if (cardKey === 'tenpoDiego') {
        const text = `${item.category || ''} ${item.desc || ''}`.toLowerCase();
        if (text.includes('pasaje') || text.includes('bus')) {
          return 'Pasajes Bus';
        }
        if (text.includes('snack') || text.includes('galleta') || text.includes('energética') || text.includes('energetica') || text.includes('comida turno')) {
          return 'Snacks';
        }
        if (text.includes('uber') || text.includes('colectivo') || text.includes('taxi') || text.includes('traslado')) {
          return 'Uber';
        }
        if (text.includes('metro') || text.includes('efe') || text.includes('valpara')) {
          return 'Metro Valparaíso';
        }
        if (text.includes('luz') || text.includes('agua') || text.includes('servicio')) {
          return 'Servicios Huasco';
        }
        if (item.category && !item.category.includes('Operaciones') && !item.category.includes('Logística') && !item.category.includes('Huasco')) {
          return item.category;
        }
        return 'Otros';
      }
      return normalizeExpenseCategory(item.category, item.desc);
    }

    // Tarjeta BCI en Análisis: dos anillos (afuera pesos, adentro dólares) con su leyenda al lado
    const ANILLO_NAC = '#3B82F6', ANILLO_USD = '#10B981', ANILLO_MAL = '#F43F5E', ANILLO_LIBRE = 'rgba(148,163,184,0.18)';
    function anilloBci(deuda, cupo, color) {
      const usado = Math.min(deuda, cupo);
      return { data: [usado, Math.max(0, cupo - usado)], backgroundColor: [deuda > cupo ? ANILLO_MAL : color, ANILLO_LIBRE], borderWidth: 0 };
    }
    function leyendaAnillosBci(e) {
      const fila = (nombre, anillo, color, libre, usado, cupo, deuda, total) => {
        const pct = total > 0 ? Math.round(deuda / total * 100) : 0;
        const mal = deuda > total;
        return `<div class="bci-anillo">
          <div class="bci-anillo-nombre"><span style="background:${mal ? ANILLO_MAL : color};"></span>${nombre} <small>· anillo ${anillo}</small></div>
          <div class="bci-anillo-libre" style="color:${mal ? 'var(--monto-mal)' : 'var(--monto-ok)'};">${mal ? '⚠️ Sobre el cupo' : `${libre} libres`}</div>
          <div>usaste ${usado} de ${cupo} (${pct}%)</div>
        </div>`;
      };
      return `<div class="bci-anillos-leyenda">
        ${fila('Pesos', 'exterior', ANILLO_NAC, formatCLP(e.libreNac), formatCLP(e.deudaNac), formatCLP(e.cupoNac), e.deudaNac, e.cupoNac)}
        ${fila('Dólares', 'interior', ANILLO_USD, formatUSD(e.libreUsd), formatUSD(e.deudaUsd), formatUSD(e.cupoUsd), e.deudaUsd, e.cupoUsd)}
      </div>`;
    }
    function dibujarAnillosBci(ctx, e, key) {
      Chart.getChart(ctx.canvas)?.destroy();
      // weight = grosor relativo: anillo exterior grueso, un hueco transparente y el interior delgado
      const nac = { label: 'Pesos', weight: 3, ...anilloBci(e.deudaNac, e.cupoNac, ANILLO_NAC) };
      const hueco = { label: '', weight: 0.9, data: [1], backgroundColor: ['transparent'], borderWidth: 0, hoverBackgroundColor: ['transparent'] };
      const usd = { label: 'Dólares', weight: 1.2, ...anilloBci(e.deudaUsd, e.cupoUsd, ANILLO_USD) };
      cardDoughnutCharts[key] = new Chart(ctx, {
        type: 'doughnut',
        data: { labels: ['Usado', 'Libre'], datasets: [nac, hueco, usd] },
        options: {
          responsive: true, maintainAspectRatio: false, cutout: '52%',
          plugins: {
            legend: { display: false },
            tooltip: { filter: (c) => !!c.dataset.label, callbacks: { label: (c) => ` ${c.dataset.label} ${c.label.toLowerCase()}: ${c.dataset.label === 'Dólares' ? formatUSD(c.raw) : formatCLP(c.raw)}` } }
          }
        }
      });
    }

    function renderCardAnalysis() {
      const grid = document.getElementById('gridCardDoughnuts');
      if (!grid) return;

      // Filtrar según botón activo
      const visibleConfigs = CARDS_ANALYSIS_CONFIG.filter(cfg => {
        if (cfg.soloSi && !cfg.soloSi()) return false;
        if (currentCardAnalysisFilter === 'diego' && cfg.owner !== 'Diego') return false;
        if (currentCardAnalysisFilter === 'soledad' && cfg.owner !== 'Soledad') return false;
        return true;
      });

      // Los lienzos de las donas se conservan: cada gráfico se actualiza en vez de destruirse y crearse de nuevo
      const lienzos = new Map([...grid.querySelectorAll('canvas')].map(c => [c.id, c]));
      grid.innerHTML = '';

      visibleConfigs.forEach(cfg => {
        // Los traspasos entre cuentas propias suman o restan al fondo de la cuenta (no son gasto); el crédito no los recibe
        const traspasoNeto = cfg.esCredito ? 0 : netoTraspasos(cfg.key);
        const budget = cfg.getBudget() + traspasoNeto;
        const remanente = typeof cfg.getRemanente === 'function' ? cfg.getRemanente() : 0;
        let totalSpent = 0;
        const categoryMap = {};
        const recentExpenses = [];

        expenses.forEach(item => {
          const accKey = normalizeAccountKey(item.account);
          if (accKey === cfg.key) {
            const amt = Number(item.amount) || 0;
            totalSpent += amt;
            const cat = getCardExpenseCategory(item, cfg.key);
            categoryMap[cat] = (categoryMap[cat] || 0) + amt;
            recentExpenses.push(item);
          }
        });

        const machPlan = cfg.key === 'machDiego' ? getMachSemanal() : null;
        if (machPlan && machPlan.ajuste < 0) {
          totalSpent -= machPlan.ajuste;
          categoryMap['Sin registrar'] = -machPlan.ajuste;
        }

        const isSavingsCard = (cfg.key === 'mpDiego' || cfg.key === 'mpSoledad' || cfg.key === 'reservaSole');
        const isCreditCard = !!cfg.esCredito;

        // Métricas de crédito: cupo y deuda previa salen de la config; cada tarjeta descuenta su pago del mes (getPago)
        const cardCreditCupo = isCreditCard ? budget : 0;
        const cardCreditDeudaPrevia = isCreditCard ? remanente : 0;
        const cardCreditCuota = isCreditCard ? cfg.getPago() : 0;
        const bci = cfg.key === 'tcBciDiego' ? estadoBci() : null;
        const cardCreditDeuda = bci ? bci.deudaNac : isCreditCard ? Math.max(0, cardCreditDeudaPrevia + totalSpent - cardCreditCuota) : 0;
        const cardCreditDisponible = isCreditCard ? Math.max(0, cardCreditCupo - cardCreditDeuda) : 0;

        // Métricas Tarjetas de Ahorro con Remanente
        const cardSavingsRemanente = remanente;
        const cardSavingsAporte = budget;
        const cardSavingsTotalAcumulado = isSavingsCard ? Math.max(0, cardSavingsRemanente + cardSavingsAporte - totalSpent) : 0;

        // Métricas Tarjetas Operativas / Primarias
        const totalFondos = remanente + budget;
        const remaining = isCreditCard ? cardCreditDisponible : isSavingsCard ? cardSavingsTotalAcumulado : (totalFondos - totalSpent);
        const pctUsed = isCreditCard 
          ? (cardCreditCupo > 0 ? Math.min(100, Math.round((cardCreditDeuda / cardCreditCupo) * 100)) : 0) 
          : (totalFondos > 0 ? Math.min(100, Math.round((totalSpent / totalFondos) * 100)) : 0);
        const isOverspent = isCreditCard ? (cardCreditDeuda > cardCreditCupo) : (isSavingsCard ? false : remaining < 0);
        const cardIsOverspent = isOverspent;

        // Subtítulo de transferencia interna
        const traspasoHtml = traspasoNeto ? `<span>•</span> <span>🔁 Traspasos${ingresosExtra(null, cfg.key) ? ' e ingresos extra' : ''}: ${traspasoNeto > 0 ? '+' : '-'}${formatCLP(Math.abs(traspasoNeto))}</span>` : '';
        let transferHtml = '';
        if (cfg.isPrimary) {
          const sal = cfg.getTotalSalary();
          const transOut = cfg.getTotalTransfersOut();
          transferHtml = `
            <div class="card-analysis-badge-transfer" style="background:rgba(59,130,246,0.15); color:var(--monto-diego); border:1px solid rgba(59,130,246,0.3);">
              <span>🏦 Sueldo: ${formatCLP(sal)}</span>
              <span>•</span>
              <span>🔁 Transferido a cofres: -${formatCLP(transOut)}</span>
              ${remanente > 0 ? `<span>•</span> <span>⏱️ Remanente: ${formatCLP(remanente)}</span>` : ''}
              ${traspasoHtml}
            </div>
          `;
        } else {
          transferHtml = `
            <div class="card-analysis-badge-transfer" style="background:rgba(16,185,129,0.15); color:#34D399; border:1px solid rgba(16,185,129,0.3);">
              <span>📥 Fondos transferidos desde: <strong>${cfg.sourceAccount}</strong></span>
              ${machPlan ? `<span>•</span> <span>🗓️ ${machPlan.lunes.filter(l => l.transferido).length} de ${machPlan.lunes.length} lunes${machPlan.proximo ? ` · Próximo ${machPlan.proximo.etiqueta} +${formatCLP(machPlan.monto)}` : ''}</span>` : ''}
              ${remanente > 0 ? `<span>•</span> <span>⏱️ Remanente mes anterior: <strong>${formatCLP(remanente)}</strong></span>` : ''}
              ${traspasoHtml}
            </div>
          `;
        }

        const cardEl = document.createElement('div');
        cardEl.className = 'card-analysis-box';
        cardEl.style.borderTop = `4px solid ${cfg.color}`;

        const canvasId = `chartCard_${cfg.key}`;

        cardEl.innerHTML = `
          <div>
            <div style="display:flex; justify-content:space-between; align-items:flex-start;">
              <div>
                <div style="display:flex; align-items:center; gap:0.4rem;">
                  <span style="font-size:1.15rem;">${cfg.icon}</span>
                  <strong style="color:var(--text-main); font-size:0.98rem;">${cfg.name}</strong>
                </div>
                <div style="font-size:0.73rem; color:var(--text-muted); margin-top:0.15rem;">${cfg.desc}</div>
                ${transferHtml}
              </div>
              <span class="badge ${cfg.owner === 'Diego' ? 'badge-blue' : 'badge-purple'}" style="font-size:0.68rem;">${cfg.owner}</span>
            </div>

            <!-- Fila de 3 Métricas Dinámicas Según Tipo de Tarjeta -->
            <div style="display:${bci ? 'none' : 'flex'}; gap:0.4rem; margin-top:0.85rem;">
              ${isCreditCard ? `
                <div class="card-metric-pill">
                  <div class="card-metric-label">Cupo Total</div>
                  <div class="card-metric-val" style="color:#38BDF8;">${formatCLP(cardCreditCupo)}</div>
                </div>
                <div class="card-metric-pill">
                  <div class="card-metric-label">Deuda Actual</div>
                  <div class="card-metric-val" style="color:#F43F5E;">${formatCLP(cardCreditDeuda)}</div>
                </div>
                <div class="card-metric-pill">
                  <div class="card-metric-label">Cupo Disponible</div>
                  <div class="card-metric-val" style="color:${cardIsOverspent ? 'var(--monto-mal)' : 'var(--monto-ok)'};">${formatCLP(cardCreditDisponible)}</div>
                </div>
              ` : isSavingsCard ? `
                <div class="card-metric-pill">
                  <div class="card-metric-label">Ahorro Previo</div>
                  <div class="card-metric-val" style="color:#38BDF8;">${formatCLP(cardSavingsRemanente)}</div>
                </div>
                <div class="card-metric-pill">
                  <div class="card-metric-label">Aporte Mes</div>
                  <div class="card-metric-val" style="color:var(--monto-ok);">+${formatCLP(cardSavingsAporte)}</div>
                </div>
                <div class="card-metric-pill">
                  <div class="card-metric-label">Total Acumulado</div>
                  <div class="card-metric-val" style="color:var(--monto-ok);">${formatCLP(cardSavingsTotalAcumulado)}</div>
                </div>
              ` : remanente > 0 ? `
                <div class="card-metric-pill">
                  <div class="card-metric-label">Remanente Previo</div>
                  <div class="card-metric-val" style="color:#38BDF8;">${formatCLP(remanente)}</div>
                </div>
                <div class="card-metric-pill">
                  <div class="card-metric-label">${cfg.isPrimary ? 'Fondo Mes' : 'Transferido'}</div>
                  <div class="card-metric-val" style="color:var(--monto-ok);">+${formatCLP(budget)}</div>
                </div>
                <div class="card-metric-pill">
                  <div class="card-metric-label">Disponible</div>
                  <div class="card-metric-val" style="color:${isOverspent ? 'var(--monto-mal)' : 'var(--monto-ok)'};">
                    ${isOverspent ? '-' : '+'}${formatCLP(Math.abs(remaining))}
                  </div>
                </div>
              ` : `
                <div class="card-metric-pill">
                  <div class="card-metric-label">${cfg.isPrimary ? 'Fondo Neto' : 'Transferido'}</div>
                  <div class="card-metric-val" style="color:var(--text-main);">${formatCLP(budget)}</div>
                </div>
                <div class="card-metric-pill">
                  <div class="card-metric-label">Gastado</div>
                  <div class="card-metric-val" style="color:#F43F5E;">${formatCLP(totalSpent)}</div>
                </div>
                <div class="card-metric-pill">
                  <div class="card-metric-label">Disponible</div>
                  <div class="card-metric-val" style="color:${isOverspent ? 'var(--monto-mal)' : 'var(--monto-ok)'};">
                    ${isOverspent ? '-' : '+'}${formatCLP(Math.abs(remaining))}
                  </div>
                </div>
              `}
            </div>

            ${bci ? `
            <!-- Tarjeta BCI: anillo exterior = cupo en pesos, anillo interior = cupo en dólares -->
            <div class="bci-anillos">
              <div class="bci-anillos-dona"><canvas id="${canvasId}"></canvas></div>
              ${leyendaAnillosBci(bci)}
            </div>` : `
            <!-- Barra de Progreso de Consumo de la Tarjeta -->
            <div style="margin-top:0.75rem;">
              <div style="display:flex; justify-content:space-between; font-size:0.7rem; color:var(--text-muted); margin-bottom:0.25rem;">
                <span>Consumo: <strong>${pctUsed}%</strong> de fondos ${remanente > 0 && !isCreditCard && !isSavingsCard ? `(${formatCLP(totalSpent)} / ${formatCLP(totalFondos)})` : ''}</span>
                <span style="color:${isOverspent ? 'var(--monto-mal)' : 'var(--monto-ok)'}; font-weight:700;">
                  ${isOverspent ? '⚠️ Sobregiro' : '🟢 Dentro del margen'}
                </span>
              </div>
              <div style="background:rgba(255,255,255,0.08); border-radius:999px; height:6px; overflow:hidden;">
                <div style="background:${isOverspent ? 'linear-gradient(90deg, #F59E0B, #F43F5E)' : `linear-gradient(90deg, ${cfg.color}, #10B981)`}; height:100%; width:${Math.min(100, pctUsed)}%; transition:width 0.4s ease;"></div>
              </div>
            </div>

            <!-- Gráfico de Dona de Categorías de Esta Tarjeta -->
            <div style="position:relative; height:180px; display:flex; align-items:center; justify-content:center; margin-top:0.85rem;">
              <canvas id="${canvasId}"></canvas>
            </div>`}
          </div>

          <!-- Desglose de Categorías Gastadas -->
          <div style="margin-top:0.85rem; border-top:1px solid rgba(255,255,255,0.06); padding-top:0.6rem;">
            <div style="font-size:0.72rem; color:var(--text-muted); font-weight:700; margin-bottom:0.4rem; text-transform:uppercase;">
              ${Object.keys(categoryMap).length > 0 ? 'Desglose de gastos en esta cuenta:' : 'Estado de cuenta:'}
            </div>
            <div id="legend_${canvasId}" style="display:flex; flex-direction:column; gap:0.35rem; font-size:0.75rem;">
              <!-- Insertado por JS -->
            </div>
          </div>
        `;

        const detalleHtml = cardEl.innerHTML;
        const cofreAbierto = expandedCardKeys.has(cfg.key);
        cardEl.innerHTML = `
          <button type="button" class="cofre-fila" aria-expanded="${cofreAbierto}" onclick="toggleCofreDetalle('${cfg.key}')">
            <span class="cofre-nombre">${cfg.icon} ${cfg.name}</span>
            <strong class="cofre-monto" style="color:${remaining < 0 ? 'var(--monto-mal)' : 'var(--monto-ok)'};">${remaining < 0 ? '-' : ''}${formatCLP(Math.abs(remaining))}</strong>
            <span class="cofre-barra"><span style="width:${pctUsed}%; background:${remaining < 0 ? '#F43F5E' : cfg.color};"></span></span>
            <span class="cofre-sub">${remaining < 0 ? '⚠️ Sobregiro' : isCreditCard ? 'Cupo disponible' : 'Disponible'} · ${pctUsed}% usado${bci ? ` · ${formatUSD(bci.libreUsd)} libres en dólares` : ''}</span>
          </button>
          <div class="card-detalle" id="detalle_${cfg.key}" style="display:${cofreAbierto ? 'block' : 'none'};">${detalleHtml}</div>`;

        grid.appendChild(cardEl);
        if (lienzos.has(canvasId)) {
          cardEl.querySelector(`#${canvasId}`).replaceWith(lienzos.get(canvasId));
          lienzos.delete(canvasId);
        }

        cardChartDrawers[cfg.key] = () => {
          const ctx = document.getElementById(canvasId)?.getContext('2d');
          if (!ctx) return;

          const catEntries = Object.entries(categoryMap);
          let labels = [];
          let dataValues = [];
          let bgColors = [];
          const palette = ['#3B82F6', '#10B981', '#F59E0B', '#A855F7', '#EC4899', '#06B6D4', '#8B5CF6', '#F97316', '#14B8A6', '#EAB308'];

          const legendEl = document.getElementById(`legend_${canvasId}`);

          if (catEntries.length > 0) {
            labels = catEntries.map(([k]) => k);
            dataValues = catEntries.map(([_, v]) => v);
            bgColors = labels.map((_, i) => palette[i % palette.length]);

            if (legendEl) {
              legendEl.innerHTML = catEntries.map(([cat, amt], i) => {
                const pct = totalSpent > 0 ? ((amt / totalSpent) * 100).toFixed(1) : 0;
                return `
                  <div style="display:flex; justify-content:space-between; align-items:center;">
                    <div style="display:flex; align-items:center; gap:0.35rem;">
                      <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${bci ? 'var(--text-muted)' : palette[i % palette.length]};"></span>
                      <span style="color:var(--text-main); font-weight:600;">${escapeHtml(cat)}</span>
                    </div>
                    <div>
                      <strong style="color:var(--text-main); font-family:monospace;">${formatCLP(amt)}</strong>
                      <span style="color:var(--text-muted); font-size:0.68rem;">(${pct}%)</span>
                    </div>
                  </div>
                `;
              }).join('');
            }
          } else {
            labels = ['Sin gastos registrados aún'];
            dataValues = [1];
            bgColors = ['rgba(255, 255, 255, 0.08)'];

            if (legendEl) {
              legendEl.innerHTML = `
                <div style="color:var(--text-muted); font-style:italic; padding:0.25rem 0;">
                  ✨ 100% de fondos disponibles (${formatCLP(totalFondos)}) sin compras registradas aún este mes.
                  ${remanente > 0 ? `<br><span style="font-size:0.68rem; color:#94A3B8;">(Remanente anterior: ${formatCLP(remanente)} + Asignación mes: ${formatCLP(budget)})</span>` : ''}
                </div>
              `;
            }
          }

          if (bci) { dibujarAnillosBci(ctx, bci, cfg.key); return; }
          const etiqueta = (c) => {
            if (totalSpent === 0) return ' Fondos 100% intactos';
            const pct = totalSpent > 0 ? ((c.raw / totalSpent) * 100).toFixed(1) : 0;
            return ` ${c.label}: ${formatCLP(c.raw)} (${pct}%)`;
          };
          const previo = cardDoughnutCharts[cfg.key];
          if (previo && previo.canvas === ctx.canvas) {
            previo.data.labels = labels;
            Object.assign(previo.data.datasets[0], { data: dataValues, backgroundColor: bgColors, borderColor: chartBorderColor() });
            previo.options.plugins.tooltip.callbacks.label = etiqueta;
            previo.update('none');
            return;
          }
          Chart.getChart(ctx.canvas)?.destroy();
          cardDoughnutCharts[cfg.key] = new Chart(ctx, {
            type: 'doughnut',
            data: {
              labels: labels,
              datasets: [{
                data: dataValues,
                backgroundColor: bgColors,
                borderWidth: 2,
                borderColor: chartBorderColor()
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: {
                legend: { display: false },
                tooltip: { callbacks: { label: etiqueta } }
              },
              cutout: '62%'
            }
          });
        };
        if (cofreAbierto) setTimeout(cardChartDrawers[cfg.key], 60);
      });
      // Cuentas que dejaron de verse (filtro Diego/Soledad): sus gráficos no quedan huérfanos
      lienzos.forEach(c => Chart.getChart(c)?.destroy());
      Object.keys(cardDoughnutCharts).forEach(k => { if (!cardDoughnutCharts[k].canvas?.isConnected) delete cardDoughnutCharts[k]; });
    }

    function toggleCofreDetalle(key) {
      const abierto = !expandedCardKeys.has(key);
      if (abierto) expandedCardKeys.add(key); else expandedCardKeys.delete(key);
      const detalle = document.getElementById(`detalle_${key}`);
      if (detalle) detalle.style.display = abierto ? 'block' : 'none';
      detalle?.closest('.card-analysis-box')?.querySelector('.cofre-fila')?.setAttribute('aria-expanded', String(abierto));
      if (abierto) cardChartDrawers[key]?.();
    }

    function elegirDona(cual) {
      document.querySelectorAll('.dona-opcion, .dona-selector button').forEach(el => el.classList.toggle('activa', el.dataset.dona === cual));
      document.querySelectorAll('.dona-opcion.activa canvas').forEach(c => Chart.getChart(c)?.resize());
    }

    const HIST_CUENTAS = [
      { k: 'luz', nombre: 'Luz', icono: '⚡', color: '#3B82F6' },
      { k: 'gas', nombre: 'Gas', icono: '🔥', color: '#F59E0B' },
      { k: 'agua', nombre: 'Agua', icono: '💧', color: '#10B981' },
      { k: 'gc', nombre: 'Gasto Común', icono: '🏢', color: '#A855F7' },
      { k: 'claro', nombre: 'Plan Claro', icono: '📱', color: '#06B6D4' },
      { k: 'michis', nombre: 'Michis', icono: '🐱', color: '#EC4899' },
      { k: 'hipo', nombre: 'Hipotecario', icono: '🏦', color: '#F43F5E' },
      { k: 'total', nombre: 'Total del mes', icono: '💰', color: '#34D399' }
    ];
    // Vista de Diego: sus gastos del día a día (solo lo que él pagó), comparados con el mes anterior
    const HIST_CUENTAS_DIEGO = [
      { k: 'd_total', nombre: 'Total de mis gastos', icono: '💰', color: '#34D399' },
      { k: 'd_pasajes', nombre: 'Pasajes bus', icono: '🚌', color: '#3B82F6' },
      { k: 'd_traslados', nombre: 'Uber / Metro', icono: '🚗', color: '#06B6D4' },
      { k: 'd_turno', nombre: 'Snacks turno', icono: '🥪', color: '#F59E0B' },
      { k: 'd_combustible', nombre: 'Combustible', icono: '⛽', color: '#F97316' },
      { k: 'd_arriendo', nombre: 'Arriendo Huasco', icono: '🏠', color: '#A855F7' },
      { k: 'd_servHuasco', nombre: 'Serv. Huasco', icono: '💡', color: '#EAB308' },
      { k: 'd_entel', nombre: 'Planes Entel', icono: '📱', color: '#10B981' },
      { k: 'd_internet', nombre: 'Internet', icono: '🌐', color: '#14B8A6' },
      { k: 'd_streaming', nombre: 'Streaming', icono: '📺', color: '#EC4899' },
      { k: 'd_suscripciones', nombre: 'Suscripciones', icono: '🔁', color: '#8B5CF6' },
      { k: 'd_salidas', nombre: 'Comida fuera', icono: '🍽️', color: '#F43F5E' },
      { k: 'd_remedios', nombre: 'Remedios', icono: '💊', color: '#64748B' }
    ];
    const HIST_GRUPOS = {
      casa: { nombre: '🏠 Cuentas de la casa', cuentas: HIST_CUENTAS, desc: 'Elige una cuenta para ver cómo ha cambiado mes a mes.' },
      diego: { nombre: '🔵 Gastos de Diego', cuentas: HIST_CUENTAS_DIEGO, desc: 'Lo que pagó Diego, comparado con el mes anterior. Hay detalle desde octubre 2026.' }
    };
    const HIST_MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const histEstado = { cuenta: 'luz', vista: 'tiempo', rango: 12, grupo: null };

    function setHistorico(cambio) {
      // Elegir una cuenta de la otra vista cambia de vista; al cambiar de grupo se abre su primera cuenta
      if (cambio.cuenta && !cambio.grupo) cambio = { grupo: HIST_CUENTAS_DIEGO.some(c => c.k === cambio.cuenta) ? 'diego' : 'casa', ...cambio };
      if (cambio.grupo && cambio.grupo !== histEstado.grupo && !cambio.cuenta) cambio = { cuenta: HIST_GRUPOS[cambio.grupo].cuentas[0].k, vista: 'tiempo', ...cambio };
      Object.assign(histEstado, cambio);
      renderHistoricoPanel();
    }

    // Un mes en $0 es una boleta que no llegó, no un gasto cero: la línea no debe caer
    function resumenCuentaHist(meses, k) {
      const validos = meses.filter(m => (m[k] || 0) > 0);
      if (!validos.length) return null;
      // El mes en curso se muestra como último, pero no cuenta en promedio, máximo ni mínimo
      const cerrados = validos.filter(m => !m.enCurso);
      if (!cerrados.length) return null;
      const orden = [...cerrados].sort((a, b) => a[k] - b[k]);
      const ultimo = validos[validos.length - 1];
      const [mes, anio] = ultimo.code.split('-');
      const anterior = validos.find(m => m.code === `${mes}-${String(Number(anio) - 1).padStart(2, '0')}`) || null;
      // Mes cerrado justo antes del último (para comparar mes a mes)
      const previo = validos.length > 1 ? validos[validos.length - 2] : null;
      return { promedio: Math.round(cerrados.reduce((s, m) => s + m[k], 0) / cerrados.length), minimo: orden[0], maximo: orden[orden.length - 1], ultimo, anterior, previo };
    }

    // Gastos de Diego: contra el mes anterior. El mes en curso se va sumando, así que muestra cuánto lleva
    function comparacionMesHist(r, k) {
      const p = r.previo;
      if (!p) return '';
      if (r.ultimo.enCurso) {
        if (r.ultimo[k] === p[k]) return `<span class="hist-igual">Igual que ${escapeHtml(p.code)}</span>`;
        if (r.ultimo[k] > p[k]) return `<span class="hist-sube">▲ Ya superaste ${escapeHtml(p.code)} (${formatCLP(p[k])})</span>`;
        return `<span class="hist-igual">Llevas ${Math.round(r.ultimo[k] / p[k] * 100)}% de ${escapeHtml(p.code)} (${formatCLP(p[k])})</span>`;
      }
      const pct = Math.round(((r.ultimo[k] - p[k]) / p[k]) * 100);
      if (pct === 0) return `<span class="hist-igual">Igual que ${escapeHtml(p.code)}</span>`;
      return `<span class="${pct > 0 ? 'hist-sube' : 'hist-baja'}">${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}% ${pct > 0 ? 'más' : 'menos'} que ${escapeHtml(p.code)}</span>`;
    }

    function comparacionHist(r, k) {
      if (k.startsWith('d_')) return comparacionMesHist(r, k);
      // Estos se van sumando durante el mes: compararlos a medias diría que bajaron
      if (r.ultimo.enCurso && ['michis', 'total'].includes(k)) return '<span class="hist-igual">Mes en curso: aún puede subir</span>';
      if (!r.anterior) return '';
      const pct = Math.round(((r.ultimo[k] - r.anterior[k]) / r.anterior[k]) * 100);
      if (pct === 0) return `<span class="hist-igual">Igual que ${escapeHtml(r.anterior.code)}</span>`;
      return `<span class="${pct > 0 ? 'hist-sube' : 'hist-baja'}">${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)}% ${pct > 0 ? 'más' : 'menos'} que ${escapeHtml(r.anterior.code)}</span>`;
    }

    function renderHistoricoPanel() {
      const cont = document.getElementById('histServicios');
      if (!cont) return;
      const cerrados = getConsolidatedHistoricalMonths();
      const enCurso = mesEnCursoHist();
      const todos = cerrados.some(m => m.code === enCurso.code) ? cerrados : [...cerrados, enCurso];
      // Cada teléfono abre la vista de su dueño; los dos pueden cambiarla
      if (!histEstado.grupo) histEstado.grupo = localStorage.getItem('yo_soy_telefono') === 'Diego' ? 'diego' : 'casa';
      if (histEstado.grupo === 'diego' && !HIST_CUENTAS_DIEGO.some(c => c.k === histEstado.cuenta)) histEstado.cuenta = HIST_CUENTAS_DIEGO[0].k;
      const grupo = HIST_GRUPOS[histEstado.grupo];
      const deDiego = histEstado.grupo === 'diego';
      const cuenta = grupo.cuentas.find(c => c.k === histEstado.cuenta);
      const comparar = !cuenta;
      const clavesVista = comparar ? ['luz', 'gas', 'agua'] : [cuenta.k];
      // Los gastos de Diego solo existen en los meses con detalle: los meses sin él no son $0
      const meses = deDiego ? todos.filter(m => m[cuenta.k] !== undefined) : todos.filter(m => !m.enCurso || clavesVista.some(k => m[k] > 0));
      const vista = comparar || deDiego ? 'tiempo' : histEstado.vista;

      const boton = (activo, attrs, texto) => `<button type="button" class="hist-chip${activo ? ' activa' : ''}" aria-pressed="${activo}" ${attrs}>${texto}</button>`;
      document.getElementById('histGrupos').innerHTML = Object.entries(HIST_GRUPOS).map(([g, x]) => boton(g === histEstado.grupo, `onclick="setHistorico({ grupo: '${g}' })"`, x.nombre)).join('');
      document.getElementById('histDesc').textContent = grupo.desc;
      // En la vista de Diego se ocultan los rubros que todavía no tienen gastos
      const conDatos = grupo.cuentas.filter(c => !deDiego || c.k === histEstado.cuenta || todos.some(m => m[c.k] > 0));
      cont.innerHTML = conDatos.map(c => boton(c.k === histEstado.cuenta, `onclick="setHistorico({ cuenta: '${c.k}' })"`, `${c.icono} ${c.nombre}`)).join('')
        + (deDiego ? '' : boton(comparar, `onclick="setHistorico({ cuenta: 'comparar' })"`, '📊 Comparar servicios'));
      document.getElementById('histVistas').innerHTML = boton(vista === 'tiempo', `onclick="setHistorico({ vista: 'tiempo' })"`, 'En el tiempo')
        + (deDiego ? '' : boton(vista === 'anios', `${comparar ? 'disabled' : ''} onclick="setHistorico({ vista: 'anios' })"`, 'Por año'));
      document.getElementById('histRangos').innerHTML = vista === 'anios' ? '' : boton(histEstado.rango === 12, `onclick="setHistorico({ rango: 12 })"`, '12 meses') + boton(histEstado.rango === 0, `onclick="setHistorico({ rango: 0 })"`, 'Todo');

      const destacado = document.getElementById('histDestacado');
      const r = cuenta ? resumenCuentaHist(meses, cuenta.k) : null;
      destacado.innerHTML = !r ? `<p class="hist-nota">${comparar ? 'Luz, Gas y Agua juntas, para comparar su temporada alta y baja.' : 'Todavía no hay un mes cerrado con este gasto para comparar.'}</p>` : `
        <div class="hist-principal"><small>${escapeHtml(r.ultimo.code)}${r.ultimo.enCurso ? ' · en curso' : ''}</small><strong>${formatCLP(r.ultimo[cuenta.k])}</strong>${comparacionHist(r, cuenta.k)}</div>
        <div class="hist-datos">
          <div><small>Promedio</small><strong>${formatCLP(r.promedio)}</strong></div>
          <div><small>Máximo · <span style="white-space:nowrap">${escapeHtml(r.maximo.code)}</span></small><strong class="hist-sube">${formatCLP(r.maximo[cuenta.k])}</strong></div>
          <div><small>Mínimo · <span style="white-space:nowrap">${escapeHtml(r.minimo.code)}</span></small><strong class="hist-baja">${formatCLP(r.minimo[cuenta.k])}</strong></div>
        </div>`;

      document.getElementById('histResumen').innerHTML = grupo.cuentas.map(c => {
        const x = resumenCuentaHist(todos, c.k);
        if (!x) return '';
        return `<button type="button" class="hist-fila${c.k === histEstado.cuenta ? ' activa' : ''}" onclick="setHistorico({ cuenta: '${c.k}' }); document.getElementById('histServicios').scrollIntoView({ block: 'center' });">
          <span class="hist-fila-nombre">${c.icono} ${c.nombre}</span>
          <strong>${formatCLP(x.promedio)}</strong>
          <small>Último ${formatCLP(x.ultimo[c.k])} (${escapeHtml(x.ultimo.code)})</small>
          <small class="hist-fila-comp">${comparacionHist(x, c.k)}</small>
        </button>`;
      }).join('');

      const canvas = document.getElementById('chartHistorico');
      if (!canvas || !canvas.offsetParent) return;
      if (chartHistorico) chartHistorico.destroy();
      const grid = temaClaro() ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.06)';
      const tick = temaClaro() ? '#475569' : '#94A3B8';
      const valor = (m, k) => (m[k] || 0) > 0 ? m[k] : null;
      let labels, datasets;

      if (vista === 'anios') {
        const anios = [...new Set(meses.map(m => m.code.split('-')[1]))];
        const tonos = ['#64748B', '#A855F7', cuenta.color, '#F59E0B'];
        labels = HIST_MESES;
        datasets = anios.map((a, i) => ({
          label: `20${a}`,
          data: HIST_MESES.map(n => { const m = meses.find(x => x.code === `${n}-${a}`); return m ? valor(m, cuenta.k) : null; }),
          borderColor: i === anios.length - 1 ? cuenta.color : tonos[i % 2],
          backgroundColor: 'transparent',
          borderWidth: i === anios.length - 1 ? 3 : 2,
          tension: 0.3, spanGaps: true, pointRadius: 3
        }));
      } else {
        const visibles = histEstado.rango ? meses.slice(-histEstado.rango) : meses;
        labels = visibles.map(m => m.code);
        // Tramo punteado hacia el mes en curso
        const segment = { borderDash: (s) => visibles[s.p1DataIndex]?.enCurso ? [5, 4] : undefined };
        if (comparar) {
          datasets = HIST_CUENTAS.filter(c => ['luz', 'gas', 'agua'].includes(c.k)).map(c => ({
            label: `${c.icono} ${c.nombre}`, data: visibles.map(m => valor(m, c.k)),
            borderColor: c.color, backgroundColor: 'transparent', borderWidth: 2, tension: 0.3, spanGaps: true, pointRadius: 2, segment
          }));
        } else {
          const datos = visibles.map(m => valor(m, cuenta.k));
          const validos = datos.filter((v, i) => v !== null && !visibles[i].enCurso);
          const alto = Math.max(...validos), bajo = Math.min(...validos);
          const color = (v, base) => v === alto ? '#F43F5E' : v === bajo ? '#10B981' : base;
          datasets = [
            { label: cuenta.nombre, data: datos, borderColor: cuenta.color, backgroundColor: `${cuenta.color}22`, fill: true, borderWidth: 3, tension: 0.3, spanGaps: true, segment,
              pointRadius: datos.map(v => v === alto || v === bajo ? 6 : 3), pointBackgroundColor: datos.map(v => color(v, cuenta.color)), pointBorderColor: datos.map(v => color(v, cuenta.color)) },
            { label: 'Promedio', data: visibles.map(() => r ? r.promedio : null), borderColor: tick, borderDash: [6, 5], borderWidth: 1.5, pointRadius: 0, fill: false }
          ];
        }
      }

      chartHistorico = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: { labels, datasets },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          scales: {
            y: { beginAtZero: cuenta?.k !== 'hipo', grid: { color: grid }, ticks: { color: tick, callback: (v) => `$${Math.round(v / 1000)}k` } },
            x: { grid: { display: false }, ticks: { color: tick, autoSkip: false, maxRotation: 0,
              // Se saltan etiquetas contando desde el final, para que el último mes siempre se lea
              callback(v, i, t) { return (t.length - 1 - i) % Math.ceil(t.length / (mobileLayout.matches ? 6 : 14)) ? null : this.getLabelForValue(v); } } }
          },
          plugins: {
            legend: { position: 'bottom', labels: { color: chartTextColor(), boxWidth: 14, font: { size: 12 } } },
            tooltip: { filter: (i) => i.raw !== null, callbacks: { label: (c) => ` ${c.dataset.label}: ${formatCLP(c.raw)}` } }
          }
        }
      });
    }

    function renderCardAnalysisSection() {
      renderCardAnalysis();
    }
const detalleCategoria = {};
    const QUIEN_POR_DONA = { chartMesCategoriasGlobal: null, chartMesCategoriasDiego: 'Diego', chartMesCategoriasSoledad: 'Soledad' };

    function mostrarDetalleCategoria(canvasId, categoria, mantener = false) {
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;
      let caja = document.getElementById(`det_${canvasId}`);
      if (!caja) {
        caja = document.createElement('div');
        caja.id = `det_${canvasId}`;
        caja.className = 'categoria-detalle';
        canvas.closest('.card').appendChild(caja);
      }
      if (!mantener && detalleCategoria[canvasId] === categoria) {
        delete detalleCategoria[canvasId];
        caja.innerHTML = '';
        return;
      }
      detalleCategoria[canvasId] = categoria;
      const quien = QUIEN_POR_DONA[canvasId];
      const gastos = expenses
        .filter(e => normalizeExpenseCategory(e.category, e.desc) === categoria)
        .filter(e => !quien || e.payer === quien || e.payer === 'Ambos')
        .map(e => ({ ...e, monto: (Number(e.amount) || 0) * (quien && e.payer === 'Ambos' ? 0.5 : 1) }))
        .sort((x, y) => y.monto - x.monto);
      const total = gastos.reduce((s, e) => s + e.monto, 0);
      const regla = CATEGORIAS_GASTO.find(c => c.nombre === categoria);
      caja.innerHTML = `
        <div class="categoria-detalle-cabeza">
          <div><strong>${escapeHtml(categoria)}</strong><small>${escapeHtml(regla ? regla.incluye : 'Gastos que no calzan en otra categoría.')}</small></div>
          <button type="button" class="sheet-close" aria-label="Cerrar detalle" onclick="mostrarDetalleCategoria('${canvasId}', detalleCategoria['${canvasId}'])">✕</button>
        </div>
        <div class="categoria-detalle-total">${gastos.length} ${gastos.length === 1 ? 'gasto' : 'gastos'} · <strong>${formatCLP(total)}</strong></div>
        ${gastos.map(e => `
          <div class="categoria-detalle-fila">
            <span><strong>${escapeHtml(e.desc || e.category)}</strong><small>${escapeHtml(e.date || '')} · ${escapeHtml(e.payer)}${quien && e.payer === 'Ambos' ? ' (50%)' : ''} · ${escapeHtml(e.category || '')}</small></span>
            <strong>${formatCLP(e.monto)}</strong>
          </div>`).join('')}`;
      if (!mantener) caja.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function buildCategoryDoughnut(canvasId, catMap, currentChart, totalAmt, palette) {
      const ctx = document.getElementById(canvasId)?.getContext('2d');
      if (!ctx) return null;
      if (currentChart) currentChart.destroy();

      const activeEntries = Object.entries(catMap).filter(([_, val]) => val > 0);
      let labels = activeEntries.map(([k]) => k);
      let dataValues = activeEntries.map(([_, v]) => v);
      let bgColors = labels.map((_, i) => palette[i % palette.length]);

      if (dataValues.length === 0) {
        labels = ['Sin gastos registrados'];
        dataValues = [1];
        bgColors = ['rgba(255, 255, 255, 0.1)'];
      }

      const grafico = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: labels,
          datasets: [{
            data: dataValues,
            backgroundColor: bgColors,
            borderColor: chartBorderColor(),
            borderWidth: 2
          }]
        },
        options: {
        onClick: (evt, elementos, chart) => { if (elementos.length && totalAmt > 0) mostrarDetalleCategoria(canvasId, chart.data.labels[elementos[0].index]); },
        onHover: (evt, elementos) => { evt.native.target.style.cursor = elementos.length && totalAmt > 0 ? 'pointer' : 'default'; },
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: {
              position: mobileLayout.matches ? 'bottom' : 'right',
              onClick: (evt, item, legend) => { if (totalAmt > 0) mostrarDetalleCategoria(canvasId, legend.chart.data.labels[item.index]); },
              labels: {
                color: chartTextColor(), font: { size: mobileLayout.matches ? 12 : 10, weight: '600' }, boxWidth: 12,
                generateLabels: (chart) => Chart.overrides.doughnut.plugins.legend.labels.generateLabels(chart).map(l => ({
                  ...l,
                  text: totalAmt > 0 ? `${l.text}: ${formatCLP(chart.data.datasets[0].data[l.index])}` : l.text
                }))
              }
            },
            tooltip: {
              callbacks: {
                label: (ctx) => {
                  if (totalAmt === 0) return ' Sin gastos registrados aún';
                  const pct = totalAmt > 0 ? ((ctx.raw / totalAmt) * 100).toFixed(1) : 0;
                  return ` ${ctx.label}: ${formatCLP(ctx.raw)} (${pct}%)`;
                }
              }
            }
          },
          cutout: '62%'
        }
      });
      if (detalleCategoria[canvasId]) mostrarDetalleCategoria(canvasId, detalleCategoria[canvasId], true);
      return grafico;
    }
