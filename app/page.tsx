'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'

type Asociado = {
  id: number
  nombre_apellido: string | null
  estado_asociado: string | null
  estado_reprocann: string | null
  vencimiento_reprocann: string | null
  documentacion: string | null
}

type Sala = {
  id: number
  nombre: string
  tipo: string | null
  archivada: boolean | null
  capacidad_maxima?: number | string | null
}

type Ciclo = {
  ciclo_id: number
  sala_id: number
  estado: string
  etapa_actual: string
  fecha_corte_planificada: string | null
  cantidad_total: number | string | null
  semana_floracion: number | null
  dia_semana_floracion?: number | null
  camas_utilizadas?: number | null
  meta_produccion_g?: number | string | null
  codigo_cosecha?: string | null
}

type Existencia = {
  genetica_id: number
  genetica: string
  stock_disponible_g: number | string
}

type Dispensa = {
  dispensa_id: number
  fecha: string
  created_at: string
  asociado: string
  genetica: string
  cantidad_g: number | string
}

type GeneticaAsignada = {
  ciclo_id: number
  genetica_id: number
  cantidad: number | string
}
type GeneticaCatalogo = {
  id: number
  nombre: string
}
type PlanRiego = { ciclo_id: number }
type Capacidad = { id: number; capacidad_maxima: number | string | null }
type CicloDetalle = {
  ciclo_id: number
  dia_semana_floracion: number | null
  camas_utilizadas: number | null
  meta_produccion_g: number | string | null
  codigo_cosecha: string | null
}
type DispensaSemana = Dispensa & { asociado_id: number }

type ProduccionAbierta = {
  produccion_id: number
  sala_id: number
  ciclo_id: number
  genetica: string
  estado: string
  peso_seco_g: number | string | null
}

type PagoProgramado = {
  id: number
  concepto: string
  proveedor: string | null
  importe: number | string
  moneda: 'ARS' | 'USD'
  fecha_vencimiento: string
  estado: 'Pendiente'
}

type EstadoCalendario = 'cargando' | 'habilitado' | 'sin_permiso' | 'no_disponible' 

type FinanzasMes = {
  periodo: string
  ingresos: number | string
  gastos: number | string
  saldo: number | string
  aportes_dispensa: number | string
}

type Datos = {
  asociados: Asociado[] | null
  salas: Sala[] | null
  ciclos: Ciclo[] | null
  existencias: Existencia[] | null
  dispensas: Dispensa[] | null
  dispensasSemana: DispensaSemana[] | null
  capacidades: Capacidad[] | null
  detallesCiclos: CicloDetalle[] | null
  distribucion: GeneticaAsignada[] | null
  catalogoGeneticas: GeneticaCatalogo[] | null
  planesRiego: PlanRiego[] | null
  finanzas: FinanzasMes | null | undefined
  produccionesAbiertas: ProduccionAbierta[] | null
  pagosProgramados: PagoProgramado[] | null
  pagosEstado: EstadoCalendario
}

const ESTADO_INICIAL: Datos = {
  asociados: null,
  salas: null,
  ciclos: null,
  existencias: null,
  dispensas: null,
  dispensasSemana: null,
  capacidades: null,
  detallesCiclos: null,
  distribucion: null,
  catalogoGeneticas: null,
  planesRiego: null,
  finanzas: undefined,
  produccionesAbiertas: null,
  pagosProgramados: null,
  pagosEstado: 'cargando',
}

