import { useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { CheckCircle2, Paperclip, Sparkles } from 'lucide-react'
import { api } from '../../lib/api'
import { toast } from '../../store/toast.store'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

function formatoTamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// ─── Lectura del borrador de la declaración con IA ───────────────────────────
// Sube el PDF/imagen del borrador (MUISCA), la IA extrae los valores por
// renglón y se aplican a la columna "Declarado"; el revisor digita libros y
// audita las diferencias.

type LecturaBorrador = {
  renglones: Record<string, number | null>
  advertencias: string[]
  adjuntoId: string | null
  /** Totales del formulario que no cuadran: la lectura probablemente está corrida. */
  descuadres?: number
  /** Qué leyó el formulario: el workflow propio o el LLM (fallback). */
  fuente?: 'n8n' | 'llm'
}

export function ModalBorrador({
  open,
  onClose,
  revisionId,
  nombre,
  onCambio,
}: {
  open: boolean
  onClose: () => void
  revisionId: string
  /** Nombre de la obligación, para el texto de la ventana (p. ej. con su período). */
  nombre: string
  onCambio: () => void
}) {
  const [archivo, setArchivo] = useState<File | null>(null)
  const [guardarSoporte, setGuardarSoporte] = useState(true)
  const [resultado, setResultado] = useState<{
    aplicados: number
    advertencias: string[]
    fuente?: 'n8n' | 'llm'
    /** Lectura que no cuadra: no se escribió en "Declarado" hasta que la persona decida. */
    rota: boolean
    pendientes: Record<string, { declarado: number }>
  } | null>(null)
  // Se conserva el archivo tras leerlo para poder reintentar sin volver a subirlo.
  const [leido, setLeido] = useState<File | null>(null)
  const [soporteGuardado, setSoporteGuardado] = useState(false)
  const inputArchivo = useRef<HTMLInputElement>(null)

  const leer = useMutation({
    mutationFn: async (forzarOcr: boolean) => {
      const fd = new FormData()
      fd.append('archivo', (forzarOcr ? leido : archivo)!)
      // Un reintento no duplica el soporte que la primera lectura ya guardó.
      fd.append('guardarSoporte', guardarSoporte && !soporteGuardado ? '1' : '0')
      if (forzarOcr) fd.append('forzarOcr', '1')
      const lectura = await api.upload<LecturaBorrador>(
        `/tributario/revisiones/${revisionId}/ia/leer-borrador`,
        fd,
      )

      // Aplica solo los valores leídos, y solo la columna "Declarado" — el
      // backend funde a nivel de campo (mergeJsonbPatch), así que "Según libros"
      // digitado durante los ~120s de la lectura IA no se pierde.
      const cifras: Record<string, { declarado: number }> = {}
      let aplicados = 0
      for (const [id, valor] of Object.entries(lectura.renglones)) {
        if (valor === null) continue
        cifras[id] = { declarado: valor }
        aplicados++
      }
      // Una lectura corrida escribiría valores en la casilla equivocada: no se
      // aplica sola. La persona decide entre reintentar o aplicarla de todos modos.
      const rota = (lectura.descuadres ?? 0) > 0
      if (aplicados > 0 && !rota) {
        await api.patch(`/tributario/revisiones/${revisionId}`, { cifras })
      }
      return {
        aplicados,
        advertencias: lectura.advertencias,
        fuente: lectura.fuente,
        rota,
        pendientes: rota ? cifras : {},
        guardado: !!lectura.adjuntoId,
      }
    },
    onSuccess: ({ guardado, ...r }) => {
      onCambio()
      setResultado(r)
      if (guardado) setSoporteGuardado(true)
      setLeido(archivo ?? leido)
      setArchivo(null)
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'No se pudo leer el borrador'),
  })

  const aplicarDeTodosModos = useMutation({
    mutationFn: async () => {
      await api.patch(`/tributario/revisiones/${revisionId}`, { cifras: resultado!.pendientes })
    },
    onSuccess: () => {
      onCambio()
      setResultado((r) => (r ? { ...r, rota: false, pendientes: {} } : r))
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'No se pudo aplicar la lectura'),
  })

  const cerrar = () => {
    setResultado(null)
    setArchivo(null)
    setLeido(null)
    setSoporteGuardado(false)
    onClose()
  }

  return (
    <Modal open={open} onClose={cerrar} title="Leer borrador de la declaración">
      {resultado ? (
        <div className="space-y-4">
          {resultado.rota ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-800">
              <p className="font-semibold">La lectura no cuadra: no se escribió nada en "Declarado"</p>
              <p className="mt-0.5 text-xs text-red-700">
                Los totales del formulario no coinciden con la suma de sus casillas, señal de que los valores
                quedaron en la casilla equivocada. Reintenta con OCR o, si el borrador mismo tiene el descuadre,
                aplícala de todos modos.
              </p>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800">
              <CheckCircle2 size={15} className="shrink-0 text-emerald-600" />
              Se diligenciaron {resultado.aplicados} renglón(es) en la columna "Declarado"
              {resultado.fuente === 'llm' ? ' (leído por el LLM: el workflow no respondió)' : ''}.
            </div>
          )}
          {resultado.advertencias.length > 0 && (
            <div
              className={
                resultado.rota
                  ? 'rounded-lg border border-red-200 bg-white px-3 py-2.5'
                  : 'rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5'
              }
            >
              <p className={`mb-1 text-xs font-semibold ${resultado.rota ? 'text-red-800' : 'text-amber-800'}`}>
                Advertencias de la lectura
              </p>
              <ul className={`list-disc space-y-0.5 pl-4 text-xs ${resultado.rota ? 'text-red-700' : 'text-amber-700'}`}>
                {resultado.advertencias.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </div>
          )}
          {!resultado.rota && (
            <p className="text-xs text-gray-400">
              Verifica los valores contra el borrador antes de confiar en ellos: la lectura automática puede
              equivocarse. Ahora digita la columna "Según libros" para auditar las diferencias.
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            {resultado.rota ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => aplicarDeTodosModos.mutate()}
                  disabled={aplicarDeTodosModos.isPending || leer.isPending}
                >
                  Aplicar de todos modos
                </Button>
                <Button onClick={() => leer.mutate(true)} loading={leer.isPending} disabled={!leido}>
                  Reintentar con OCR
                </Button>
              </>
            ) : (
              <Button onClick={cerrar}>Listo</Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-gray-600">
            Sube el borrador de la declaración de <strong>{nombre}</strong> (PDF del
            MUISCA o una imagen legible) y la IA diligenciará la columna "Declarado" renglón por renglón.
          </p>
          <input
            ref={inputArchivo}
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => setArchivo(e.target.files?.[0] ?? null)}
          />
          <button
            onClick={() => inputArchivo.current?.click()}
            className="flex w-full items-center gap-2 rounded-lg border border-dashed border-gray-300 px-3 py-2.5 text-sm text-gray-500 transition-colors hover:border-indigo-300 hover:text-indigo-600"
          >
            <Paperclip size={14} />
            {archivo ? (
              <span className="truncate text-gray-700">
                {archivo.name} · {formatoTamano(archivo.size)}
              </span>
            ) : (
              'Seleccionar el borrador (PDF o imagen, máx. 10 MB)…'
            )}
          </button>
          <label className="flex items-center gap-2 text-sm text-gray-600">
            <input
              type="checkbox"
              checked={guardarSoporte}
              onChange={(e) => setGuardarSoporte(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
            />
            Guardar también como soporte de la revisión (declaración)
          </label>
          <p className="text-xs text-gray-400">
            Los valores leídos reemplazan lo que haya en "Declarado" en esos renglones; la columna "Según libros"
            no se toca.
          </p>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="secondary" onClick={cerrar}>
              Cancelar
            </Button>
            <Button onClick={() => leer.mutate(false)} loading={leer.isPending} disabled={!archivo}>
              <Sparkles size={13} className="mr-1.5" /> Leer y diligenciar
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
