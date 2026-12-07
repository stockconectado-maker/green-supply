'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/client'

type Moneda = 'ARS' | 'USD'
type Frecuencia = 'Unico' | 'Quincenal' | 'Mensual'
type Estado = 'Pendiente' | 'Pagado' | 'Cancelado'

type Pago = {
  id: number
  serie_id: string | null
  concepto: string
  proveedor: string | null
  categoria: string
  importe: number | string
  moneda: Moneda
  fecha_vencimiento: string
  frecuencia: Frecuencia
  estado: Estado
  observaciones: string | null
  fecha_pago: string | null
  medio_pago: string | null
  pagado_por: string | null
  comprobante: string | null
  movimiento_financiero_id: number | null
}

type Categoria = { id: number; nombre: string }
type Filtro = 'Todos' | 'Pendiente' | 'Vencido' | 'Pagado' | 'Cancelado'

type Formulario = {
  concepto: string
  proveedor: string
  categoria: string
  importe: string
  moneda: Moneda
  fecha_vencimiento: string
  frecuencia: Frecuencia
  cantidad: string
  observaciones: string
}

const MEDIOS = ['Transferencia', 'Efectivo', 'Tarjeta', 'Mercado Pago', 'Otro']
const PAGADORES = ['Asociación', 'Sebastián', 'Gonzalo', 'Otro']

function hoyLocal() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function fechaCorta(fecha: string) {
  return new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    .format(new Date(`${fecha}T12:00:00`))
}

function mesEtiqueta(periodo: string) {
  const [a, m] = periodo.split('-').map(Number)
  return new Intl.DateTimeFormat('es-AR', { month: 'long', year: 'numeric' })
    .format(new Date(a, m - 1, 1))
}

function monto(importe: number | string, moneda: Moneda) {
  return new Intl.NumberFormat('es-AR', {
    style: 'currency', currency: moneda,
    maximumFractionDigits: moneda === 'ARS' ? 0 : 2,
  }).format(Number(importe))
}

function sumarDias(fecha: string, dias: number) {
  const [a, m, d] = fecha.split('-').map(Number)
  const valor = new Date(a, m - 1, d + dias)
  return `${valor.getFullYear()}-${String(valor.getMonth() + 1).padStart(2, '0')}-${String(valor.getDate()).padStart(2, '0')}`
}

function sumarMeses(fecha: string, meses: number) {
  const [a, m, d] = fecha.split('-').map(Number)
  const primero = new Date(a, m - 1 + meses, 1)
  const ultimoDia = new Date(primero.getFullYear(), primero.getMonth() + 1, 0).getDate()
  const resultado = new Date(primero.getFullYear(), primero.getMonth(), Math.min(d, ultimoDia))
  return `${resultado.getFullYear()}-${String(resultado.getMonth() + 1).padStart(2, '0')}-${String(resultado.getDate()).padStart(2, '0')}`
}

function sumarQuincenas(fecha: string, pasos: number) {
  let actual = fecha
  for (let i = 0; i < pasos; i += 1) {
    const [a, m, dia] = actual.split('-').map(Number)
    const ultimoDia = new Date(a, m, 0).getDate()
    const proximo = dia < 15
      ? new Date(a, m - 1, 15)
      : dia < Math.min(30, ultimoDia)
        ? new Date(a, m - 1, Math.min(30, ultimoDia))
        : new Date(a, m, 15)
    actual = `${proximo.getFullYear()}-${String(proximo.getMonth() + 1).padStart(2, '0')}-${String(proximo.getDate()).padStart(2, '0')}`
  }
  return actual
}

function fechasCuotas(fecha: string, frecuencia: Frecuencia, cantidad: number): string[] {
  return Array.from({ length: cantidad }, (_, i) => {
    if (frecuencia === 'Quincenal') return sumarQuincenas(fecha, i)
    if (frecuencia === 'Mensual') return sumarMeses(fecha, i)
    return fecha
  })
}

function estadoVisible(pago: Pago, hoy: string) {
  return pago.estado === 'Pendiente' && pago.fecha_vencimiento < hoy ? 'Vencido' : pago.estado
}

