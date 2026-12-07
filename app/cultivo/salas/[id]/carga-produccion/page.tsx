'use client'

import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import Produccion from '../produccion'

// Acceso directo a la pantalla de Producción de la sala.
// Reutiliza exactamente el componente existente: no duplica lógica ni registros.
export default function CargaProduccionDirectaPage() {
  const params = useParams<{ id: string }>()
  const salaId = Number(params.id)
  const supabase = useMemo(() => createClient(), [])
  const [nombre, setNombre] = useState<string | null>(null)
  const [consultaSala, setConsultaSala] = useState<'cargando' | 'ok' | 'no_encontrada' | 'error'>('cargando')

  useEffect(() => {
    if (!Number.isInteger(salaId) || salaId <= 0) return
    let activo = true
    void (async () => {
      const { data, error } = await supabase
        .from('salas')
        .select('nombre')
        .eq('id', salaId)
        .maybeSingle()
      if (!activo) return
      if (!error && data) {
        setNombre(data.nombre)
        setConsultaSala('ok')
      } else {
        setConsultaSala(error ? 'error' : 'no_encontrada')
      }
    })()
    return () => { activo = false }
  }, [salaId, supabase])

  if (!Number.isInteger(salaId) || salaId <= 0) {
    return <main className="p-6 text-sm text-red-700">Identificador de sala inválido.</main>
  }

  return (
    <main className="min-h-screen bg-[#f5f6f7]">
      <div className="mx-auto max-w-[1500px] px-4 py-5 sm:px-5 lg:px-7 lg:py-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <Link href="/" className="text-xs font-medium text-zinc-500 hover:text-emerald-700">← Inicio</Link>
            <p className="mt-3 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-700">Carga directa · Producción</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-zinc-950 sm:text-3xl">
              {nombre ?? `Sala ${salaId}`} · Peso seco
            </h1>
            <p className="mt-1 text-sm text-zinc-500">Manicurado y carga de producción por genética, con el mismo registro de siempre.</p>
          </div>
          <Link
            href={`/cultivo/salas/${salaId}`}
            className="rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50"
          >
            Ver ficha completa →
          </Link>
        </div>

        {consultaSala === 'no_encontrada' ? (
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600">No se encontró esta sala.</section>
        ) : consultaSala === 'error' ? (
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600">No se pudo consultar la sala. Intentá actualizar la página.</section>
        ) : consultaSala === 'cargando' ? (
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-500">Verificando sala…</section>
        ) : (
          <Produccion salaId={salaId} salaNombre={nombre ?? undefined} />
        )}
      </div>
    </main>
  )
}
