// Pestaña Análisis (donas, Limache vs Huasco) y arranque de la app (DOMContentLoaded, service worker).
// Parte de index.html: se carga como script clásico, en orden; comparte el ámbito global con los demás módulos.
    // ==============================================================
    // FUNCIÓN DE ANÁLISIS DEL MES ACTUAL (3 DONAS: GLOBAL, DIEGO, SOLEDAD)
    // ==============================================================
    // Gastos de Diego por lugar; los antiguos sin lugar se estiman por su categoría
    function totalesLugarDiego() {
      const t = { Limache: 0, Huasco: 0, nLimache: 0, nHuasco: 0, estimados: 0 };
      expenses.filter(g => g.payer === 'Diego').forEach(g => {
        const lugar = g.lugar || adivinarLugar(`${g.category || ''} ${g.desc || ''}`);
        if (!g.lugar) t.estimados++;
        t[lugar] += Number(g.amount) || 0;
        t['n' + lugar]++;
      });
      return t;
    }

    // Reparto Limache/Huasco de un mes: usa lo guardado al cerrar o lo calcula de sus gastos
    function lugarDeMes(mes) {
      if (mes.lugarDiego) return mes.lugarDiego;
      const t = { Limache: 0, Huasco: 0 };
      (mes.gastosDiarios || []).filter(g => g.payer === 'Diego').forEach(g => {
        t[g.lugar || adivinarLugar(`${g.category || ''} ${g.desc || ''}`)] += Number(g.amount) || 0;
      });
      return t;
    }

    function renderLugarHistorial() {
      const cont = document.getElementById('lugarHistorialLista');
      if (!cont) return;
      const meses = parseSeguro(localStorage.getItem('db_historial_meses'), [])
        .filter(m => m.estado === 'Cerrado' && (m.lugarDiego || (m.gastosDiarios || []).length))
        .map(m => ({ nombre: m.nombre, ...lugarDeMes(m) }));
      const actual = totalesLugarDiego();
      if (!meses.some(m => matchMonth(m, currentActiveMonth))) meses.unshift({ nombre: `${currentActiveMonth} (en curso)`, Limache: actual.Limache, Huasco: actual.Huasco });
      cont.innerHTML = meses.map(m => {
        const total = m.Limache + m.Huasco;
        const pctH = total > 0 ? Math.round(m.Huasco / total * 100) : 0;
        return `<div class="lugar-mes"><div class="lugar-mes-cabeza"><strong>${escapeHtml(m.nombre)}</strong><span>${formatCLP(total)}</span></div>
          <div class="lugar-barra"><span style="width:${total ? 100 - pctH : 50}%; background:#3B82F6;"></span><span style="width:${total ? pctH : 50}%; background:#14B8A6;"></span></div>
          <div class="lugar-mes-pie"><span>🏡 ${formatCLP(m.Limache)}</span><span>⛰️ ${formatCLP(m.Huasco)} · ${pctH}%</span></div></div>`;
      }).join('') || '<p class="hist-nota">Aún no hay meses con gastos guardados.</p>';
    }

    // Lista de gastos de Diego de un lugar; tocar de nuevo el mismo lugar la cierra
    let lugarAbierto = null;
    function mostrarDetalleLugar(lugar, mantener = false) {
      const caja = document.getElementById('lugarDetalle');
      if (!caja) return;
      if (!mantener && lugarAbierto === lugar) lugar = null;
      lugarAbierto = lugar;
      document.querySelectorAll('.lugar-total').forEach(b => b.classList.toggle('activa', b.dataset.lugar === lugar));
      if (!lugar) { caja.innerHTML = ''; return; }
      const gastos = expenses
        .filter(g => g.payer === 'Diego' && (g.lugar || adivinarLugar(`${g.category || ''} ${g.desc || ''}`)) === lugar)
        .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const total = gastos.reduce((s, g) => s + (Number(g.amount) || 0), 0);
      caja.innerHTML = `
        <div class="categoria-detalle-cabeza">
          <div><strong>${lugar === 'Huasco' ? '⛰️ Huasco (departamento)' : '🏡 Limache (casa)'}</strong><small>Gastos que pagó Diego este mes</small></div>
          <button type="button" class="sheet-close" aria-label="Cerrar detalle" onclick="mostrarDetalleLugar('${lugar}')">✕</button>
        </div>
        <div class="categoria-detalle-total">${gastos.length} ${gastos.length === 1 ? 'gasto' : 'gastos'} · <strong>${formatCLP(total)}</strong></div>
        ${gastos.map(g => `
          <div class="categoria-detalle-fila">
            <span><strong>${escapeHtml(g.desc || g.category)}</strong><small>${escapeHtml(g.date || '')} · ${escapeHtml(g.category || '')}${g.lugar ? '' : ' · lugar estimado'}</small></span>
            <strong>${formatCLP(g.amount)}</strong>
          </div>`).join('')}`;
      if (!mantener) caja.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function renderLugarDiego() {
      if (lugarAbierto) setTimeout(() => mostrarDetalleLugar(lugarAbierto, true));
      const t = totalesLugarDiego();
      const total = t.Limache + t.Huasco;
      const pctH = total > 0 ? Math.round(t.Huasco / total * 100) : 0;
      const poner = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
      poner('lugarTotLimache', formatCLP(t.Limache));
      poner('lugarTotHuasco', formatCLP(t.Huasco));
      poner('lugarCntLimache', `${t.nLimache} ${t.nLimache === 1 ? 'gasto' : 'gastos'} · ${total > 0 ? 100 - pctH : 0}%`);
      poner('lugarCntHuasco', `${t.nHuasco} ${t.nHuasco === 1 ? 'gasto' : 'gastos'} · ${pctH}%`);
      poner('lugarPctHuasco', total > 0 ? '' : 'Sin gastos');
      poner('lugarSinAsignar', t.estimados ? `${t.estimados} ${t.estimados === 1 ? 'gasto sin lugar se estimó' : 'gastos sin lugar se estimaron'} por su categoría.` : '');
      const bl = document.getElementById('lugarBarLimache'), bh = document.getElementById('lugarBarHuasco');
      if (bl) bl.style.width = (total > 0 ? 100 - pctH : 50) + '%';
      if (bh) bh.style.width = (total > 0 ? pctH : 50) + '%';
    }

    // Detalle de cada tarjeta de arriba: se abre bajo su fila; tocar de nuevo la misma la cierra
    let kpiAbierto = null;
    let kpiFiltro = 'todos';
    function filtrarKpi(filtro) {
      kpiFiltro = filtro;
      mostrarDetalleKpi(kpiAbierto, true);
    }

    function mostrarDetalleKpi(kpi, mantener = false) {
      const caja = document.getElementById('kpiDetalle');
      if (!caja) return;
      if (!mantener) { kpi = kpiAbierto === kpi ? null : kpi; kpiFiltro = 'todos'; }
      kpiAbierto = kpi;
      const tarjetas = [...document.querySelectorAll('.kpi-card[data-kpi]')];
      tarjetas.forEach(t => t.setAttribute('aria-expanded', String(t.dataset.kpi === kpi)));
      if (!kpi) { caja.innerHTML = ''; return; }
      const tarjeta = tarjetas.find(t => t.dataset.kpi === kpi);
      const scroll = caja.querySelector('.kpi-lista')?.scrollTop || 0;
      tarjetas.filter(t => t.offsetTop === tarjeta.offsetTop).pop().after(caja);

      const suma = (lista) => lista.reduce((s, g) => s + (Number(g.amount) || 0), 0);
      const conSigno = (v) => (v < 0 ? '-' : '') + formatCLP(Math.abs(v));
      const fila = (nombre, monto, nota = '', clase = '') => `<div class="categoria-detalle-fila ${clase}"><span><strong>${escapeHtml(nombre)}</strong>${nota ? `<small>${escapeHtml(nota)}</small>` : ''}</span><strong>${conSigno(monto)}</strong></div>`;
      const barra = (pct, mal) => `<div class="kpi-barra${mal ? ' mal' : ''}"><span style="width:${Math.max(0, Math.min(100, pct))}%"></span></div>`;
      const listaGastos = (lista) => `<div class="kpi-lista">${[...lista].sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0)).map(g => `
        <button type="button" class="categoria-detalle-fila kpi-gasto" onclick="openEditExpenseModal(${expenses.indexOf(g)})"><span><strong>${escapeHtml(g.desc || g.category)}</strong><small>${escapeHtml(g.date || '')} · ${escapeHtml(g.payer || '')}</small></span><strong>${formatCLP(g.amount)}</strong></button>`).join('') || '<p class="hist-nota">No hay gastos aquí.</p>'}</div>`;
      const chips = (opciones) => `<div class="hist-chips">${opciones.map(([k, texto]) => `<button type="button" class="hist-chip${k === kpiFiltro ? ' activa' : ''}" aria-pressed="${k === kpiFiltro}" onclick="filtrarKpi('${k}')">${texto}</button>`).join('')}</div>`;

      const diego = userProfile.diegoSalary || PERFIL_INICIAL.diegoSalary;
      const sole = userProfile.soledadSalary || PERFIL_INICIAL.soledadSalary;
      const vistas = {
        ingresos() {
          const previo = parseSeguro(localStorage.getItem('db_historial_meses'), []).find(m => m && m.estado === 'Cerrado' && getNextMonthLabel(m.nombre) === currentActiveMonth);
          const persona = (nombre, monto, antes) => {
            const dif = monto - (Number(antes) || 0);
            return fila(nombre, monto, `${Math.round(monto / (diego + sole) * 100)}% del total${antes ? dif ? ` · ${formatCLP(Math.abs(dif))} ${dif > 0 ? 'más' : 'menos'} que el mes pasado` : ' · igual que el mes pasado' : ''}`) + barra(monto / (diego + sole) * 100);
          };
          return ['Ingresos del mes', 'Cuánto aporta cada sueldo', persona('Diego', diego, previo?.diegoSal) + persona('Soledad', sole, previo?.soleSal)
            + traspasos.filter(t => t.from === ORIGEN_INGRESO).map(t => fila(t.desc || ORIGEN_INGRESO, Number(t.amount) || 0, `${t.date} · ${t.to}`)).join('')
            + `<button type="button" class="btn-secondary kpi-accion" onclick="goToTab('tab-cuentas')">Cambiar sueldos o ingresos extra</button>`];
        },
        gastos() {
          const lista = expenses.filter(g => kpiFiltro === 'todos' || isExpenseFijo(g.category, g.desc) === (kpiFiltro === 'fijos'));
          return ['Gastos del mes', 'Toca un gasto para editarlo', chips([['todos', 'Todos'], ['fijos', 'Fijos'], ['variables', 'Variables']])
            + `<div class="categoria-detalle-total">${lista.length} ${lista.length === 1 ? 'gasto' : 'gastos'} · <strong>${formatCLP(suma(lista))}</strong></div>` + listaGastos(lista)];
        },
        desvio() {
          const real = {};
          expenses.forEach(g => { const id = itemIdDeGasto(g) || ''; real[id] = (real[id] || 0) + (Number(g.amount) || 0); });
          const items = currentAuditItems.filter(it => !esAhorroPropio(it)).map(it => ({ nombre: it.name, meta: Number(it.base) || 0, real: real[it.id] || 0 }));
          const otros = suma(expenses) - items.reduce((s, it) => s + it.real, 0);
          if (otros > 0) items.push({ nombre: 'Gastos sin cuenta en el presupuesto', meta: 0, real: otros });
          const lista = items.filter(it => (it.meta || it.real) && (kpiFiltro === 'todos' || (kpiFiltro === 'pasadas' ? it.real > it.meta : it.real < it.meta)))
            .sort((a, b) => kpiFiltro === 'quedan' ? (b.meta - b.real) - (a.meta - a.real) : (b.real - b.meta) - (a.real - a.meta));
          return ['Presupuesto por cuenta', 'Lo gastado contra la meta de cada una', chips([['todos', 'Todas'], ['pasadas', 'Pasadas'], ['quedan', 'Por gastar']])
            + `<div class="kpi-lista">${lista.map(it => fila(it.nombre, it.real, `de ${formatCLP(it.meta)} · ${it.real > it.meta ? `pasada por ${formatCLP(it.real - it.meta)}` : it.real < it.meta ? `quedan ${formatCLP(it.meta - it.real)}` : 'justo en la meta'}`)
              + barra(it.meta ? it.real / it.meta * 100 : 100, it.real > it.meta)).join('') || '<p class="hist-nota">Ninguna cuenta por ahora.</p>'}</div>`];
        },
        superavit() {
          const hoy = new Date();
          const p = proyeccionFinDeMes(hoy);
          if (!p) return ['Superávit del mes', 'Ingresos menos gastos registrados', fila('Ingresos', diego + sole + ingresosExtra()) + fila('Gastado', -suma(expenses)) + fila('Queda', diego + sole + ingresosExtra() - suma(expenses), '', 'kpi-total')];
          const pendientes = cuentasFijasPendientes(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0, 23, 59, 59));
          return ['Lo que quedaría a fin de mes', 'El superávit de hoy aún no descuenta lo que falta por pagar', fila('Ingresos', p.ingresos) + fila('Gastado hasta hoy', -p.gastado)
            + fila('Cuentas fijas por pagar', -p.fijosPendientes) + fila('Otros gastos que faltan', -(p.proyeccion - p.gastado - p.fijosPendientes), p.mezcla ? 'Estimación gruesa: recién empieza el mes' : 'Estimado con el ritmo diario de gasto')
            + fila('Quedaría a fin de mes', p.ingresos - p.proyeccion, '', 'kpi-total')
            + (pendientes.length ? `<div class="categoria-detalle-total">Cuentas fijas por pagar</div><div class="kpi-lista">${pendientes.map(it => fila(it.name, Number(it.base) || 0)).join('')}</div>` : '')];
        },
        disponible() {
          const key = kpi === 'Diego' ? 'fanDiego' : 'chequeraSole';
          const cfg = CARDS_ANALYSIS_CONFIG.find(c => c.key === key);
          const gastos = expenses.filter(g => normalizeAccountKey(g.account) === key);
          const sueldo = cfg.getTotalSalary(), remanente = cfg.getRemanente(), neto = netoTraspasos(key);
          return [`Disponible de ${kpi}`, cfg.name, (remanente ? fila('Quedó del mes pasado', remanente) : '') + fila('Sueldo', sueldo)
            + fila('Repartido a otras cuentas', cfg.getBudget() - sueldo, 'Ahorro, bolsillos y pagos de tarjeta') + (neto ? fila(ingresosExtra(null, key) ? 'Traspasos e ingresos extra' : 'Traspasos', neto) : '') + fila('Gastado', -suma(gastos))
            + fila('Disponible', getCuentaPrincipalDisponible(kpi), '', 'kpi-total')
            + `<div class="categoria-detalle-total">${gastos.length} ${gastos.length === 1 ? 'gasto' : 'gastos'} en esta cuenta · toca uno para editarlo</div>` + listaGastos(gastos)];
        }
      };
      const [titulo, nota, cuerpo] = (vistas[kpi] || vistas.disponible)();
      caja.innerHTML = `
        <div class="categoria-detalle-cabeza">
          <div><strong>${escapeHtml(titulo)}</strong><small>${escapeHtml(nota)}</small></div>
          <button type="button" class="sheet-close" aria-label="Cerrar detalle" onclick="mostrarDetalleKpi('${kpi}')">✕</button>
        </div>${cuerpo}`;
      const lista = caja.querySelector('.kpi-lista');
      if (mantener && lista) lista.scrollTop = scroll;
      if (!mantener) caja.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    function renderAnalisisMesActual() {
      renderLugarDiego();
      if (kpiAbierto) setTimeout(() => mostrarDetalleKpi(kpiAbierto, true));
      // 1. Datos base de ingresos
      const diegoSal = userProfile.diegoSalary || PERFIL_INICIAL.diegoSalary;
      const soleSal = userProfile.soledadSalary || PERFIL_INICIAL.soledadSalary;
      const extraIng = ingresosExtra();
      const totalIng = diegoSal + soleSal + extraIng;

      // 2. Gastos del mes actual calculados DIRECTAMENTE desde la tabla (expenses)
      let totalGastos = 0;
      let diegoDesembolso = 0;
      let soleDesembolso = 0;
      let fijosTotal = 0;
      let variablesTotal = 0;

      const catTotalsGlobal = Object.fromEntries(CATEGORIAS_GASTO.map(c => [c.nombre, 0]));

      const catTotalsDiego = Object.fromEntries(CATEGORIAS_GASTO.map(c => [c.nombre, 0]));

      const catTotalsSoledad = Object.fromEntries(CATEGORIAS_GASTO.map(c => [c.nombre, 0]));

      expenses.forEach(item => {
        const val = Number(item.amount) || 0;
        totalGastos += val;

        const assignedCat = normalizeExpenseCategory(item.category, item.desc);
        catTotalsGlobal[assignedCat] = (catTotalsGlobal[assignedCat] || 0) + val;

        if (item.payer === 'Diego') {
          diegoDesembolso += val;
          catTotalsDiego[assignedCat] = (catTotalsDiego[assignedCat] || 0) + val;
        } else if (item.payer === 'Soledad') {
          soleDesembolso += val;
          catTotalsSoledad[assignedCat] = (catTotalsSoledad[assignedCat] || 0) + val;
        } else {
          // Ambos (50/50)
          diegoDesembolso += val / 2;
          soleDesembolso += val / 2;
          catTotalsDiego[assignedCat] = (catTotalsDiego[assignedCat] || 0) + (val / 2);
          catTotalsSoledad[assignedCat] = (catTotalsSoledad[assignedCat] || 0) + (val / 2);
        }

        if (isExpenseFijo(item.category, item.desc)) {
          fijosTotal += val;
        } else {
          variablesTotal += val;
        }
      });

      // 3. Metas presupuestadas desde currentAuditItems para comparación
      const categoryMetaMap = Object.fromEntries(CATEGORIAS_GASTO.map(c => [c.nombre, 0]));

      // Cada meta va al mismo grupo que sus gastos (el arriendo de Huasco es Logística, no Vivienda);
      // sin gastos todavía, se decide por el nombre de la cuenta y luego por su categoría
      const grupoPorItem = {};
      expenses.forEach(g => { const id = itemIdDeGasto(g); if (id) grupoPorItem[id] = normalizeExpenseCategory(g.category, g.desc); });
      const grupoDeItem = (it) => grupoPorItem[it.id]
        || CATEGORIAS_GASTO.find(c => c.patron.test(textoRegla(it.name)))?.nombre
        || normalizeExpenseCategory(it.cat, it.name);

      let totalMeta = 0;
      if (Array.isArray(currentAuditItems)) {
        currentAuditItems.forEach(it => {
          if (esAhorroPropio(it)) return;
          const base = Number(it.base) || 0;
          totalMeta += base;
          const assignedCat = grupoDeItem(it);
          categoryMetaMap[assignedCat] = (categoryMetaMap[assignedCat] || 0) + base;
        });
      }

      const netDiff = totalGastos - totalMeta;
      const superavit = totalIng - totalGastos;
      const tasaAhorro = totalIng > 0 ? ((superavit / totalIng) * 100).toFixed(1) : '0';

      // 4. Actualizar Títulos y Scorecards KPIs del Mes
      const tituloEl = document.getElementById('analisisMesTitulo');
      if (tituloEl) tituloEl.textContent = `Análisis de ${currentActiveMonth || 'Octubre 2026'}`;

      const subTituloEl = document.getElementById('analisisMesSubtitulo');
      if (subTituloEl) {
        subTituloEl.innerHTML = `Métricas y gráficos vinculados en vivo a los <strong style="color:var(--monto-ok);">${expenses.length} gastos</strong> registrados en la tabla del mes`;
      }

      const kpiIng = document.getElementById('kpiMesIngresos');
      const kpiIngSub = document.getElementById('kpiMesIngresosSub');
      if (kpiIng) kpiIng.textContent = formatCLP(totalIng);
      if (kpiIngSub) kpiIngSub.textContent = `Diego: ${formatCLP(diegoSal)} | Soledad: ${formatCLP(soleSal)}${extraIng ? ` | Extra: ${formatCLP(extraIng)}` : ''}`;

      const kpiGas = document.getElementById('kpiMesGastos');
      const kpiGasSub = document.getElementById('kpiMesGastosSub');
      if (kpiGas) kpiGas.textContent = formatCLP(totalGastos);
      if (kpiGasSub) kpiGasSub.textContent = `${expenses.length} gastos en tabla | Fijos: ${formatCLP(fijosTotal)} | Variables: ${formatCLP(variablesTotal)}`;

      const kpiDesv = document.getElementById('kpiMesDesvio');
      const kpiDesvSub = document.getElementById('kpiMesDesvioSub');
      const kpiDesvIcon = document.getElementById('kpiMesDesvioIcon');
      if (kpiDesv) {
        kpiDesv.textContent = (netDiff >= 0 ? '+' : '') + formatCLP(netDiff);
        kpiDesv.style.color = netDiff <= 0 ? 'var(--monto-ok)' : (netDiff < 15000 ? 'var(--monto-aviso)' : 'var(--monto-mal)');
      }
      if (kpiDesvSub) {
        kpiDesvSub.textContent = totalGastos <= totalMeta 
          ? `🟢 Controlado (${formatCLP(totalMeta - totalGastos)} bajo presupuesto meta)` 
          : `⚠️ Desvío de +${formatCLP(netDiff)} sobre meta mensual`;
      }
      if (kpiDesvIcon) {
        kpiDesvIcon.textContent = totalGastos <= totalMeta ? '💎' : '⚠️';
      }

      const kpiSup = document.getElementById('kpiMesSuperavit');
      const kpiSupSub = document.getElementById('kpiMesSuperavitSub');
      if (kpiSup) {
        kpiSup.textContent = (superavit >= 0 ? '+' : '-') + formatCLP(Math.abs(superavit));
        kpiSup.style.color = superavit >= 0 ? 'var(--monto-ok)' : 'var(--monto-mal)';
      }
      if (kpiSupSub) {
        kpiSupSub.textContent = `${tasaAhorro}% de ingresos disponibles tras gastos registrados`;
      }

      // Actualizar Badges en las 3 tarjetas de Dona
      const badgeG = document.getElementById('badgeTotalGlobalMes');
      const badgeD = document.getElementById('badgeTotalDiegoMes');
      const badgeS = document.getElementById('badgeTotalSoledadMes');
      if (badgeG) badgeG.textContent = formatCLP(totalGastos);
      if (badgeD) badgeD.textContent = formatCLP(diegoDesembolso);
      if (badgeS) badgeS.textContent = formatCLP(soleDesembolso);

      // 5. Renderizar DONA 1: GLOBAL HOGAR
      chartMesCategoriasGlobal = buildCategoryDoughnut(
        'chartMesCategoriasGlobal',
        catTotalsGlobal,
        chartMesCategoriasGlobal,
        totalGastos,
        ['#3B82F6', '#A855F7', '#10B981', '#F59E0B', '#06B6D4', '#EC4899', '#8B5CF6']
      );

      // 6. Renderizar DONA 2: DIEGO
      chartMesCategoriasDiego = buildCategoryDoughnut(
        'chartMesCategoriasDiego',
        catTotalsDiego,
        chartMesCategoriasDiego,
        diegoDesembolso,
        ['#3B82F6', '#06B6D4', '#10B981', '#F59E0B', '#6366F1', '#EC4899', '#8B5CF6']
      );

      // 7. Renderizar DONA 3: SOLEDAD
      chartMesCategoriasSoledad = buildCategoryDoughnut(
        'chartMesCategoriasSoledad',
        catTotalsSoledad,
        chartMesCategoriasSoledad,
        soleDesembolso,
        ['#A855F7', '#EC4899', '#C084FC', '#10B981', '#F59E0B', '#3B82F6', '#8B5CF6']
      );

      // 8. Gráfico 4: Presupuesto Meta vs Gasto Real de la Tabla
      const ctxPvR = document.getElementById('chartMesPresupuestoVsReal')?.getContext('2d');
      if (ctxPvR) {
        if (chartMesPresupuestoVsReal) chartMesPresupuestoVsReal.destroy();
        const catLabels = Object.keys(catTotalsGlobal);
        const metaValues = catLabels.map(k => categoryMetaMap[k] || 0);
        const realValues = catLabels.map(k => catTotalsGlobal[k] || 0);

        chartMesPresupuestoVsReal = new Chart(ctxPvR, {
          type: 'bar',
          data: {
            labels: catLabels,
            datasets: [
              {
                label: 'Meta Presupuestada',
                data: metaValues,
                backgroundColor: 'rgba(59, 130, 246, 0.65)',
                borderColor: '#3B82F6',
                borderWidth: 1,
                borderRadius: 4
              },
              {
                label: 'Gasto Real en Tabla',
                data: realValues,
                backgroundColor: 'rgba(168, 85, 247, 0.85)',
                borderColor: '#C084FC',
                borderWidth: 1,
                borderRadius: 4
              }
            ]
          },
          options: {
            indexAxis: mobileLayout.matches ? 'y' : 'x',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { labels: { color: chartTextColor(), font: { size: 11, weight: '600' } } },
              tooltip: {
                callbacks: {
                  label: (ctx) => ` ${ctx.dataset.label}: ${formatCLP(ctx.raw)}`
                }
              }
            },
            scales: {
              [mobileLayout.matches ? 'y' : 'x']: { ticks: { color: '#94A3B8', font: { size: 9 } }, grid: { display: false } },
              [mobileLayout.matches ? 'x' : 'y']: {
                ticks: { color: '#94A3B8', callback: (v) => '$' + (v / 1000) + 'k' },
                grid: { color: 'rgba(255, 255, 255, 0.06)' }
              }
            }
          }
        });
        const metaRealLista = document.getElementById('metaRealLista');
        if (metaRealLista) {
          metaRealLista.innerHTML = catLabels.map((k, i) => ({ k, meta: metaValues[i], real: realValues[i] }))
            .filter(f => f.meta > 0 || f.real > 0)
            .map(f => `<div class="meta-real-fila"><span>${f.real > f.meta ? '⚠️ ' : ''}${escapeHtml(f.k)}</span><strong>${formatCLP(f.real)} <small>de ${formatCLP(f.meta)}</small></strong></div>`)
            .join('');
        }
      }

      // 9. Gráfico 5: Aporte & Carga Real Diego vs Soledad (de la Tabla de Gastos)
      const ctxDesemb = document.getElementById('chartMesDesembolsoPareja')?.getContext('2d');
      if (ctxDesemb) {
        if (chartMesDesembolsoPareja) chartMesDesembolsoPareja.destroy();
        const diegoLibre = getCuentaPrincipalDisponible('Diego');
        const soleLibre = getCuentaPrincipalDisponible('Soledad');

        chartMesDesembolsoPareja = new Chart(ctxDesemb, {
          type: 'bar',
          data: {
            labels: ['🔵 Diego', '🟣 Soledad'],
            datasets: [
              {
                label: 'Aporte en Gastos de la Tabla',
                data: [diegoDesembolso, soleDesembolso],
                backgroundColor: ['rgba(59, 130, 246, 0.85)', 'rgba(168, 85, 247, 0.85)'],
                borderRadius: 6
              },
              {
                label: 'Disponible en Cuenta Principal',
                data: [diegoLibre, soleLibre],
                backgroundColor: ['rgba(16, 185, 129, 0.7)', 'rgba(52, 211, 153, 0.7)'],
                borderRadius: 6
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { labels: { color: chartTextColor(), font: { size: 11 } } },
              tooltip: {
                callbacks: {
                  label: (ctx) => ` ${ctx.dataset.label}: ${formatCLP(ctx.raw)}`
                }
              }
            },
            scales: {
              x: { stacked: true, ticks: { color: chartTextColor(), font: { size: 12, weight: '700' } }, grid: { display: false } },
              y: { 
                stacked: true, 
                ticks: { color: '#94A3B8', callback: (v) => '$' + (v / 1000) + 'k' },
                grid: { color: 'rgba(255, 255, 255, 0.06)' }
              }
            }
          }
        });
      }

      // 10. Gráfico 6: Fijos vs Variables (Directo de la Tabla de Gastos)
      const ctxFijosVar = document.getElementById('chartMesFijosVsVariables')?.getContext('2d');
      if (ctxFijosVar) {
        if (chartMesFijosVsVariables) chartMesFijosVsVariables.destroy();
        const fijosPct = totalGastos > 0 ? ((fijosTotal / totalGastos) * 100).toFixed(0) : 0;
        const varPct = totalGastos > 0 ? (100 - fijosPct) : 0;

        const dataFijos = totalGastos > 0 ? [fijosTotal, variablesTotal] : [1];
        const labelsFijos = totalGastos > 0 
          ? [`Fijos Obligatorios (${fijosPct}%)`, `Consumo Variable (${varPct}%)`]
          : ['Sin gastos registrados aún'];
        const bgFijos = totalGastos > 0 ? ['#3B82F6', '#F59E0B'] : ['rgba(255, 255, 255, 0.1)'];

        chartMesFijosVsVariables = new Chart(ctxFijosVar, {
          type: 'doughnut',
          data: {
            labels: labelsFijos,
            datasets: [{
              data: dataFijos,
              backgroundColor: bgFijos,
              borderWidth: 2,
              borderColor: chartBorderColor()
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
              legend: { position: 'bottom', labels: { color: chartTextColor(), font: { size: 11, weight: '600' } } },
              tooltip: {
                callbacks: {
                  label: (ctx) => totalGastos > 0 ? ` ${ctx.label}: ${formatCLP(ctx.raw)}` : ' Sin gastos en tabla'
                }
              }
            },
            cutout: '65%'
          }
        });
      }

      // 11. Diagnóstico Inteligente & Alertas Semáforo (Basado en la Tabla de Gastos)
      const alertContainer = document.getElementById('analisisMesAlertasContainer');
      if (alertContainer) {
        alertContainer.innerHTML = '';
        
        if (expenses.length === 0) {
          alertContainer.innerHTML = `
            <div style="background:rgba(59,130,246,0.1); border:1px solid rgba(59,130,246,0.3); border-radius:8px; padding:0.75rem; font-size:0.82rem; color:#93C5FD;">
              ℹ️ <strong>Esperando registros en la tabla:</strong> Aún no has ingresado gastos este mes. Usa la <em>Caja de Ingreso Rápido</em> para que los gráficos cobren vida.
            </div>
          `;
        } else {
          const pctSpent = totalMeta > 0 ? ((totalGastos / totalMeta) * 100).toFixed(1) : 0;
          const rowSummary = document.createElement('div');
          rowSummary.style.cssText = 'background:rgba(59,130,246,0.1); border:1px solid rgba(59,130,246,0.3); border-radius:8px; padding:0.55rem 0.75rem; font-size:0.82rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem; min-width:0; max-width:100%; box-sizing:border-box;';
          rowSummary.innerHTML = `
            <span style="flex:1 1 200px; min-width:0;">📊 <strong>Ejecución mensual:</strong> Se han registrado ${formatCLP(totalGastos)} en la tabla (${pctSpent}% de la meta de ${formatCLP(totalMeta)})</span>
            <span style="font-weight:700; color:var(--monto-diego); margin-left:auto; white-space:nowrap;">${expenses.length} gastos</span>
          `;
          alertContainer.appendChild(rowSummary);

          Object.keys(catTotalsGlobal).forEach(cat => {
            const spent = catTotalsGlobal[cat];
            const meta = categoryMetaMap[cat] || 0;
            if (meta > 0 && spent > meta) {
              const diff = spent - meta;
              const rowAlert = document.createElement('div');
              rowAlert.style.cssText = 'background:rgba(244,63,94,0.1); border:1px solid rgba(244,63,94,0.3); border-radius:8px; padding:0.55rem 0.75rem; font-size:0.8rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem; min-width:0; max-width:100%; box-sizing:border-box;';
              rowAlert.innerHTML = `
                <span style="flex:1 1 180px; min-width:0;">🔴 <strong>${escapeHtml(cat)}</strong>: sobrepasó la meta en +${formatCLP(diff)}</span>
                <span style="font-weight:700; color:#F43F5E; margin-left:auto; white-space:nowrap;">${formatCLP(spent)}</span>
              `;
              alertContainer.appendChild(rowAlert);
            }
          });

          const rowBalance = document.createElement('div');
          rowBalance.style.cssText = 'background:rgba(16,185,129,0.1); border:1px solid rgba(16,185,129,0.3); border-radius:8px; padding:0.55rem 0.75rem; font-size:0.8rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem; min-width:0; max-width:100%; box-sizing:border-box;';
          const diegoPct = totalGastos > 0 ? ((diegoDesembolso / totalGastos) * 100).toFixed(0) : 50;
          const solePct = totalGastos > 0 ? (100 - diegoPct) : 50;
          rowBalance.innerHTML = `
            <span style="flex:1 1 200px; min-width:0;">⚖️ <strong>Aporte en tabla:</strong> Diego pagó el ${diegoPct}% (${formatCLP(diegoDesembolso)}) y Soledad el ${solePct}% (${formatCLP(soleDesembolso)})</span>
            <span style="font-weight:700; color:var(--monto-ok); margin-left:auto; white-space:nowrap;">Equilibrio Hogar</span>
          `;
          alertContainer.appendChild(rowBalance);
        }
      }

      // 12. Top 5 Mayores Desembolsos del Mes (Directo de la Tabla de Gastos)
      const topContainer = document.getElementById('analisisMesTopGastosContainer');
      if (topContainer) {
        topContainer.innerHTML = '';
        const sortedExpenses = [...expenses]
          .filter(it => (Number(it.amount) || 0) > 0)
          .sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0))
          .slice(0, 5);

        if (sortedExpenses.length === 0) {
          topContainer.innerHTML = `
            <div style="text-align:center; padding:1.5rem; color:var(--text-muted); font-size:0.85rem;">
              No hay gastos registrados en la tabla aún este mes.
            </div>
          `;
        } else {
          const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
          sortedExpenses.forEach((it, idx) => {
            const row = document.createElement('div');
            row.style.cssText = 'background:var(--bg-surface-elevated); border:1px solid var(--border-glass); border-radius:8px; padding:0.5rem 0.65rem; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.4rem; min-width:0; max-width:100%; box-sizing:border-box;';
            
            let payerBadge = '';
            if (it.payer === 'Diego') {
              payerBadge = `<span class="pill-partner pill-diego" style="display:inline-flex; align-items:center; gap:0.25rem; padding:0.15rem 0.5rem; border-radius:999px; font-weight:700; font-size:0.72rem;">🔵 Diego</span>`;
            } else if (it.payer === 'Soledad') {
              payerBadge = `<span class="pill-partner pill-soledad" style="display:inline-flex; align-items:center; gap:0.25rem; padding:0.15rem 0.5rem; border-radius:999px; font-weight:700; font-size:0.72rem;">🟣 Soledad</span>`;
            } else {
              payerBadge = `<span class="pill-partner" style="display:inline-flex; align-items:center; gap:0.25rem; padding:0.15rem 0.5rem; border-radius:999px; font-weight:700; font-size:0.72rem;">🤝 Ambos</span>`;
            }

            row.innerHTML = `
              <div style="display:flex; align-items:center; gap:0.5rem; flex:1 1 150px; min-width:0; overflow:hidden;">
                <span style="font-size:1.05rem; flex-shrink:0;">${medals[idx] || '•'}</span>
                <div style="min-width:0; flex:1; overflow:hidden;">
                  <div style="font-weight:700; font-size:0.85rem; color:var(--text-main); text-overflow:ellipsis; overflow:hidden; white-space:nowrap;">${escapeHtml(it.desc || it.category)}</div>
                  <div style="font-size:0.72rem; color:var(--text-muted); display:flex; align-items:center; gap:0.4rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    <span>${escapeHtml(it.date || '')}</span>
                    <span>•</span>
                    <span>${escapeHtml(it.category || '')}</span>
                  </div>
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:0.5rem; margin-left:auto; flex-shrink:0;">
                ${payerBadge}
                <strong style="color:var(--monto-ok); font-family:monospace; font-size:0.95rem;">${formatCLP(it.amount)}</strong>
              </div>
            `;
            topContainer.appendChild(row);
          });
        }
      }

      // Actualizar análisis de tarjetas (siempre sincronizado)
      programarRender('tarjetas');
    }

    // ==============================================================
    // PROYECCIÓN DE FIN DE MES (solo el mes en curso)
    // ==============================================================
    // Lo gastado hasta hoy + el ritmo diario de lo variable por los días que faltan + las cuentas fijas que aún no se pagan.
    // La primera semana el ritmo de pocos días engaña (un súper grande el día 1 lo multiplicaba por 30): se mezcla con lo que queda del
    // presupuesto variable, con peso del ritmo = días transcurridos / 7.
    // Sin ahorro propio (fondo de emergencia, bolsillo Mach) y sin traspasos: ninguno es gasto. Devuelve null si el mes activo no es el de hoy.
    function proyeccionFinDeMes(hoy = new Date()) {
      const [nombreMes, anioMes] = String(currentActiveMonth).trim().split(/\s+/);
      const mes = monthNamesList.findIndex(m => m.toLowerCase() === String(nombreMes).toLowerCase());
      const anio = parseInt(anioMes, 10);
      if (mes < 0 || anio !== hoy.getFullYear() || mes !== hoy.getMonth()) return null;
      const diasMes = new Date(anio, mes + 1, 0).getDate();
      const transcurridos = hoy.getDate();
      const restantes = diasMes - transcurridos;
      const hoyISO = `${anio}-${String(mes + 1).padStart(2, '0')}-${String(transcurridos).padStart(2, '0')}`;

      const gastos = expenses.filter(g => !esAhorroPropio({ id: itemIdDeGasto(g), name: `${g.category || ''} ${g.desc || ''}` }));
      const suma = (lista) => lista.reduce((s, g) => s + (Number(g.amount) || 0), 0);
      const gastado = suma(gastos);
      const variable = suma(gastos.filter(g => !isExpenseFijo(g.category, g.desc) && (!g.date || g.date <= hoyISO)));
      const porDia = variable / transcurridos;
      const peso = Math.min(1, transcurridos / 7);
      const presupuestoVariable = currentAuditItems.filter(it => !CHECKLIST_FIJOS[it.id] && !esAhorroPropio(it)).reduce((s, it) => s + (Number(it.base) || 0), 0);
      const variableRestante = peso * porDia * restantes + (1 - peso) * Math.max(0, presupuestoVariable - variable);
      // Las cuentas fijas que faltan salen de la misma regla del recordatorio, mirando hasta el último día del mes (cobros del día 19, compras cada 45 días)
      const fijosPendientes = cuentasFijasPendientes(new Date(anio, mes, diasMes, 23, 59, 59)).reduce((s, it) => s + (Number(it.base) || 0), 0);

      const proyeccion = Math.round(gastado + variableRestante + fijosPendientes);
      const meta = getMetaMensual();
      const ingresos = (userProfile.diegoSalary || 0) + (userProfile.soledadSalary || 0) + ingresosExtra();
      return { proyeccion, gastado, porDia, restantes, fijosPendientes, meta, ingresos, nivel: proyeccion > ingresos ? 'rojo' : proyeccion > meta ? 'ambar' : 'verde',
        ...(peso < 1 && { mezcla: { variableRestante: Math.round(variableRestante), presupuestoVariable } }) };
    }

    // ==============================================================
    // PUEDES GASTAR HOY: lo que hay en cada cuenta menos lo necesario que falta pagar, repartido en los días que quedan
    // ==============================================================
    const CUENTAS_AHORRO = ['mpDiego', 'mpSoledad', 'reservaSole'];
    // Comida fuera, gastos personales, salidas y accesorios de los michis: salen de lo libre. Todo lo demás del presupuesto se aparta.
    const GUSTOS = ['item-27', 'item-29', 'item-31', 'item-36'];
    const seAparta = (it) => Number(it.base) > 0 && !GUSTOS.includes(it.id) && !esAhorroPropio(it);

    function saldoCuenta(cfg) {
      if (cfg.key === 'machDiego') return getMachSemanal().disponible;
      const gastado = expenses.reduce((s, g) => normalizeAccountKey(g.account) === cfg.key ? s + (Number(g.amount) || 0) : s, 0);
      return cfg.getRemanente() + cfg.getBudget() + netoTraspasos(cfg.key) - gastado;
    }

    // Comprar a crédito también es gastar: se aparta para pagar la tarjeta. La deuda antigua de la Smart Visa ya va en su cuota (item-23)
    function creditoPorPagar(cfg) {
      const compras = expenses.reduce((s, g) => normalizeAccountKey(g.account) === cfg.key ? s + (Number(g.amount) || 0) : s, 0);
      return Math.max(0, cfg.key === 'smartVisaSole' ? compras - (userProfile.smartVisaConfig?.pagoCompras ?? 0) : cfg.getRemanente() + compras - cfg.getPago());
    }

    // null si el mes activo ya terminó y falta cerrarlo
    function puedesGastarHoy(hoy = new Date()) {
      const [nombreMes, anioMes] = String(currentActiveMonth).trim().split(/\s+/);
      const mes = monthNamesList.findIndex(m => m.toLowerCase() === String(nombreMes).toLowerCase());
      const anio = parseInt(anioMes, 10);
      const dias = Math.round((new Date(anio, mes + 1, 0) - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())) / 864e5) + 1;
      if (mes < 0 || !(dias >= 1)) return null;
      const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const hoyISO = iso(hoy), ayerISO = iso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1));
      const fijas = new Set(cuentasFijasPendientes(new Date(anio, mes + 1, 0, 23, 59, 59)));
      const suma = (lista) => lista.reduce((s, g) => s + (Number(g.amount) || 0), 0);
      return ['Diego', 'Soledad'].map(owner => {
        // En modo transición el fondo de Mercado Pago es parte del plan para llegar a fin de mes
        const usaFondo = owner === 'Diego' && !!userProfile.modoTransicion?.activo;
        const mias = CARDS_ANALYSIS_CONFIG.filter(c => c.owner === owner && (!c.soloSi || c.soloSi()));
        const cuentas = mias.filter(c => !c.esCredito && (!CUENTAS_AHORRO.includes(c.key) || (usaFondo && c.key === 'mpDiego')))
          .map(c => ({ key: c.key, principal: c.isPrimary, nombre: c.name.replace(/ (Prepago|Diego|Soledad|Electrónica|Banco de Chile)\b/g, ''), saldo: saldoCuenta(c), apartado: 0 }));

        const apartados = currentAuditItems.filter(it => (it.resp === 'Soledad' ? 'Soledad' : 'Diego') === owner && seAparta(it)).map(it => ({
          nombre: it.name.replace(/\s*\(.*\)$/, ''), key: normalizeAccountKey(it.cuenta),
          // La cuota Smart Visa planificada ya está descontada de la Chequera
          monto: CHECKLIST_FIJOS[it.id] ? (fijas.has(it) ? it.base - (it.id === 'item-23' ? getSmartReservaChequera() : 0) : 0) : it.base - (Number(it.actual) || 0)
        })).concat(mias.filter(c => c.esCredito).map(c => ({ nombre: `Compras con ${c.name}`, key: '', monto: creditoPorPagar(c) }))).filter(a => a.monto > 0);
        apartados.forEach(a => { (cuentas.find(c => c.key === a.key) || cuentas.find(c => c.principal)).apartado += a.monto; });

        // Si a una cuenta no le alcanza para lo suyo, lo cubre la que tenga más libre
        cuentas.forEach(c => { c.libre = c.saldo - c.apartado; });
        const faltantes = [];
        cuentas.filter(c => c.libre < 0).forEach(c => {
          const falta = { nombre: c.nombre, saldo: c.saldo, monto: -c.libre, desde: [] };
          cuentas.filter(o => o.libre > 0).sort((a, b) => b.libre - a.libre).forEach(o => {
            const pasa = Math.min(o.libre, -c.libre);
            if (pasa <= 0) return;
            o.libre -= pasa;
            c.libre += pasa;
            falta.desde.push(o.nombre);
          });
          faltantes.push(falta);
        });

        const saldo = cuentas.reduce((s, c) => s + c.saldo, 0);
        const porPagar = apartados.reduce((s, a) => s + a.monto, 0);
        const libre = saldo - porPagar;
        const suyos = expenses.filter(g => (duenoDeCuenta(g.account) || g.payer) === owner);
        const deHoy = suyos.filter(g => g.date === hoyISO);
        // Pagar algo apartado no baja el monto de hoy; el resto lo baja peso por peso y lo que sobre o falte se reparte en los días siguientes
        const gastadoHoy = suma(deHoy.filter(g => {
          const it = currentAuditItems.find(x => x.id === itemIdDeGasto(g));
          return !(it && seAparta(it)) && !isExpenseFijo(g.category, g.desc);
        }));
        const deHoyMonto = (libre + gastadoHoy) / dias - gastadoHoy;
        const conQue = [];
        let cubierto = 0;
        cuentas.filter(c => c.libre > 0).sort((a, b) => b.libre - a.libre).forEach(c => { if (cubierto < deHoyMonto) { conQue.push(c.nombre); cubierto += c.libre; } });
        return { owner, cuentas, apartados, faltantes, conQue, saldo, fondo: cuentas.find(c => c.key === 'mpDiego')?.saldo || 0, porPagar, libre, dias,
          gastadoHoy, totalHoy: suma(deHoy), totalAyer: suma(suyos.filter(g => g.date === ayerISO)), hoy: deHoyMonto, manana: dias > 1 ? libre / (dias - 1) : 0 };
      });
    }

    function renderPuedesGastar(hoy = new Date()) {
      const caja = document.getElementById('puedesGastar');
      if (!caja) return;
      const datos = puedesGastarHoy(hoy);
      caja.hidden = !datos;
      if (!datos) return;
      const redondo = (v) => formatCLP(Math.max(0, Math.floor(v / 100) * 100));
      const lista = (xs) => xs.join(' y ');
      const estado = (d) => d.libre <= 0 ? `Faltan ${formatCLP(-d.libre)} para lo necesario del mes` : d.hoy < 100 ? `Ya usaste lo de hoy. Mañana: ${redondo(d.manana)}` : `Paga con ${lista(d.conQue)}`;
      const llevas = (d) => !d.totalHoy ? 'Hoy sin gastos' : `Hoy: ${formatCLP(d.totalHoy)}${!d.gastadoHoy ? ' (ya apartado)' : d.gastadoHoy < d.totalHoy ? ` (${formatCLP(d.totalHoy - d.gastadoHoy)} ya apartado)` : ''}`;
      document.getElementById('puedesGastarMontos').innerHTML = datos.map(d => `
        <div class="gasta-persona" data-persona="${d.owner}">
          <small>${d.owner}</small><strong class="${d.hoy >= 100 ? '' : 'gasta-cero'}">${redondo(d.hoy)}</strong>
          <small>${estado(d)}</small>
          <small class="gasta-llevas">${llevas(d)}${d.totalAyer ? `<br>Ayer: ${formatCLP(d.totalAyer)}` : ''}</small>
        </div>`).join('');
      const fila = (t, v) => `<div class="meta-real-fila"><span>${t}</span><strong>${v < 0 ? '-' : ''}${formatCLP(Math.abs(v))}</strong></div>`;
      document.getElementById('puedesGastarCalculo').innerHTML = datos.map(d => `<p class="gasta-titulo">${d.owner}</p>`
        + d.cuentas.filter(c => c.saldo || c.apartado).map(c => fila(`Saldo ${c.nombre}`, c.saldo)).join('')
        + fila('Apartado para lo necesario', -d.porPagar)
        + fila(`Libre para ${d.dias} ${d.dias === 1 ? 'día' : 'días'}`, d.libre)
        + d.faltantes.map(f => `<p class="hist-nota">⚠️ ${f.saldo < 0 ? `${f.nombre} aparece con ${formatCLP(-f.saldo)} en contra: si le pasaste plata, anota el traspaso en Cuentas` : `${f.nombre} no alcanza para lo suyo, faltan ${formatCLP(f.monto)}${f.desde.length ? `: pásalos desde ${lista(f.desde)}` : ''}`}.</p>`).join('')
        + (d.apartados.length ? `<p class="hist-nota">Apartado: ${d.apartados.map(a => `${escapeHtml(a.nombre)} ${formatCLP(a.monto)}`).join(' · ')}.</p>` : '')).join('')
        + '<p class="hist-nota">Los saldos salen de lo registrado en la app, no del banco. El cupo de las tarjetas de crédito no cuenta como plata disponible.</p>';
    }

    function renderProyeccionMes(hoy = new Date()) {
      renderPuedesGastar(hoy);
      const caja = document.getElementById('proyeccionMes');
      if (!caja) return;
      const p = proyeccionFinDeMes(hoy);
      caja.hidden = !p;
      if (!p) return;
      caja.dataset.nivel = p.nivel;
      const poner = (id, html) => { document.getElementById(id).innerHTML = html; };
      poner('proyeccionMonto', formatCLP(p.proyeccion));
      poner('proyeccionMeta', `Meta del mes <strong>${formatCLP(p.meta)}</strong> · ${p.proyeccion > p.meta ? `la pasas por ${formatCLP(p.proyeccion - p.meta)}` : `${formatCLP(p.meta - p.proyeccion)} bajo la meta`}`);
      poner('proyeccionIngresos', `Ingresos del hogar <strong>${formatCLP(p.ingresos)}</strong> · ${p.proyeccion > p.ingresos ? `los pasas por ${formatCLP(p.proyeccion - p.ingresos)}` : `quedan ${formatCLP(p.ingresos - p.proyeccion)}`}`);
      const variable = p.mezcla
        ? `${formatCLP(p.mezcla.variableRestante)} de lo variable que falta (la primera semana mezcla el ritmo de ${formatCLP(p.porDia)} al día con lo que queda del presupuesto variable de ${formatCLP(p.mezcla.presupuestoVariable)})`
        : `ritmo variable de ${formatCLP(p.porDia)} al día × ${p.restantes} ${p.restantes === 1 ? 'día' : 'días'} que faltan`;
      poner('proyeccionNota', `Gastado ${formatCLP(p.gastado)} + ${variable} + ${formatCLP(p.fijosPendientes)} de cuentas fijas por pagar.`);
    }

    window.addEventListener('DOMContentLoaded', () => {
      // Destapa el contenido en el primer cuadro después de dibujar (ver html.cargando en css/app.css)
      requestAnimationFrame(() => document.documentElement.classList.remove('cargando'));
      initTheme();
      placeQuickCard();
      mobileLayout.addEventListener('change', placeQuickCard);
      loadCustomItems();
      loadUserProfile();
      actualizarSelectPeriodo();
      podarClavesAudit(); // antes de leer: pasa la clave antigua del mes a la de código
      loadCurrentMonthAudit();
      initAllGlassSelects();
      actualizarMenuYoSoy();
      prellenarPagador();
      // En escritorio el registro no se abre: se pregunta al empezar a llenarlo
      document.getElementById('quickBillForm')?.addEventListener('focusin', preguntarYoSoySiFalta);
      
      updateHipotecarioCoAporte();
      checkIncomingSync();
      const qDate = document.getElementById('quickDate');
      if (qDate) qDate.value = getLocalDateISO();
      initCharts();
      syncProfileToInputs();
      renderExpenses();
      renderTraspasos();
      inicializarBDMeses(); 
      updateHeaderSalaries();
      renderAuditTable();
      renderDashboardCharts();
      renderDetailedHistoricalTable();
      verificarBotonDeshacerCierre();

      // Iniciar sincronización de nube Firestore (descarga datos remotos en background sin trabas)
      initFirebaseSync();

      // Enlazar botones de sincronización explícitamente
      document.querySelectorAll('.btn-sync-action').forEach(b => {
        b.addEventListener('click', (e) => {
          e.preventDefault();
          openSyncModal();
        });
      });

      // Register PWA Service Worker con actualización forzada v26
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('sw.js?v=102').then((reg) => {
          reg.update().catch(() => {});
        }).catch(() => {});
      }

      // Toques en botones antes de que cargaran los scripts (ver index.html)
      window.appLista = true;
      (window.toquesTempranos || []).splice(0).forEach(b => b.click());
    });
