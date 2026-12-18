import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Paperclip, Sparkles, Upload } from 'lucide-react'
import type { DiferenciaPresentada } from '@auditorya/types'
import { api } from '../../lib/api'
import { toast } from '../../store/toast.store'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

type Lectura = {
  advertencias: string[]
  descuadres?: number
  adjuntoId: string | null
  diferencias?: DiferenciaPresentada[]
}

type Resultado =
  | { modo: 'leida'; diferencias: DiferenciaPresentada[]; rota: boolean; advertencias: string[] }
  | { modo: 'adjuntada' }

const numero = (v: number | null) => (v === null ? '—' : Math.round(v).toLocaleString('es-CO'))

/**
 * Sube la declaración PRESENTADA de un período ya firmado. Se guarda como
 * soporte posterior a la firma (no toca lo sellado) y, si hay lectura
 * automática, se compara contra las cifras revisadas: lo que se firmó fue el
 * borrador, y lo que se presentó puede no ser lo mismo.
 */
export function ModalDeclaracionPresentada({
  open,
  onClose,
  revisionId,
  nombre,
  puedeLeer,
  onCambio,
}: {
  open: boolean
  onClose: () => void
  revisionId: string
  nombre: string
  puedeLeer: boolean
  onCambio: () => void
}) {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  // Tras la primera lectura el archivo ya quedó guardado: el reintento no lo duplica.
  const [guardado, setGuardado] = useState(false)
  const [fallo, setFallo] = useState(false)
  const inputArchivo = useRef<HTMLInputElement>(null)

  const leer = useMutation({
    mutationFn: async (forzarOcr: boolean) => {
      const fd = new FormData()
      fd.append('archivo', archivo!)
      fd.append('presentada', '1')
      fd.append('guardarSoporte', guardado ? '0' : '1')
      if (forzarOcr) fd.append('forzarOcr', '1')
      return api.upload<Lectura>(`/tributario/revisiones/${revisionId}/ia/leer-borrador`, fd)
    },
    onSuccess: (l) => {
      onCambio()
      if (l.adjuntoId) setGuardado(true)
      setResultado({ modo: 'leida', diferencias: l.diferencias ?? [], rota: (l.descuadres ?? 0) > 0, advertencias: l.advertencias })
    },
    onError: (e) => {
      // Si no se pudo leer, la declaración igual puede quedar adjunta.
      setFallo(true)
      toast.error(e instanceof Error ? e.message : 'No se pudo leer la declaración')
    },
  })

  const adjuntar = useMutation({
    mutationFn: async () => {
      const fd = new FormData()
      fd.append('archivo', archivo!)
      fd.append('tipo', 'declaracion')
      fd.append('nombre', `Declaración presentada ${nombre}`)
      return api.upload(`/tributario/revisiones/${revisionId}/adjuntos`, fd)
    },
    onSuccess: () => {
      onCambio()
      setGuardado(true)
      setResultado({ modo: 'adjuntada' })
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'No se pudo adjuntar la declaración'),
  })

  const cerrar = () => {
    setArchivo(null)
    setResultado(null)
    setGuardado(false)
    setFallo(false)
    onClose()
  }

  return (
    <Modal open={open} onClose={cerrar} title="Declaración presentada">
      {resultado ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
            <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
            Quedó adjunta como declaración presentada (después de la firma).
          </div>

          {resultado.modo === 'leida' && resultado.rota && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
              <p className="font-semibold text-red-800">La lectura no cuadra: la comparación no es confiable</p>
              Los totales del formulario no coinciden con la suma de sus casillas. Reintenta con OCR o compárala a mano.
            </div>
          )}

          {resultado.modo === 'leida' && !resultado.rota && resultado.diferencias.length === 0 && (
            <p className="text-sm text-gray-600">La declaración presentada coincide con las cifras revisadas.</p>
          )}

          {resultado.modo === 'leida' && resultado.diferencias.length > 0 && (
            <div className="space-y-2">
              <p className="flex items-start gap-1.5 text-sm text-amber-800">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                La declaración presentada no coincide con lo revisado en {resultado.diferencias.length} renglón(es):
                puede que no sea la que se revisó al firmar.
              </p>
              <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-200">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 text-[11px] text-gray-500">
                    <tr>
                      <th className="px-2 py-1.5 text-left font-semibold">Renglón</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Revisado</th>
                      <th className="px-2 py-1.5 text-right font-semibold">Presentado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {resultado.diferencias.map((d) => (
                      <tr key={d.id}>
                        <td className="px-2 py-1.5 text-gray-700">
                          {d.casilla && <span className="mr-1.5 text-[10px] text-gray-400">{d.casilla}</span>}
                          {d.label}
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-gray-500">{numero(d.revisado)}</td>
                        <td className="px-2 py-1.5 text-right font-medium tabular-nums text-amber-700">{numero(d.presentado)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-gray-400">
                Las cifras firmadas no cambian. Si la diferencia es real, reabre la revisión o documéntala como hallazgo.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            {resultado.modo === 'leida' && resultado.rota && (
              <Button variant="secondary" onClick={() => leer.mutate(true)} loading={leer.isPending}>
                Reintentar con OCR
              </Button>
            )}
            <Button onClick={cerrar}>Listo</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Sube la declaración presentada de <strong>{nombre}</strong>.{' '}
            {puedeLeer
              ? 'Queda como soporte de la revisión y se compara con las cifras que se revisaron y firmaron.'
              : 'Queda como soporte de la revisión firmada.'}
          </p>
          <input
            ref={inputArchivo}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => { setArchivo(e.target.files?.[0] ?? null); setFallo(false) }}
          />
          <button
            onClick={() => inputArchivo.current?.click()}
            className="flex w-full items-center gap-2 rounded-lg border border-dashed border-gray-300 px-3 py-2.5 text-sm text-gray-500 transition-colors hover:border-indigo-300 hover:text-indigo-600"
          >
            <Paperclip size={14} />
            {archivo ? <span className="truncate text-gray-700">{archivo.name}</span> : 'Seleccionar la declaración (PDF o imagen)…'}
          </button>
          {fallo && (
            <p className="text-xs text-amber-700">No se pudo leer. Puedes adjuntarla sin leer y compararla a mano.</p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={cerrar}>
              Cancelar
            </Button>
            {(!puedeLeer || fallo) && (
              <Button variant={puedeLeer ? 'secondary' : 'primary'} onClick={() => adjuntar.mutate()} loading={adjuntar.isPending} disabled={!archivo}>
                <Upload size={13} className="mr-1.5" /> {puedeLeer ? 'Adjuntar sin leer' : 'Adjuntar'}
              </Button>
            )}
            {puedeLeer && (
              <Button onClick={() => leer.mutate(false)} loading={leer.isPending} disabled={!archivo}>
                <Sparkles size={13} className="mr-1.5" /> Leer y comparar
              </Button>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
