import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { AlertTriangle, FileSpreadsheet, Upload } from 'lucide-react'
import {
  consolidarCifras,
  etiquetaPeriodo,
  etiquetaPeriodoCorta,
  nombreObligacion,
  opcionesConsolidadoDe,
  presentacionExtemporanea,
  type FilaConsolidado,
  type ObligacionConRevisiones,
  type RevisionTributaria,
} from '@auditorya/types'
import { api } from '../../lib/api'
import { cn } from '../../lib/cn'
import { fechaCorta } from '../../lib/fechas'
import { descargarExcel } from '../../lib/xlsx-loader'
import { toast } from '../../store/toast.store'
import { Button } from '../ui/Button'
import { DataTable } from '../ui/DataTable'
import { Select } from '../ui/Select'
import { ModalBorrador } from './ModalBorrador'
import { ModalDeclaracionPresentada } from './ModalDeclaracionPresentada'

// Sin símbolo de moneda: en una matriz densa el "$" en cada celda estorba.
const numero = (v: number) => Math.round(v).toLocaleString('es-CO')

/**
 * Falta la declaración presentada: el período ya se firmó o ya venció y no se
 * ha subido. Los períodos en curso y aún no vencidos no alertan.
 */
function faltaDeclaracion(r: RevisionTributaria | undefined, hoy: string): boolean {
  if (!r || r.declaracionPresentada) return false
  return r.estado === 'revisada' || (!!r.fechaVencimiento && r.fechaVencimiento < hoy)
}

/** Estado del período para la cabecera de su columna: lo que hay que mirar al revisar el año. */
function estadoColumna(r: RevisionTributaria | undefined, conCifras: boolean, hoy: string): { texto: string; clase: string; titulo: string } {
  if (faltaDeclaracion(r, hoy)) {
    return {
      texto: 'Sin declaración',
      clase: 'text-rose-600',
      titulo: `No se ha subido la declaración presentada de este período${conCifras ? '. Las cifras son las del borrador revisado: puede que no sean las presentadas' : ''}`,
    }
  }
  if (r?.declaracionPresentada) {
    const tarde = presentacionExtemporanea(r)
    return {
      texto: tarde ? 'Pres. tarde' : 'Presentada',
      clase: tarde ? 'text-amber-600' : 'text-emerald-600',
      titulo: r.fechaPresentacion
        ? `Presentada el ${fechaCorta(r.fechaPresentacion)}${tarde ? ' (fuera de plazo)' : ''}`
        : 'Declaración presentada subida',
    }
  }
  if (!conCifras) return { texto: 'Sin cifras', clase: 'text-gray-400', titulo: 'No hay cifras declaradas en este período' }
  return { texto: 'En revisión', clase: 'text-gray-400', titulo: 'Con cifras, sin firmar' }
}