// Dashboard de Inicio: conserva el diseño existente y muestra actividad y cultivo enriquecido.
export default function DashboardGreenSupply() {
  const supabase = useMemo(() => createClient(), [])
  const [datos, setDatos] = useState<Datos>(ESTADO_INICIAL)
  const [errores, setErrores] = useState<string[]>([])
  const [cargando, setCargando] = useState(true)

  const cargar = useCallback(async () => {
    setCargando(true)
    const hoy = new Date()
    const periodo = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-01`
    // Fecha local del navegador; se convierte a UTC solo para filtrar created_at.
    const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
    const finHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 1)
    const inicioSemana = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 6)

    // El resumen de pagos respeta la autorización que ya utiliza Calendario.
    // Un error de pagos no bloquea el resto de Inicio.
    const consultarPagos = (async (): Promise<{
      estado: EstadoCalendario
      pagos: PagoProgramado[] | null
    }> => {
      const permiso = await supabase.rpc('puede_gestionar_pagos_programados')
      if (permiso.error) return { estado: 'no_disponible', pagos: null }
      if (!permiso.data) return { estado: 'sin_permiso', pagos: null }

      const consulta = await supabase
        .from('pagos_programados')
        .select('id,concepto,proveedor,importe,moneda,fecha_vencimiento,estado')
        .eq('estado', 'Pendiente')
        .order('fecha_vencimiento', { ascending: true })
        .limit(1000)

      if (consulta.error) return { estado: 'no_disponible', pagos: null }
      return { estado: 'habilitado', pagos: (consulta.data ?? []) as PagoProgramado[] }
    })()

    const [a, s, c, st, d, f, semana, p, agenda] = await Promise.all([
      supabase.from('asociados').select('id,nombre_apellido,estado_asociado,estado_reprocann,vencimiento_reprocann,documentacion'),
      supabase.from('salas').select('id,nombre,tipo,archivada'),
      supabase.from('vista_ciclos_cultivo').select('ciclo_id,sala_id,estado,etapa_actual,fecha_corte_planificada,cantidad_total,semana_floracion').eq('estado', 'Activo'),
      supabase.from('vista_stock_geneticas_dispensa').select('genetica_id,genetica,stock_disponible_g'),
      supabase.from('vista_dispensas').select('dispensa_id,fecha,created_at,asociado,genetica,cantidad_g').gte('created_at', inicioHoy.toISOString()).lt('created_at', finHoy.toISOString()),
      supabase.from('vista_finanzas_resumen_mensual').select('periodo,ingresos,gastos,saldo,aportes_dispensa').eq('periodo', periodo).maybeSingle(),
      supabase.from('vista_dispensas').select('dispensa_id,fecha,created_at,asociado_id,asociado,genetica,cantidad_g').gte('created_at', inicioSemana.toISOString()).lt('created_at', finHoy.toISOString()),
      supabase.from('vista_producciones_ciclo')
        .select('produccion_id,sala_id,ciclo_id,genetica,estado,peso_seco_g')
        .neq('estado', 'Cerrada'),
      consultarPagos,
    ])

    // Consultas complementarias: si un dato aún no existe en la vista,
    // el módulo principal sigue funcionando sin inventar valores.
    const ciclosBase = c.error ? null : (c.data ?? []) as Ciclo[]
    const idsCiclos = (ciclosBase ?? []).map(x => x.ciclo_id)
    const [capacidadesResp, detallesResp, distribucionResp, catalogoResp, planesResp] = await Promise.all([
      supabase.from('salas').select('id,capacidad_maxima'),
      idsCiclos.length ? supabase.from('vista_ciclos_cultivo').select('ciclo_id,dia_semana_floracion,camas_utilizadas,meta_produccion_g,codigo_cosecha').in('ciclo_id', idsCiclos) : Promise.resolve(null),
      idsCiclos.length ? supabase.from('ciclo_camas_geneticas').select('ciclo_id,genetica_id,cantidad').in('ciclo_id', idsCiclos) : Promise.resolve(null),
      idsCiclos.length ? supabase.from('geneticas').select('id,nombre') : Promise.resolve(null),
      idsCiclos.length ? supabase.from('planes_riego_ciclo').select('ciclo_id').in('ciclo_id', idsCiclos) : Promise.resolve(null),
    ])

    const avisos: string[] = []
    if (a.error) avisos.push('Asociados no disponible')
    if (s.error) avisos.push('Salas no disponible')
    if (c.error) avisos.push('Ciclos no disponible')
    if (st.error) avisos.push('Stock no disponible')
    if (d.error || semana.error) avisos.push('Dispensa no disponible')
    if (f.error) avisos.push('Finanzas no disponible')
    if (p.error) avisos.push('Detalle de producción no disponible')

    setDatos({
      asociados: a.error ? null : (a.data ?? []) as Asociado[],
      salas: s.error ? null : (s.data ?? []) as Sala[],
      ciclos: c.error ? null : (c.data ?? []) as Ciclo[],
      existencias: st.error ? null : (st.data ?? []) as Existencia[],
      dispensas: d.error ? null : (d.data ?? []) as Dispensa[],
      dispensasSemana: semana.error ? null : (semana.data ?? []) as DispensaSemana[],
      capacidades: capacidadesResp.error ? null : (capacidadesResp.data ?? []) as Capacidad[],
      detallesCiclos: detallesResp === null ? [] : detallesResp.error ? null : (detallesResp.data ?? []) as CicloDetalle[],
      distribucion: distribucionResp === null ? [] : distribucionResp.error ? null : (distribucionResp.data ?? []) as GeneticaAsignada[],
      catalogoGeneticas: catalogoResp === null ? [] : catalogoResp.error ? null : (catalogoResp.data ?? []) as GeneticaCatalogo[],
      planesRiego: planesResp === null ? [] : planesResp.error ? null : (planesResp.data ?? []) as PlanRiego[],
      finanzas: f.error ? undefined : ((f.data ?? null) as FinanzasMes | null),
      produccionesAbiertas: p.error ? null : (p.data ?? []) as ProduccionAbierta[],
      pagosProgramados: agenda.pagos,
      pagosEstado: agenda.estado,
    })
    setErrores(avisos)
    setCargando(false)
  }, [supabase])

  useEffect(() => { void cargar() }, [cargar])

  const asociadosActivos = datos.asociados?.filter(x => texto(x.estado_asociado) === 'asociado activo') ?? null
  const estadosAlta = new Set(['interesado', 'consulta médica pendiente', 'reprocann en trámite', 'reprocann aprobado', 'alta pendiente'])
  const pendientesAlta = datos.asociados?.filter(x => estadosAlta.has(texto(x.estado_asociado))) ?? null
  const salasNoArchivadas = datos.salas?.filter(s => !s.archivada) ?? null
  const salasConCiclo = new Set((datos.ciclos ?? []).map(x => x.sala_id)).size
  const stockGramos = datos.existencias?.reduce((sum, g) => sum + numero(g.stock_disponible_g), 0) ?? null
  const dispensasGramos = datos.dispensas?.reduce((sum, d) => sum + numero(d.cantidad_g), 0) ?? null
  const geneticas = [...(datos.existencias ?? [])].filter(g => numero(g.stock_disponible_g) > 0).sort((x, y) => numero(y.stock_disponible_g) - numero(x.stock_disponible_g)).slice(0, 5)
  const stockMax = Math.max(1, ...geneticas.map(x => numero(x.stock_disponible_g)))
  const dispensasSemanaGramos = datos.dispensasSemana?.reduce((sum, x) => sum + numero(x.cantidad_g), 0) ?? null
  const asociadosAtendidosSemana = datos.dispensasSemana === null ? null : new Set(datos.dispensasSemana.map(x => x.asociado_id)).size

  const geneticasConStock =
    datos.existencias === null
      ? null
      : datos.existencias.filter(x => numero(x.stock_disponible_g) > 0).length

  const plantasActivas =
    datos.ciclos === null
      ? null
      : datos.ciclos.reduce((sum, ciclo) => sum + numero(ciclo.cantidad_total), 0)

  const proximoCiclo =
    datos.ciclos === null
      ? null
      : [...datos.ciclos]
          .filter(ciclo => Boolean(ciclo.fecha_corte_planificada))
          .sort((a, b) =>
            String(a.fecha_corte_planificada).localeCompare(
              String(b.fecha_corte_planificada)
            )
          )[0] ?? null

  const proximaSala =
    proximoCiclo && datos.salas
      ? datos.salas.find(sala => sala.id === proximoCiclo.sala_id) ?? null
      : null

  const proximoDetalle =
    proximoCiclo && datos.detallesCiclos
      ? datos.detallesCiclos.find(
          detalle => detalle.ciclo_id === proximoCiclo.ciclo_id
        ) ?? null
      : null

  // Salas de floración, salas con un ciclo activo o con trabajo de producción
  // aún abierto. La tarjeta es un acceso a la MISMA función de Producción.
  const salasProduccion = (datos.salas ?? [])
    .filter(sala => !sala.archivada)
    .filter(sala => {
      const tienePendiente = datos.produccionesAbiertas?.some(p => p.sala_id === sala.id) ?? false
      const tieneCiclo = datos.ciclos?.some(c => c.sala_id === sala.id) ?? false
      const esFloracion = /floraci[oó]n|producci[oó]n/i.test(sala.tipo ?? '')
      return tienePendiente || tieneCiclo || esFloracion
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es-AR', { numeric: true }))

  const hoyAgenda = fechaHoyLocal()
  const limiteAgenda = sumarDiasCalendario(hoyAgenda, 7)
  const pagosPendientes = datos.pagosProgramados ?? []
  const pagosVencidos = pagosPendientes.filter(p => p.fecha_vencimiento < hoyAgenda)
  const pagosSemana = pagosPendientes.filter(p => p.fecha_vencimiento >= hoyAgenda && p.fecha_vencimiento <= limiteAgenda)
  const pagosFuturos = pagosPendientes.filter(p => p.fecha_vencimiento >= hoyAgenda)
  const pagosDestacados = [...pagosVencidos.slice(0, 2), ...pagosFuturos.slice(0, 3)]
  const pagosMes = pagosPendientes.filter(p => p.fecha_vencimiento.startsWith(hoyAgenda.slice(0, 7)))
  const pagosMesArs = pagosMes.filter(p => p.moneda === 'ARS').reduce((total, p) => total + numero(p.importe), 0)
  const pagosMesUsd = pagosMes.filter(p => p.moneda === 'USD').reduce((total, p) => total + numero(p.importe), 0)

  return (
    <main className="min-h-screen bg-[#f5f6f7]">
      <div className="mx-auto max-w-[1500px] px-5 py-6 lg:px-7">
        <header className="mb-5 flex flex-col justify-between gap-4 xl:flex-row xl:items-end">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-700">Green Supply</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-zinc-950">Inicio</h1>
            <p className="mt-1 text-sm text-zinc-500">Producción, vencimientos y actividad del club en un mismo lugar.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="#produccion-rapida" className="rounded-xl bg-emerald-700 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-800">Cargar peso seco</Link>
            <Link href="/finanzas/calendario" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-semibold text-emerald-800 shadow-sm hover:bg-emerald-100">Calendario de pagos</Link>
            <Link href="/asociados/nuevo" className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50">+ Asociado</Link>
            <Link href="/dispensa" className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50">Ir a Dispensa</Link>
            <Link href="/stock" className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50">Ir a Stock</Link>
            <button type="button" onClick={() => void cargar()} disabled={cargando} className="rounded-xl bg-zinc-950 px-3.5 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{cargando ? 'Actualizando…' : 'Actualizar'}</button>
          </div>
        </header>

        {errores.length > 0 && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            No se pudo leer: {errores.join(' · ')}. Los campos afectados se muestran sin datos, nunca como cero.
          </div>
        )}

        <section className="grid overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Indicador
            titulo="Asociados activos"
            valor={cargando ? '…' : asociadosActivos === null ? '—' : entero(asociadosActivos.length)}
            detalle={pendientesAlta === null ? 'Pendientes no disponibles' : `${entero(pendientesAlta.length)} en proceso`}
          />

          <Indicador
            titulo="Stock disponible"
            valor={cargando ? '…' : stockGramos === null ? '—' : gramos(stockGramos)}
            detalle={
              geneticasConStock === null
                ? 'Genéticas no disponibles'
                : `${entero(geneticasConStock)} genéticas con stock`
            }
          />

          <Indicador
            titulo="Cultivo activo"
            valor={cargando ? '…' : datos.ciclos === null ? '—' : entero(salasConCiclo)}
            detalle={
              plantasActivas === null
                ? 'Plantas no disponibles'
                : `${entero(plantasActivas)} plantas en curso`
            }
          />

          <Indicador
            titulo="Próximo corte"
            valor={
              cargando
                ? '…'
                : proximoCiclo?.fecha_corte_planificada
                  ? fechaCorta(proximoCiclo.fecha_corte_planificada)
                  : '—'
            }
            detalle={
              proximoCiclo
                ? `${proximaSala?.nombre ?? 'Sala'}${
                    numero(proximoDetalle?.meta_produccion_g) > 0
                      ? ` · ${gramos(numero(proximoDetalle?.meta_produccion_g))} estimados`
                      : ''
                  }`
                : 'Sin corte planificado'
            }
          />

          <Indicador
            titulo="Dispensas de hoy"
            valor={cargando ? '…' : datos.dispensas === null ? '—' : entero(datos.dispensas.length)}
            detalle={
              dispensasGramos === null
                ? 'Volumen no disponible'
                : `${gramos(dispensasGramos)} dispensados`
            }
          />

          <Indicador
            titulo="Últimos 7 días"
            valor={
              cargando
                ? '…'
                : dispensasSemanaGramos === null
                  ? '—'
                  : gramos(dispensasSemanaGramos)
            }
            detalle={
              asociadosAtendidosSemana === null
                ? 'Actividad no disponible'
                : `${entero(asociadosAtendidosSemana)} asociados atendidos`
            }
          />
        </section>

        {/* Accesos de trabajo prioritario: peso seco y vencimientos. */}
        <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(310px,.75fr)]">
          <section id="produccion-rapida" className="scroll-mt-6 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm lg:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-emerald-700">Acceso directo</p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-zinc-950">Producción · peso seco</h2>
                <p className="mt-1 text-xs leading-5 text-zinc-500">Abrí la carga de manicurado de cada sala en un clic, sin pasar por la ficha completa.</p>
              </div>
              <Link href="/cultivo" className="text-xs font-semibold text-emerald-700 hover:text-emerald-900">Todas las salas →</Link>
            </div>

            {cargando ? (
              <p className="mt-4 text-sm text-zinc-400">Buscando salas…</p>
            ) : datos.salas === null ? (
              <Vacio texto="No se pudieron consultar las salas." />
            ) : salasProduccion.length === 0 ? (
              <Vacio texto="No se encontraron salas de producción. Podés revisarlas desde Cultivo." />
            ) : (
              <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                {salasProduccion.map(sala => {
                  const ciclo = datos.ciclos?.find(c => c.sala_id === sala.id)
                  const abiertas = datos.produccionesAbiertas?.filter(p => p.sala_id === sala.id)
                  const cargadas = abiertas?.filter(p => numero(p.peso_seco_g) > 0).length ?? 0
                  return (
                    <Link
                      key={sala.id}
                      href={`/cultivo/salas/${sala.id}/carga-produccion`}
                      className="group flex flex-col justify-between gap-3 rounded-xl border border-zinc-200 bg-[#fafbfa] p-3.5 transition hover:border-emerald-300 hover:bg-emerald-50/40"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-zinc-950">{sala.nombre}</p>
                          <p className="mt-1 text-[11px] text-zinc-500">
                            {abiertas === undefined
                              ? 'Estado de producción no disponible'
                              : abiertas.length
                                ? `${abiertas.length} genética${abiertas.length === 1 ? '' : 's'} abierta${abiertas.length === 1 ? '' : 's'}${cargadas ? ` · ${cargadas} con peso cargado` : ''}`
                                : ciclo ? `Ciclo en ${ciclo.etapa_actual.toLowerCase()}` : 'Sin producción abierta'}
                          </p>
                        </div>
                        {Boolean(abiertas?.length) && <span className="shrink-0 rounded-full bg-amber-50 px-2 py-1 text-[10px] font-semibold text-amber-800">En proceso</span>}
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 group-hover:text-emerald-900">
                        Cargar peso seco <span aria-hidden="true">→</span>
                      </span>
                    </Link>
                  )
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm lg:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-zinc-400">Próximas obligaciones</p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight text-zinc-950">Calendario de pagos</h2>
                <p className="mt-1 text-xs text-zinc-500">Vencimientos, no gastos realizados.</p>
              </div>
              <Link href="/finanzas/calendario" className="text-xs font-semibold text-emerald-700 hover:text-emerald-900">Abrir →</Link>
            </div>

            {datos.pagosEstado === 'cargando' ? (
              <p className="mt-4 text-sm text-zinc-400">Consultando obligaciones…</p>
            ) : datos.pagosEstado === 'sin_permiso' ? (
              <Vacio texto="El calendario está disponible solo para administradores de Finanzas autorizados." />
            ) : datos.pagosEstado === 'no_disponible' ? (
              <Vacio texto="No se pudo consultar el calendario. Revisá su configuración o abrilo desde Finanzas." />
            ) : (
              <>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-zinc-50 px-3 py-3">
                    <p className="text-[10px] font-medium text-zinc-500">Vencidos</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums text-zinc-950">{entero(pagosVencidos.length)}</p>
                  </div>
                  <div className="rounded-xl bg-zinc-50 px-3 py-3">
                    <p className="text-[10px] font-medium text-zinc-500">Próximos 7 días</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums text-zinc-950">{entero(pagosSemana.length)}</p>
                  </div>
                </div>
                {pagosMes.length > 0 && (
                  <p className="mt-2 text-[11px] leading-5 text-zinc-500">
                    Pendiente este mes: <strong className="font-semibold text-zinc-800">{pagosMesArs ? pesos(pagosMesArs) : '—'}</strong>
                    {pagosMesUsd > 0 && <span> · <strong className="font-semibold text-zinc-800">{dolares(pagosMesUsd)}</strong></span>}
                  </p>
                )}
                {pagosDestacados.length === 0 ? (
                  <p className="mt-4 rounded-lg bg-zinc-50 px-3 py-4 text-xs text-zinc-500">No hay pagos pendientes registrados.</p>
                ) : (
                  <div className="mt-3 divide-y divide-zinc-100">
                    {pagosDestacados.map(pago => {
                      const vencido = pago.fecha_vencimiento < hoyAgenda
                      return (
                        <div key={pago.id} className="flex items-start justify-between gap-2 py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-zinc-800" title={pago.concepto}>{pago.concepto}</p>
                            <p className="mt-0.5 text-[10px] text-zinc-500">
                              {fechaCorta(pago.fecha_vencimiento)}
                              {vencido ? ' · Vencido' : pago.fecha_vencimiento === hoyAgenda ? ' · Hoy' : ''}
                            </p>
                          </div>
                          <strong className="shrink-0 text-right text-xs font-semibold tabular-nums text-zinc-900">{pago.moneda === 'USD' ? dolares(numero(pago.importe)) : pesos(numero(pago.importe))}</strong>
                        </div>
                      )
                    })}
                  </div>
                )}
                <Link href="/finanzas/calendario" className="mt-3 inline-block text-xs font-semibold text-emerald-700 hover:text-emerald-900">Gestionar vencimientos →</Link>
              </>
            )}
          </section>
        </div>

        <div className="mt-4 grid items-start gap-4 xl:grid-cols-[.8fr_1.2fr]">
          <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm lg:p-5">
            <Titulo titulo="Actividad del club" subtitulo="Dispensas y movimientos recientes." href="/dispensa/estadisticas" textoLink="Ver actividad →" />
            <div className="mt-4 grid grid-cols-3 divide-x divide-zinc-100 rounded-xl border border-zinc-100 bg-zinc-50/70 py-3">
              <DatoActividad titulo="Últimos 7 días" valor={datos.dispensasSemana === null ? '—' : entero(datos.dispensasSemana.length)} detalle="dispensas" />
              <DatoActividad titulo="Volumen" valor={dispensasSemanaGramos === null ? '—' : gramos(dispensasSemanaGramos)} detalle="dispensados" />
              <DatoActividad titulo="Asociados" valor={asociadosAtendidosSemana === null ? '—' : entero(asociadosAtendidosSemana)} detalle="atendidos" />
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-zinc-100 pt-3 text-[11px] text-zinc-500">
              <span>{asociadosActivos === null ? 'Asociados activos: —' : `${entero(asociadosActivos.length)} asociados activos`}</span>
              <Link href="/asociados" className="font-semibold text-emerald-700 hover:text-emerald-900">Ver asociados →</Link>
            </div>
          </section>

          <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm lg:p-5">
            <Titulo titulo="Cultivo activo" subtitulo="Estado y planificación de cada sala." href="/cultivo" textoLink="Todas las salas →" />
            {datos.ciclos === null || datos.salas === null ? (
              <Vacio texto="Cultivo no disponible." />
            ) : datos.ciclos.length === 0 ? (
              <Vacio texto="Todavía no hay ciclos activos registrados." />
            ) : (
              <div className="mt-3 divide-y divide-zinc-100">
                {[...datos.ciclos]
                  .filter(c => salasNoArchivadas?.some(s => s.id === c.sala_id))
                  .sort((a, b) => (a.fecha_corte_planificada ?? '9999').localeCompare(b.fecha_corte_planificada ?? '9999'))
                  .map(ciclo => {
                    const sala = datos.salas?.find(s => s.id === ciclo.sala_id)
                    const detalle = datos.detallesCiclos?.find(x => x.ciclo_id === ciclo.ciclo_id)
                    const capacidad = datos.capacidades?.find(x => x.id === ciclo.sala_id)?.capacidad_maxima
                    const ocupacion = numero(capacidad) > 0 && ciclo.cantidad_total !== null ? Math.round(numero(ciclo.cantidad_total) / numero(capacidad) * 100) : null
                    const distribucion = datos.distribucion === null || datos.catalogoGeneticas === null ? null : datos.distribucion.filter(g => g.ciclo_id === ciclo.ciclo_id)
                    const geneticasAgrupadas = distribucion === null ? null : distribucion.reduce<{id: number; nombre: string; cantidad: number}[]>((ac, item) => {
                      const existe = ac.find(g => g.id === item.genetica_id)
                      if (existe) existe.cantidad += numero(item.cantidad)
                      else ac.push({id: item.genetica_id, nombre: datos.catalogoGeneticas?.find(g => g.id === item.genetica_id)?.nombre ?? `Genética ${item.genetica_id}`, cantidad: numero(item.cantidad)})
                      return ac
                    }, [])
                    const riegoRegistrado = datos.planesRiego === null ? null : datos.planesRiego.some(p => p.ciclo_id === ciclo.ciclo_id)
                    return (
                      <article key={ciclo.ciclo_id} className="py-4 first:pt-2 last:pb-0">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link href={`/cultivo/salas/${ciclo.sala_id}`} className="text-sm font-semibold text-zinc-950 hover:text-emerald-800">{sala?.nombre ?? `Sala ${ciclo.sala_id}`}</Link>
                              <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">{ciclo.etapa_actual || sala?.tipo || 'En curso'}</span>
                            </div>
                            <p className="mt-1 text-[11px] text-zinc-500">{detalle?.codigo_cosecha ? `${detalle.codigo_cosecha} · ` : ''}{sala?.tipo ?? 'Sala activa'}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-[10px] text-zinc-400">Próximo corte</p>
                            <p className="mt-0.5 text-xs font-semibold text-zinc-900">{fechaCorta(ciclo.fecha_corte_planificada)}</p>
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-3 divide-x divide-zinc-200 rounded-lg bg-[#f7f9f8] py-2.5">
                          <DatoActividad titulo="Etapa" valor={ciclo.semana_floracion && texto(ciclo.etapa_actual) === 'floración' ? `Semana ${ciclo.semana_floracion}` : ciclo.etapa_actual || '—'} detalle={detalle?.dia_semana_floracion ? `Día ${detalle.dia_semana_floracion}` : 'actual'} />
                          <DatoActividad titulo="Plantas" valor={ciclo.cantidad_total === null ? '—' : entero(numero(ciclo.cantidad_total))} detalle={numero(capacidad) > 0 ? `de ${entero(numero(capacidad))} posibles` : 'en este ciclo'} />
                          <DatoActividad titulo="Camas en uso" valor={detalle?.camas_utilizadas == null ? '—' : entero(detalle.camas_utilizadas)} detalle="en el ciclo" />
                        </div>
                        {ocupacion !== null && (
                          <div className="mt-3">
                            <div className="flex justify-between gap-2 text-[10px] text-zinc-500"><span>Ocupación</span><strong className="tabular-nums text-zinc-800">{entero(ocupacion)}%</strong></div>
                            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-100"><div className="h-full rounded-full bg-emerald-700" style={{ width: `${Math.max(0, Math.min(100, ocupacion))}%` }} /></div>
                          </div>
                        )}
                        {geneticasAgrupadas !== null && geneticasAgrupadas.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {geneticasAgrupadas.map(g => (
                              <span key={g.id} className="rounded-md border border-zinc-200 px-2.5 py-1 text-[10px] text-zinc-600">{g.nombre} <strong className="ml-1 tabular-nums text-zinc-900">{entero(g.cantidad)}</strong></span>
                            ))}
                          </div>
                        )}
                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-zinc-500">
                          {detalle?.meta_produccion_g != null && numero(detalle.meta_produccion_g) > 0 && <span>Objetivo: <strong className="font-semibold text-zinc-800">{gramos(numero(detalle.meta_produccion_g))}</strong></span>}
                          {riegoRegistrado !== null && <span>Riego: <strong className="font-semibold text-zinc-700">{riegoRegistrado ? 'plan registrado' : 'sin plan registrado'}</strong></span>}
                          <Link href={`/cultivo/salas/${ciclo.sala_id}`} className="font-semibold text-zinc-600 hover:text-zinc-900">Ver sala →</Link>
                          <Link href={`/cultivo/salas/${ciclo.sala_id}/carga-produccion`} className="ml-auto font-semibold text-emerald-700 hover:text-emerald-900">Cargar peso seco →</Link>
                        </div>
                      </article>
                    )
                  })}
              </div>
            )}
          </section>
        </div>

        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm lg:p-5">
            <Titulo titulo="Existencias por genética" subtitulo="Mayor disponibilidad registrada; no es una clasificación comercial." href="/stock" textoLink="Ver inventario →" />
            {!geneticas.length ? <Vacio texto={datos.existencias === null ? 'Stock no disponible.' : 'Sin existencias registradas.'} /> : (
              <div className="mt-4 space-y-3">
                {geneticas.map(g => (
                  <div key={g.genetica_id}>
                    <div className="flex justify-between gap-3 text-xs"><span className="truncate font-medium text-zinc-700">{g.genetica}</span><strong className="tabular-nums text-zinc-900">{gramos(numero(g.stock_disponible_g))}</strong></div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-100"><div className="h-full rounded-full bg-emerald-700" style={{ width: `${Math.max(3, numero(g.stock_disponible_g) / stockMax * 100)}%` }} /></div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm lg:p-5">
            <Titulo titulo="Finanzas del mes" subtitulo="Resumen discreto. El detalle y la auditoría están en Finanzas." href="/finanzas" textoLink="Abrir Finanzas →" />
            {datos.finanzas === undefined ? <Vacio texto="Finanzas no disponible o pendiente de instalación." /> : (
              <div className="mt-4 divide-y divide-zinc-100">
                <Linea titulo="Ingresos registrados" valor={pesos(numero(datos.finanzas?.ingresos))} />
                <Linea titulo="Gastos registrados" valor={pesos(numero(datos.finanzas?.gastos))} />
                <Linea titulo="De esos ingresos, desde Dispensa" valor={pesos(numero(datos.finanzas?.aportes_dispensa))} secundario />
                <Linea titulo="Resultado del mes" valor={pesos(numero(datos.finanzas?.saldo))} fuerte />
              </div>
            )}
            <p className="mt-4 text-[10px] leading-4 text-zinc-400">El resultado incluye el historial cargado y los movimientos adicionales. No representa necesariamente el saldo de caja o banco.</p>
          </section>
        </div>
      </div>
    </main>
  )
}

function Indicador({ titulo, valor, detalle }: { titulo: string, valor: string, detalle: string }) {
  return (
    <div className="min-w-0 border-b border-zinc-100 px-3.5 py-3 sm:border-r lg:[&:nth-child(3n)]:border-r-0 xl:border-b-0 xl:[&:nth-child(3n)]:border-r xl:last:border-r-0">
      <p className="truncate text-[9px] font-bold uppercase tracking-[.09em] text-zinc-400">
        {titulo}
      </p>
      <p className="mt-1 truncate text-xl font-semibold tabular-nums tracking-tight text-zinc-950">
        {valor}
      </p>
      <p className="mt-1 truncate text-[10px] text-zinc-500" title={detalle}>
        {detalle}
      </p>
    </div>
  )
}
function Titulo({ titulo, subtitulo, href, textoLink }: { titulo: string, subtitulo: string, href: string, textoLink: string }) {
  return <div className="flex items-start justify-between gap-3"><div><h2 className="text-base font-semibold text-zinc-950">{titulo}</h2><p className="mt-1 text-xs text-zinc-500">{subtitulo}</p></div><Link href={href} className="shrink-0 text-xs font-semibold text-emerald-700 hover:text-emerald-800">{textoLink}</Link></div>
}
function Linea({ titulo, valor, fuerte = false, secundario = false }: { titulo: string, valor: string, fuerte?: boolean, secundario?: boolean }) {
  return <div className={`flex justify-between gap-3 py-3 ${fuerte ? 'font-semibold' : ''}`}><span className={secundario ? 'text-xs text-zinc-400' : 'text-sm text-zinc-600'}>{titulo}</span><span className={`shrink-0 tabular-nums ${secundario ? 'text-xs text-zinc-600' : 'text-sm text-zinc-950'}`}>{valor}</span></div>
}
function Vacio({ texto }: { texto: string }) { return <p className="mt-4 rounded-xl bg-zinc-50 p-4 text-xs text-zinc-500">{texto}</p> }
function numero(v: unknown): number { const n = Number(v); return Number.isFinite(n) ? n : 0 }
function texto(v: string | null): string { return (v ?? '').trim().toLowerCase() }
function pesos(v: number): string { return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(v) }
function entero(v: number): string { return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(v) }
function gramos(v: number): string { return `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(v)} g` }
function fechaCorta(d: string | null): string { return d ? new Intl.DateTimeFormat('es-AR', {day:'2-digit', month:'2-digit'}).format(new Date(`${d}T12:00:00`)) : 'Sin definir' }
function DatoActividad({ titulo, valor, detalle }: { titulo: string; valor: string; detalle: string }) {
  return <div className="min-w-0 px-2.5 first:pl-3.5 last:pr-3.5"><p className="text-[9px] text-zinc-500">{titulo}</p><p className="mt-1 break-words text-sm font-semibold tabular-nums text-zinc-950">{valor}</p><p className="mt-0.5 text-[10px] text-zinc-400">{detalle}</p></div>
}
function fechaHoyLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function sumarDiasCalendario(fecha: string, dias: number): string {
  const [anio, mes, dia] = fecha.split('-').map(Number)
  const d = new Date(anio, mes - 1, dia + dias)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function dolares(importe: number): string {
  return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(importe)
}