function descripcionError(error: unknown) {
  if (!error || typeof error !== 'object') return 'No se pudo realizar la operación.'
  const e = error as { message?: string; details?: string; hint?: string }
  return [e.message, e.details, e.hint].filter(Boolean).join(' · ') || 'No se pudo realizar la operación.'
}

function formularioVacio(fecha: string, categoria: string): Formulario {
  return {
    concepto: '', proveedor: '', categoria, importe: '', moneda: 'ARS',
    fecha_vencimiento: fecha, frecuencia: 'Unico', cantidad: '1', observaciones: '',
  }
}

export default function CalendarioPagosPage() {
  const supabase = useMemo(() => createClient(), [])
  const hoy = hoyLocal()
  const [periodo, setPeriodo] = useState(hoy.slice(0, 7))
  const [diaSeleccionado, setDiaSeleccionado] = useState(hoy)
  const [pagos, setPagos] = useState<Pago[]>([])
  const [categorias, setCategorias] = useState<Categoria[]>([])
  const [cargando, setCargando] = useState(true)
  const [autorizado, setAutorizado] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [modalFormulario, setModalFormulario] = useState(false)
  const [editando, setEditando] = useState<Pago | null>(null)
  const [form, setForm] = useState<Formulario>(() => formularioVacio(hoy, ''))
  const [modalPago, setModalPago] = useState<Pago | null>(null)
  const [fechaPago, setFechaPago] = useState(hoy)
  const [medioPago, setMedioPago] = useState('Transferencia')
  const [pagadoPor, setPagadoPor] = useState('Asociación')
  const [tipoCambio, setTipoCambio] = useState('')
  const [comprobante, setComprobante] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('Todos')
  const [busqueda, setBusqueda] = useState('')

  useEffect(() => {
    void cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function cargar() {
    setCargando(true)
    setError('')
    const permiso = await supabase.rpc('puede_gestionar_pagos_programados')
    if (permiso.error) {
      setError(`No está instalado o configurado el calendario: ${descripcionError(permiso.error)}`)
      setCargando(false)
      return
    }
    if (!permiso.data) {
      setAutorizado(false)
      setError('Tu usuario todavía no está autorizado para administrar el calendario. Revisá finanzas_operadores en Supabase.')
      setCargando(false)
      return
    }
    setAutorizado(true)
    const [resPagos, resCategorias] = await Promise.all([
      supabase.from('pagos_programados').select('*').order('fecha_vencimiento', { ascending: true }).limit(1000),
      supabase.from('categorias_financieras').select('id,nombre').eq('tipo', 'Gasto').eq('activa', true).order('orden'),
    ])
    if (resPagos.error || resCategorias.error) {
      setError(descripcionError(resPagos.error || resCategorias.error))
    } else {
      setPagos((resPagos.data ?? []) as Pago[])
      setCategorias((resCategorias.data ?? []) as Categoria[])
    }
    setCargando(false)
  }

  const listadoMes = useMemo(() => {
    const q = busqueda.toLocaleLowerCase('es-AR').trim()
    return pagos.filter((p) => {
      if (!p.fecha_vencimiento.startsWith(periodo)) return false
      const estado = estadoVisible(p, hoy)
      if (filtro !== 'Todos' && estado !== filtro) return false
      if (!q) return true
      return [p.concepto, p.proveedor, p.categoria, p.observaciones]
        .some((v) => (v || '').toLocaleLowerCase('es-AR').includes(q))
    })
  }, [pagos, periodo, filtro, busqueda, hoy])

  const pendientes = pagos.filter((p) => p.estado === 'Pendiente')
  const vencidos = pendientes.filter((p) => p.fecha_vencimiento < hoy)
  const proximos = pendientes.filter((p) => p.fecha_vencimiento >= hoy && p.fecha_vencimiento <= sumarDias(hoy, 7))
  const pendientesMes = pendientes.filter((p) => p.fecha_vencimiento.startsWith(periodo))
  const totalMesArs = pendientesMes.filter((p) => p.moneda === 'ARS').reduce((sum, p) => sum + Number(p.importe), 0)
  const totalMesUsd = pendientesMes.filter((p) => p.moneda === 'USD').reduce((sum, p) => sum + Number(p.importe), 0)

  const [anio, mes] = periodo.split('-').map(Number)
  const diasMes = new Date(anio, mes, 0).getDate()
  const inicioSemanal = (new Date(anio, mes - 1, 1).getDay() + 6) % 7
  const calendario = Array.from({ length: Math.ceil((inicioSemanal + diasMes) / 7) * 7 }, (_, indice) => {
    const dia = indice - inicioSemanal + 1
    return dia >= 1 && dia <= diasMes ? `${periodo}-${String(dia).padStart(2, '0')}` : ''
  })
  const pagosDelDia = listadoMes.filter((p) => p.fecha_vencimiento === diaSeleccionado)

  function cambiarMes(valor: string) {
    if (!/^\d{4}-\d{2}$/.test(valor)) return
    setPeriodo(valor)
    setDiaSeleccionado(valor === hoy.slice(0, 7) ? hoy : `${valor}-01`)
  }

  function abrirNuevo() {
    setEditando(null)
    setForm(formularioVacio(diaSeleccionado || hoy, categorias[0]?.nombre || ''))
    setModalFormulario(true)
    setError('')
    setAviso('')
  }

  function abrirEditar(pago: Pago) {
    if (pago.estado !== 'Pendiente') return
    setEditando(pago)
    setForm({
      concepto: pago.concepto, proveedor: pago.proveedor || '', categoria: pago.categoria,
      importe: String(pago.importe), moneda: pago.moneda,
      fecha_vencimiento: pago.fecha_vencimiento,
      frecuencia: pago.frecuencia, cantidad: '1', observaciones: pago.observaciones || '',
    })
    setModalFormulario(true)
    setError('')
  }

  function actualizarForm(campo: keyof Formulario, valor: string) {
    setForm((actual) => ({ ...actual, [campo]: valor }))
  }

  async function guardarProgramacion() {
    const importe = Number(form.importe.replace(',', '.'))
    if (!form.concepto.trim() || !form.categoria || !form.fecha_vencimiento || !Number.isFinite(importe) || importe <= 0) {
      setError('Completá concepto, categoría, fecha e importe válido.')
      return
    }
    const cantidad = editando ? 1 : form.frecuencia === 'Unico' ? 1 : Number(form.cantidad)
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 24) {
      setError('Elegí entre 1 y 24 vencimientos.')
      return
    }
    setError('')
    setGuardando(true)
    const base = {
      concepto: form.concepto.trim(), proveedor: form.proveedor.trim() || null,
      categoria: form.categoria, importe, moneda: form.moneda,
      observaciones: form.observaciones.trim() || null,
    }
    let resultado: { error: unknown }
    if (editando) {
      resultado = await supabase.from('pagos_programados')
        .update({ ...base, fecha_vencimiento: form.fecha_vencimiento })
        .eq('id', editando.id).eq('estado', 'Pendiente').select('id').single()
    } else {
      const serieId = form.frecuencia === 'Unico' ? null : crypto.randomUUID()
      const registros = fechasCuotas(form.fecha_vencimiento, form.frecuencia, cantidad)
        .map((fecha) => ({
          ...base, serie_id: serieId, fecha_vencimiento: fecha,
          frecuencia: form.frecuencia, estado: 'Pendiente',
        }))
      resultado = await supabase.from('pagos_programados').insert(registros)
    }
    setGuardando(false)
    if (resultado.error) {
      setError(descripcionError(resultado.error))
      return
    }
    setModalFormulario(false)
    setAviso(editando ? 'Vencimiento actualizado.' : `${cantidad} vencimiento${cantidad === 1 ? '' : 's'} programado${cantidad === 1 ? '' : 's'}.`)
    await cargar()
  }

  async function cambiarEstado(pago: Pago) {
    if (pago.estado === 'Pagado') return
    const siguiente: Estado = pago.estado === 'Cancelado' ? 'Pendiente' : 'Cancelado'
    if (!window.confirm(`${siguiente === 'Cancelado' ? 'Cancelar' : 'Reactivar'} el pago «${pago.concepto}»?`)) return
    setError('')
    const resultado = await supabase.from('pagos_programados')
      .update({ estado: siguiente }).eq('id', pago.id).select('id').single()
    if (resultado.error) setError(descripcionError(resultado.error))
    else { setAviso(`Pago ${siguiente.toLowerCase()}.`); await cargar() }
  }

  function abrirConfirmar(pago: Pago) {
    if (pago.estado !== 'Pendiente') return
    setModalPago(pago)
    setFechaPago(hoy)
    setMedioPago(pago.moneda === 'USD' ? 'Efectivo USD' : 'Transferencia')
    setPagadoPor('Asociación')
    setTipoCambio('')
    setComprobante('')
    setError('')
  }

  async function confirmarPago() {
    if (!modalPago) return
    const tc = Number(tipoCambio.replace(',', '.'))
    if (!fechaPago || !medioPago || !pagadoPor || (modalPago.moneda === 'USD' && (!Number.isFinite(tc) || tc <= 0))) {
      setError('Completá fecha, medio, responsable y cotización si corresponde.')
      return
    }
    if (!window.confirm(`Confirmar el gasto real por ${monto(modalPago.importe, modalPago.moneda)}? Se registrará en Finanzas.`)) return
    setGuardando(true)
    setError('')
    const { error: rpcError } = await supabase.rpc('confirmar_pago_programado', {
      p_pago_id: modalPago.id, p_fecha: fechaPago,
      p_medio_pago: modalPago.moneda === 'USD' ? 'Efectivo USD' : medioPago,
      p_pagado_por: pagadoPor,
      p_tipo_cambio_ars_usd: modalPago.moneda === 'USD' ? tc : null,
      p_comprobante: comprobante.trim() || null,
    })
    setGuardando(false)
    if (rpcError) { setError(descripcionError(rpcError)); return }
    setModalPago(null)
    setAviso('Pago confirmado y gasto registrado en Finanzas, sin duplicarlo.')
    await cargar()
  }

  return (
    <main className="min-h-screen bg-[#f5f6f7]">
      <div className="mx-auto max-w-[1500px] px-5 py-6 lg:px-7">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href="/finanzas" className="text-xs font-semibold text-zinc-500 hover:text-emerald-800">← Volver a Finanzas</Link>
            <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-700">Gestión económica</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-zinc-950">Calendario de pagos</h1>
            <p className="mt-1 text-sm text-zinc-500">Obligaciones por vencer, pagos pendientes y compromisos del club.</p>
          </div>
          {autorizado && (
            <button type="button" onClick={abrirNuevo} className="rounded-xl bg-zinc-950 px-4 py-3 text-xs font-semibold text-white hover:bg-zinc-800">+ Programar pago</button>
          )}
        </div>

        {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
        {aviso && !error && <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{aviso}</div>}
        {cargando ? (
          <section className="rounded-2xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">Cargando calendario…</section>
        ) : autorizado ? (
          <>
            <section className="grid overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm sm:grid-cols-2 xl:grid-cols-4">
              <Metrica titulo="Pendientes" valor={String(pendientes.length)} detalle="Obligaciones sin pagar" />
              <Metrica titulo="Próximos 7 días" valor={String(proximos.length)} detalle="Desde hoy" />
              <Metrica titulo="Vencidos" valor={String(vencidos.length)} detalle="Pendientes anteriores a hoy" />
              <Metrica titulo="Pendiente del mes" valor={monto(totalMesArs, 'ARS')} detalle={`${monto(totalMesUsd, 'USD')} adicionales`} />
            </section>

            <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(330px,.8fr)_minmax(0,1.2fr)]">
              <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm lg:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-base font-semibold capitalize text-zinc-950">{mesEtiqueta(periodo)}</h2>
                  <input type="month" value={periodo} onChange={(e) => cambiarMes(e.target.value)} className="rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs font-semibold text-zinc-700" />
                </div>
                <div className="mt-4 grid grid-cols-7 gap-1">
                  {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((nombre, i) => (
                    <div key={i} className="py-2 text-center text-[10px] font-bold text-zinc-400">{nombre}</div>
                  ))}
                  {calendario.map((fecha, i) => {
                    const vencimientos = fecha ? pagos.filter((p) => p.fecha_vencimiento === fecha && p.estado !== 'Cancelado') : []
                    const seleccionado = diaSeleccionado === fecha
                    return fecha ? (
                      <button key={fecha} type="button" onClick={() => setDiaSeleccionado(fecha)}
                        className={`flex min-h-[59px] flex-col items-center justify-center rounded-lg border text-xs transition ${
                          seleccionado ? 'border-emerald-500 bg-emerald-50 text-emerald-900' : 'border-transparent hover:border-zinc-200 hover:bg-zinc-50'
                        }`}>
                        <span className={`font-semibold ${fecha === hoy ? 'underline underline-offset-4' : ''}`}>{Number(fecha.slice(-2))}</span>
                        {vencimientos.length > 0 && <span className="mt-1 rounded-full bg-zinc-200 px-1.5 py-0.5 text-[9px] font-semibold text-zinc-700">{vencimientos.length}</span>}
                      </button>
                    ) : <div key={`vacio-${i}`} />
                  })}
                </div>
                <div className="mt-4 rounded-xl bg-zinc-50 p-3.5">
                  <p className="text-xs font-semibold text-zinc-800">{fechaCorta(diaSeleccionado)}</p>
                  {pagosDelDia.length === 0 ? <p className="mt-1 text-xs text-zinc-500">Sin vencimientos para esta fecha con el filtro actual.</p> : (
                    <div className="mt-2 space-y-2">{pagosDelDia.map((p) => (
                      <div key={p.id} className="flex items-start justify-between gap-2 text-xs">
                        <span className="min-w-0 truncate text-zinc-600">{p.concepto}</span>
                        <strong className="shrink-0 text-zinc-950">{monto(p.importe, p.moneda)}</strong>
                      </div>
                    ))}</div>
                  )}
                </div>
              </section>

              <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
                <div className="border-b border-zinc-100 p-4 lg:p-5">
                  <h2 className="text-base font-semibold text-zinc-950">Obligaciones de {mesEtiqueta(periodo)}</h2>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar concepto o proveedor" className="min-w-[160px] flex-1 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-xs outline-none focus:border-emerald-400" />
                    <select value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)} className="rounded-xl border border-zinc-200 bg-white px-3 py-2.5 text-xs">
                      {(['Todos', 'Pendiente', 'Vencido', 'Pagado', 'Cancelado'] as Filtro[]).map((f) => <option key={f}>{f}</option>)}
                    </select>
                  </div>
                </div>
                {listadoMes.length === 0 ? <p className="px-5 py-10 text-center text-sm text-zinc-500">No hay pagos programados para este período.</p> : (
                  <div className="divide-y divide-zinc-100">{listadoMes.map((p) => (
                    <div key={p.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between lg:px-5">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-zinc-950">{p.concepto}</p>
                          <EtiquetaEstado estado={estadoVisible(p, hoy)} />
                        </div>
                        <p className="mt-1 text-[11px] text-zinc-500">{fechaCorta(p.fecha_vencimiento)} · {p.proveedor || p.categoria} · {p.frecuencia}</p>
                        {p.estado === 'Pagado' && <p className="mt-1 text-[10px] text-emerald-800">Pagado {p.fecha_pago ? fechaCorta(p.fecha_pago) : ''} · Movimiento #{p.movimiento_financiero_id}</p>}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                        <strong className="mr-2 text-sm font-semibold text-zinc-900">{monto(p.importe, p.moneda)}</strong>
                        {p.estado === 'Pendiente' && (
                          <>
                            <button type="button" onClick={() => abrirEditar(p)} className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-50">Editar</button>
                            <button type="button" onClick={() => void cambiarEstado(p)} className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-50">Cancelar</button>
                            <button type="button" onClick={() => abrirConfirmar(p)} className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800">Registrar pago</button>
                          </>
                        )}
                        {p.estado === 'Cancelado' && <button type="button" onClick={() => void cambiarEstado(p)} className="rounded-lg border border-zinc-200 px-3 py-1.5 text-[11px] font-semibold text-zinc-600">Reactivar</button>}
                      </div>
                    </div>
                  ))}</div>
                )}
              </section>
            </div>
            <p className="mt-4 text-[11px] leading-5 text-zinc-500">Los importes programados no afectan la contabilidad. Solo la confirmación de pago registra un gasto real; los importes ARS y USD se muestran separados hasta entonces. Cada cuota recurrente se administra independientemente.</p>
          </>
        ) : null}
      </div>

      {modalFormulario && <Ventana titulo={editando ? 'Editar pago programado' : 'Programar pago'} onCerrar={() => !guardando && setModalFormulario(false)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo titulo="Concepto"><input className="campo-calendario" value={form.concepto} onChange={(e) => actualizarForm('concepto', e.target.value)} placeholder="Ej. Alquiler Munro" /></Campo>
          <Campo titulo="Proveedor / destinatario"><input className="campo-calendario" value={form.proveedor} onChange={(e) => actualizarForm('proveedor', e.target.value)} placeholder="Ej. Propietario" /></Campo>
          <Campo titulo="Categoría"><select className="campo-calendario" value={form.categoria} onChange={(e) => actualizarForm('categoria', e.target.value)}>
            <option value="">Seleccionar categoría</option>
            {categorias.map((c) => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
          </select></Campo>
          <Campo titulo="Vencimiento"><input type="date" className="campo-calendario" value={form.fecha_vencimiento} onChange={(e) => actualizarForm('fecha_vencimiento', e.target.value)} /></Campo>
          <Campo titulo="Moneda"><select className="campo-calendario" value={form.moneda} onChange={(e) => actualizarForm('moneda', e.target.value)}><option value="ARS">ARS</option><option value="USD">USD</option></select></Campo>
          <Campo titulo="Importe"><input type="number" min="0.01" step="0.01" className="campo-calendario" value={form.importe} onChange={(e) => actualizarForm('importe', e.target.value)} placeholder="0" /></Campo>
          {!editando && <>
            <Campo titulo="Frecuencia"><select className="campo-calendario" value={form.frecuencia} onChange={(e) => actualizarForm('frecuencia', e.target.value)}>
              <option value="Unico">Pago único</option><option value="Quincenal">Quincenal (15 y 30)</option><option value="Mensual">Mensual</option>
            </select></Campo>
            {form.frecuencia !== 'Unico' && <Campo titulo="Cantidad de vencimientos (1 a 24)"><input className="campo-calendario" type="number" min="1" max="24" value={form.cantidad} onChange={(e) => actualizarForm('cantidad', e.target.value)} /></Campo>}
          </>}
          <div className="sm:col-span-2"><Campo titulo="Observaciones (opcional)"><input className="campo-calendario" value={form.observaciones} onChange={(e) => actualizarForm('observaciones', e.target.value)} placeholder="Referencia breve" /></Campo></div>
        </div>
        {!editando && form.frecuencia !== 'Unico' && <p className="mt-3 rounded-lg bg-zinc-50 p-3 text-xs text-zinc-500">Se crearán {form.cantidad} vencimientos independientes de {monto(Number(form.importe) || 0, form.moneda)} cada uno. Podés editar o cancelar una cuota sin afectar las demás. Los quincenales vencen los días 15 y 30 (o último día del mes).</p>}
        {error && <p className="mt-3 text-xs text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2 border-t border-zinc-100 pt-4">
          <button onClick={() => setModalFormulario(false)} disabled={guardando} className="rounded-xl border border-zinc-200 px-4 py-2.5 text-xs font-semibold text-zinc-700">Cancelar</button>
          <button onClick={() => void guardarProgramacion()} disabled={guardando} className="rounded-xl bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{guardando ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </Ventana>}

      {modalPago && <Ventana titulo="Confirmar pago" onCerrar={() => !guardando && setModalPago(null)}>
        <p className="mb-4 text-sm font-semibold text-zinc-950">{modalPago.concepto} · {monto(modalPago.importe, modalPago.moneda)}</p>
        <p className="mb-4 text-xs text-zinc-500">Esta acción crea un gasto en Finanzas y marca el vencimiento como pagado. No se puede revertir desde el calendario.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo titulo="Fecha real del pago"><input className="campo-calendario" type="date" value={fechaPago} onChange={(e) => setFechaPago(e.target.value)} /></Campo>
          <Campo titulo="Quién pagó"><select className="campo-calendario" value={pagadoPor} onChange={(e) => setPagadoPor(e.target.value)}>{PAGADORES.map((p) => <option key={p}>{p}</option>)}</select></Campo>
          <Campo titulo="Medio de pago">{modalPago.moneda === 'USD' ? <div className="campo-calendario bg-zinc-50">Efectivo USD</div> : <select className="campo-calendario" value={medioPago} onChange={(e) => setMedioPago(e.target.value)}>{MEDIOS.map((m) => <option key={m}>{m}</option>)}</select>}</Campo>
          {modalPago.moneda === 'USD' && <Campo titulo="Cotización ARS/USD"><input className="campo-calendario" type="number" min="0.01" step="0.01" value={tipoCambio} onChange={(e) => setTipoCambio(e.target.value)} placeholder="Cotización utilizada" /></Campo>}
          <div className="sm:col-span-2"><Campo titulo="Comprobante / referencia (opcional)"><input className="campo-calendario" value={comprobante} onChange={(e) => setComprobante(e.target.value)} /></Campo></div>
        </div>
        {error && <p className="mt-3 text-xs text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2 border-t border-zinc-100 pt-4">
          <button onClick={() => setModalPago(null)} disabled={guardando} className="rounded-xl border border-zinc-200 px-4 py-2.5 text-xs font-semibold text-zinc-700">Cancelar</button>
          <button onClick={() => void confirmarPago()} disabled={guardando} className="rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{guardando ? 'Registrando…' : 'Confirmar pago'}</button>
        </div>
      </Ventana>}
      <style jsx global>{`
        .campo-calendario { width:100%; min-height:43px; border:1px solid rgb(228 228 231); border-radius:0.75rem; padding:0.7rem 0.85rem; background:white; font-size:0.875rem; color:rgb(24 24 27); outline:none; }
        .campo-calendario:focus { border-color:rgb(52 211 153); box-shadow:0 0 0 3px rgb(209 250 229); }
      `}</style>
    </main>
  )
}

function Metrica({ titulo, valor, detalle }: { titulo: string; valor: string; detalle: string }) {
  return <div className="border-b border-zinc-100 px-4 py-4 sm:border-r xl:border-b-0 last:border-r-0">
    <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-zinc-400">{titulo}</p>
    <p className="mt-1 text-xl font-semibold tabular-nums text-zinc-950">{valor}</p>
    <p className="mt-1 text-[11px] text-zinc-500">{detalle}</p>
  </div>
}

function EtiquetaEstado({ estado }: { estado: string }) {
  const estilo = estado === 'Pagado' ? 'bg-emerald-50 text-emerald-800'
    : estado === 'Vencido' ? 'bg-red-50 text-red-700'
      : estado === 'Cancelado' ? 'bg-zinc-100 text-zinc-400' : 'bg-amber-50 text-amber-800'
  return <span className={`rounded-lg px-2 py-1 text-[10px] font-semibold ${estilo}`}>{estado}</span>
}

function Campo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1.5 block text-xs font-semibold text-zinc-700">{titulo}</span>{children}</label>
}

function Ventana({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
    <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white shadow-2xl">
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
        <h2 className="text-lg font-semibold text-zinc-950">{titulo}</h2>
        <button onClick={onCerrar} className="rounded-lg bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-600">Cerrar</button>
      </div>
      <div className="p-5">{children}</div>
    </div>
  </div>
}