export function ConsolidadoTributario({
  empresaId,
  anio,
  obligaciones,
}: {
  empresaId: string
  anio: number
  obligaciones: ObligacionConRevisiones[]
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [obligacionId, setObligacionId] = useState(obligaciones[0]?.id)
  const [desglosar, setDesglosar] = useState(false)
  const [bases, setBases] = useState(false)
  // Período sin cifras al que se le está subiendo el borrador desde aquí.
  const [borradorDe, setBorradorDe] = useState<RevisionTributaria | null>(null)
  // Período firmado al que se le sube la declaración presentada.
  const [presentadaDe, setPresentadaDe] = useState<RevisionTributaria | null>(null)

  // Mismo criterio que el botón "Leer borrador" de la revisión: n8n o, en su defecto, el LLM.
  const { data: ia } = useQuery<{ disponible: boolean; lecturaDeclaracion?: boolean }>({
    queryKey: ['ia-estado'],
    queryFn: () => api.get('/ia/estado'),
    staleTime: 5 * 60 * 1000,
  })
  const puedeLeer = !!(ia?.lecturaDeclaracion ?? ia?.disponible)

  const obligacion = obligaciones.find((o) => o.id === obligacionId) ?? obligaciones[0]
  const aplica = opcionesConsolidadoDe(obligacion.tipo)

  const consolidado = useMemo(
    () => consolidarCifras(obligacion.tipo, obligacion.periodicidad, obligacion.revisiones, {
      desglosar: aplica.desglose && desglosar,
      bases: aplica.bases && bases,
    }),
    [obligacion, desglosar, bases, aplica.desglose, aplica.bases],
  )

  const revisionDe = (periodo: string) => obligacion.revisiones.find((r) => r.periodo === periodo)
  // Hoy en la zona del navegador (con toISOString() a secas sería la fecha UTC).
  const hoy = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
  const sinDeclaracion = consolidado.periodos.map(revisionDe).filter((r): r is RevisionTributaria => faltaDeclaracion(r, hoy))
  const conCifrasSinDeclaracion = sinDeclaracion.filter((r) => consolidado.conCifras[consolidado.periodos.indexOf(r.periodo)])
  const abrir = (r: RevisionTributaria, seccion: string) => navigate(`/empresas/${empresaId}/tributario/${r.id}?seccion=${seccion}`)

  const celda = (v: number | null, total: boolean) => {
    if (v === null) return null
    return <span className={cn('tabular-nums', total ? 'font-semibold text-gray-900' : 'text-gray-700')}>{numero(v)}</span>
  }

  const columnas: ColumnDef<FilaConsolidado>[] = [
    {
      id: 'concepto',
      header: 'Concepto',
      enableSorting: false,
      meta: { className: 'min-w-[16rem]' },
      cell: ({ row: { original: f } }) =>
        f.tipo === 'seccion' ? (
          <span className="text-[11px] font-semibold uppercase tracking-wide text-indigo-900">{f.label}</span>
        ) : (
          <div className="flex items-baseline gap-2">
            {f.casillas.length > 0 && (
              <span className="shrink-0 text-[10px] text-gray-400" title="Casillas del formulario">
                {f.casillas.join('+')}
              </span>
            )}
            <span className={cn(f.tipo === 'total' ? 'font-semibold text-gray-900' : 'text-gray-700')}>
              {f.label}
              {f.detalle && <span className="ml-1 text-gray-400">— {f.detalle}</span>}
            </span>
          </div>
        ),
    },
    ...consolidado.periodos.map<ColumnDef<FilaConsolidado>>((p, i) => {
      const r = revisionDe(p)
      const estado = estadoColumna(r, consolidado.conCifras[i], hoy)
      return {
        id: `p-${p}`,
        enableSorting: false,
        meta: { align: 'right', className: cn('whitespace-nowrap', faltaDeclaracion(r, hoy) && 'bg-rose-50/50') },
        header: () => (
          <div className="flex flex-col items-end">
            <button
              disabled={!r}
              onClick={() => r && abrir(r, 'cifras')}
              title={`${etiquetaPeriodo(obligacion.periodicidad, p)} · ${estado.titulo}`}
              className="flex flex-col items-end hover:text-indigo-600"
            >
              <span className="underline decoration-gray-300 underline-offset-2">{etiquetaPeriodoCorta(obligacion.periodicidad, p)}</span>
              <span className={cn('text-[9px] font-medium normal-case tracking-normal', estado.clase)}>{estado.texto}</span>
            </button>
            {/* Sin cifras y aún editable (una firmada está sellada): se lee el borrador sin salir del consolidado. */}
            {puedeLeer && r && r.estado !== 'revisada' && !consolidado.conCifras[i] && (
              <button
                onClick={() => setBorradorDe(r)}
                title="Subir el borrador de la declaración y diligenciar las cifras de este período"
                className="mt-0.5 inline-flex items-center gap-0.5 rounded px-1 text-[9px] font-medium normal-case tracking-normal text-indigo-600 hover:bg-indigo-50"
              >
                <Upload size={9} /> Borrador
              </button>
            )}
            {/* Firmada sin la presentada: se sube (y se compara con lo revisado) sin salir de aquí. */}
            {r && r.estado === 'revisada' && !r.declaracionPresentada && (
              <button
                onClick={() => setPresentadaDe(r)}
                title="Subir la declaración presentada y compararla con lo revisado"
                className="mt-0.5 inline-flex items-center gap-0.5 rounded px-1 text-[9px] font-medium normal-case tracking-normal text-rose-600 hover:bg-rose-50"
              >
                <Upload size={9} /> Declaración
              </button>
            )}
          </div>
        ),
        cell: ({ row: { original: f } }) => celda(f.valores[i], f.tipo === 'total'),
      }
    }),
    {
      id: 'total',
      header: `Total ${anio}`,
      enableSorting: false,
      meta: { align: 'right', className: 'whitespace-nowrap bg-indigo-50/50' },
      cell: ({ row: { original: f } }) => celda(f.total, true),
    },
  ]


  const exportar = () => {
    const encabezado = ['Casillas', 'Concepto', ...consolidado.periodos.map((p) => etiquetaPeriodo(obligacion.periodicidad, p)), `Total ${anio}`]
    const filas = consolidado.filas.map((f) => [
      f.casillas.join('+'),
      f.detalle ? `${f.label} — ${f.detalle}` : f.label,
      ...f.valores,
      f.total,
    ])
    descargarExcel(
      `consolidado-${nombreObligacion(obligacion)}-${anio}.xlsx`.replace(/\s+/g, '-').toLowerCase(),
      `${nombreObligacion(obligacion)} ${anio}`,
      [[`${nombreObligacion(obligacion)} — vigencia ${anio} — valores declarados`], [], encabezado, ...filas],
    ).catch((e) => toast.error(e instanceof Error ? e.message : 'No se pudo exportar'))
  }

  return (
    <div className="space-y-4">
      {/* El aviso de declaraciones va debajo: es del impuesto elegido aquí. */}
      <div className="w-72">
        <Select
          label="Seleccionar impuesto"
          value={obligacion.id}
          onChange={(e) => setObligacionId(e.target.value)}
          options={obligaciones.map((o) => ({ value: o.id, label: nombreObligacion(o) }))}
        />
      </div>

      {sinDeclaracion.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" />
          <p>
            Falta subir la declaración presentada de{' '}
            {sinDeclaracion.map((r, i) => (
              <span key={r.id}>
                {i > 0 && (i === sinDeclaracion.length - 1 ? ' y ' : ', ')}
                <button onClick={() => abrir(r, 'cierre')} className="font-medium underline underline-offset-2 hover:text-rose-950">
                  {etiquetaPeriodo(obligacion.periodicidad, r.periodo)}
                </button>
              </span>
            ))}
            . En los períodos firmados súbela con el botón "Declaración" de su columna; en los demás, firma primero la revisión.
            {conCifrasSinDeclaracion.length > 0 && (
              <span className="mt-1 block">
                Las cifras de {conCifrasSinDeclaracion.map((r) => etiquetaPeriodo(obligacion.periodicidad, r.periodo)).join(', ')} salen
                del borrador revisado: puede que no sean las que finalmente se presentaron.
              </span>
            )}
          </p>
        </div>
      )}

      <DataTable
        columns={columnas}
        data={consolidado.filas}
        pageSize={500}
        minWidth={consolidado.periodos.length > 6 ? 1200 : 760}
        emptyMessage={`Ningún período de ${anio} tiene cifras declaradas con movimiento.${puedeLeer ? ' Sube el borrador desde la cabecera de cada período.' : ''}`}
        rowClassName={(f) =>
          f.tipo === 'seccion' ? '!bg-indigo-50 hover:!bg-indigo-50' : f.tipo === 'total' ? '!bg-slate-50 border-t border-gray-200' : undefined
        }
        toolbar={
          <div className="flex w-full flex-wrap items-center gap-3">
            {aplica.desglose && (
              <label className="flex items-center gap-1.5 text-xs text-gray-600">
                <input type="checkbox" checked={desglosar} onChange={(e) => setDesglosar(e.target.checked)} />
                Jurídicas y naturales por separado
              </label>
            )}
            {aplica.bases && (
              <label className="flex items-center gap-1.5 text-xs text-gray-600">
                <input type="checkbox" checked={bases} onChange={(e) => setBases(e.target.checked)} />
                Mostrar bases
              </label>
            )}
            <Button size="sm" variant="secondary" className="ml-auto gap-1.5" onClick={exportar} disabled={consolidado.filas.length === 0}>
              <FileSpreadsheet size={13} className="text-emerald-600" /> Excel
            </Button>
          </div>
        }
      />

      <ModalBorrador
        open={!!borradorDe}
        onClose={() => setBorradorDe(null)}
        revisionId={borradorDe?.id ?? ''}
        nombre={borradorDe ? `${nombreObligacion(obligacion)} — ${etiquetaPeriodo(obligacion.periodicidad, borradorDe.periodo)} ${anio}` : ''}
        onCambio={() => {
          queryClient.invalidateQueries({ queryKey: ['tributario', empresaId] })
          if (borradorDe) queryClient.invalidateQueries({ queryKey: ['tributario-revision', borradorDe.id] })
        }}
      />

      <ModalDeclaracionPresentada
        open={!!presentadaDe}
        onClose={() => setPresentadaDe(null)}
        revisionId={presentadaDe?.id ?? ''}
        nombre={presentadaDe ? `${nombreObligacion(obligacion)} ${etiquetaPeriodo(obligacion.periodicidad, presentadaDe.periodo)} ${anio}` : ''}
        puedeLeer={puedeLeer}
        onCambio={() => {
          queryClient.invalidateQueries({ queryKey: ['tributario', empresaId] })
          if (presentadaDe) queryClient.invalidateQueries({ queryKey: ['tributario-revision', presentadaDe.id] })
        }}
      />
    </div>
  )
}
