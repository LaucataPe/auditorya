import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import type { ColumnDef } from '@tanstack/react-table'
import { Briefcase, Building2, ChevronDown, ChevronRight, FileText, Plus, Sparkles, Users } from 'lucide-react'
import { api } from '../../lib/api'
import { Modal } from '../../components/ui/Modal'
import { Input } from '../../components/ui/Input'
import { Button } from '../../components/ui/Button'
import { DataTable } from '../../components/ui/DataTable'
import { cn } from '../../lib/cn'
import { Actividad, UsuariosTabla, type UsuarioMetricas } from '../../components/superadmin/UsuariosTabla'

type FirmaRow = {
  id: string
  nombre: string
  nit: string
  ciudad: string
  createdAt: string
  agenteHabilitado: boolean
  totalUsuarios: number
  totalEmpresas: number
  totalEncargos: number
  encargosActivos: number
  totalPapeles: number
  ultimaActividad: string | null
  iaCosto30d: number
}

type Resumen = {
  firmas: number
  firmasActivas30d: number
  firmasNuevas30d: number
  usuarios: number
  usuariosActivos30d: number
  empresas: number
  encargos: number
  encargosNuevos30d: number
  encargosPorEstado: { planificacion: number; ejecucion: number; revision: number; finalizada: number }
  encargosPorServicio: { revisoria_fiscal: number; auditoria_interna: number }
  papeles: number
  iaLlamadas30d: number
  iaCosto30d: number
}

const ESTADOS: { clave: keyof Resumen['encargosPorEstado']; label: string; color: string }[] = [
  { clave: 'planificacion', label: 'Planificación', color: 'bg-sky-500' },
  { clave: 'ejecucion', label: 'Ejecución', color: 'bg-indigo-500' },
  { clave: 'revision', label: 'Revisión', color: 'bg-amber-500' },
  { clave: 'finalizada', label: 'Finalizada', color: 'bg-emerald-500' },
]

const usd = (n: number) => `US$ ${n.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export function SuperadminFirmas() {
  const [modalOpen, setModalOpen] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const queryClient = useQueryClient()

  const { data: firmas = [], isLoading } = useQuery<FirmaRow[]>({
    queryKey: ['superadmin', 'firmas'],
    queryFn: () => api.get<FirmaRow[]>('/superadmin/firmas'),
  })

  const { data: resumen } = useQuery<Resumen>({
    queryKey: ['superadmin', 'resumen'],
    queryFn: () => api.get<Resumen>('/superadmin/resumen'),
  })

  const { data: usuarios, isLoading: cargandoUsuarios } = useQuery<UsuarioMetricas[]>({
    queryKey: ['superadmin', 'firmas', expandedId, 'usuarios'],
    queryFn: () => api.get<UsuarioMetricas[]>(`/superadmin/firmas/${expandedId}/usuarios`),
    enabled: !!expandedId,
  })

  const createMutation = useMutation({
    mutationFn: (body: { firma: object; usuario: object }) =>
      api.post('/superadmin/firmas', body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['superadmin'] })
      setModalOpen(false)
    },
  })

  const agenteMutation = useMutation({
    mutationFn: ({ id, habilitado }: { id: string; habilitado: boolean }) =>
      api.patch(`/superadmin/firmas/${id}/agente`, { habilitado }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['superadmin', 'firmas'] }),
  })

  const columnas = useMemo<ColumnDef<FirmaRow>[]>(() => [
    {
      id: 'expandir',
      header: '',
      enableSorting: false,
      cell: ({ row }) => (
        <button
          onClick={() => setExpandedId((id) => (id === row.original.id ? null : row.original.id))}
          className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100"
          aria-label={`Ver usuarios de ${row.original.nombre}`}
        >
          {expandedId === row.original.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
      ),
    },
    {
      accessorKey: 'nombre',
      header: 'Firma',
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="font-semibold text-gray-900 truncate">{row.original.nombre}</p>
          <p className="text-[11px] text-gray-400">NIT {row.original.nit} · {row.original.ciudad}</p>
        </div>
      ),
    },
    { accessorKey: 'totalUsuarios', header: 'Usuarios', meta: { align: 'right', className: 'tabular-nums' } },
    { accessorKey: 'totalEmpresas', header: 'Clientes', meta: { align: 'right', className: 'tabular-nums' } },
    {
      accessorKey: 'totalEncargos',
      header: 'Encargos',
      meta: { align: 'right', className: 'tabular-nums' },
      cell: ({ row }) => (
        <span>
          {row.original.totalEncargos}
          {row.original.encargosActivos > 0 && (
            <span className="ml-1 text-[11px] text-indigo-600">({row.original.encargosActivos} activos)</span>
          )}
        </span>
      ),
    },
    { accessorKey: 'totalPapeles', header: 'Papeles', meta: { align: 'right', className: 'tabular-nums' } },
    {
      accessorKey: 'iaCosto30d',
      header: 'IA 30 d',
      meta: { align: 'right', className: 'tabular-nums' },
      cell: ({ getValue }) => {
        const v = getValue<number>()
        return v > 0 ? usd(v) : <span className="text-gray-300">—</span>
      },
    },
    {
      id: 'ultimaActividad',
      header: 'Última actividad',
      accessorFn: (f) => f.ultimaActividad ?? '',
      cell: ({ row }) => <Actividad fecha={row.original.ultimaActividad} />,
    },
    {
      accessorKey: 'agenteHabilitado',
      header: 'Agente',
      meta: { align: 'center' },
      cell: ({ row }) => {
        const f = row.original
        return (
          <button
            role="switch"
            aria-checked={f.agenteHabilitado}
            aria-label={`Modo agéntico para ${f.nombre}`}
            onClick={() => agenteMutation.mutate({ id: f.id, habilitado: !f.agenteHabilitado })}
            className={cn(
              'text-[11px] font-medium px-2 py-0.5 rounded-full border transition-colors whitespace-nowrap',
              f.agenteHabilitado
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                : 'bg-gray-50 text-gray-500 border-gray-200 hover:bg-gray-100',
            )}
          >
            {f.agenteHabilitado ? 'Habilitado' : 'Apagado'}
          </button>
        )
      },
    },
    {
      accessorKey: 'createdAt',
      header: 'Alta',
      cell: ({ getValue }) => (
        <span className="text-gray-500">{new Date(getValue<string>()).toLocaleDateString('es-CO')}</span>
      ),
    },
  ], [expandedId, agenteMutation])

  const totalEncargos = resumen?.encargos ?? 0

  return (
    <div className="p-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Firmas registradas</h1>
          <p className="text-sm text-gray-500 mt-1">Uso del sistema por firma auditora</p>
        </div>
        <Button className="gap-2" onClick={() => setModalOpen(true)}>
          <Plus size={15} /> Nueva firma
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Stat icon={Building2} color="text-violet-600 bg-violet-50" label="Firmas"
          value={resumen?.firmas ?? '—'}
          detalle={resumen && `${resumen.firmasActivas30d} con actividad en 30 días`} />
        <Stat icon={Users} color="text-indigo-600 bg-indigo-50" label="Usuarios"
          value={resumen?.usuarios ?? '—'}
          detalle={resumen && `${resumen.usuariosActivos30d} activos en 30 días`} />
        <Stat icon={Briefcase} color="text-sky-600 bg-sky-50" label="Clientes"
          value={resumen?.empresas ?? '—'}
          detalle={resumen && resumen.firmas > 0 && `${(resumen.empresas / resumen.firmas).toFixed(1)} por firma`} />
        <Stat icon={FileText} color="text-emerald-600 bg-emerald-50" label="Encargos"
          value={resumen?.encargos ?? '—'}
          detalle={resumen && `${resumen.encargosNuevos30d} nuevos en 30 días · ${resumen.papeles} papeles`} />
        <Stat icon={Sparkles} color="text-amber-600 bg-amber-50" label="IA (30 días)"
          value={resumen ? usd(resumen.iaCosto30d) : '—'}
          detalle={resumen && `${resumen.iaLlamadas30d} llamadas`} />
      </div>

      {/* Encargos por estado */}
      {resumen && totalEncargos > 0 && (
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-3">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-semibold text-gray-800">Encargos por estado</p>
            <p className="text-xs text-gray-400">
              {resumen.encargosPorServicio.revisoria_fiscal} revisoría fiscal · {resumen.encargosPorServicio.auditoria_interna} auditoría interna
            </p>
          </div>
          <div className="flex h-2.5 rounded-full overflow-hidden bg-gray-100">
            {ESTADOS.map((e) => {
              const n = resumen.encargosPorEstado[e.clave]
              return n > 0 ? (
                <div key={e.clave} className={e.color} style={{ width: `${(n / totalEncargos) * 100}%` }} title={`${e.label}: ${n}`} />
              ) : null
            })}
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            {ESTADOS.map((e) => (
              <span key={e.clave} className="inline-flex items-center gap-1.5 text-xs text-gray-600">
                <span className={cn('h-2 w-2 rounded-full', e.color)} />
                {e.label} <span className="font-semibold tabular-nums text-gray-900">{resumen.encargosPorEstado[e.clave]}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Lista */}
      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
        </div>
      ) : (
        <DataTable
          columns={columnas}
          data={firmas}
          searchPlaceholder="Buscar firma, NIT o ciudad…"
          emptyMessage="No hay firmas registradas aún."
          minWidth={960}
          pageSize={20}
          subRow={(f) =>
            f.id !== expandedId ? null : cargandoUsuarios || !usuarios ? (
              <p className="text-xs text-gray-400 py-1">Cargando usuarios…</p>
            ) : (
              <UsuariosTabla usuarios={usuarios} mostrarFirma={false} />
            )
          }
        />
      )}

      <NuevaFirmaModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSubmit={(data) => createMutation.mutate(data)}
        loading={createMutation.isPending}
        error={createMutation.error instanceof Error ? createMutation.error.message : null}
      />
    </div>
  )
}

function Stat({
  icon: Icon, color, label, value, detalle,
}: {
  icon: typeof Users
  color: string
  label: string
  value: string | number
  detalle?: string | false | null
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5">
      <div className={cn('inline-flex p-2 rounded-lg mb-3', color)}>
        <Icon size={16} />
      </div>
      <p className="text-2xl font-bold text-gray-900 tabular-nums">{value}</p>
      <p className="text-xs text-gray-500 mt-0.5">{label}</p>
      {detalle && <p className="text-[11px] text-gray-400 mt-1">{detalle}</p>}
    </div>
  )
}

function NuevaFirmaModal({
  open, onClose, onSubmit, loading, error,
}: {
  open: boolean
  onClose: () => void
  onSubmit: (data: { firma: object; usuario: object }) => void
  loading: boolean
  error: string | null
}) {
  const [form, setForm] = useState({
    firma: { nombre: '', nit: '', ciudad: '' },
    usuario: { nombre: '', email: '', password: '' },
  })

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    onSubmit(form)
  }

  const setFirma = (k: string, v: string) => setForm((f) => ({ ...f, firma: { ...f.firma, [k]: v } }))
  const setUsuario = (k: string, v: string) => setForm((f) => ({ ...f, usuario: { ...f.usuario, [k]: v } }))

  return (
    <Modal open={open} onClose={onClose} title="Nueva firma auditora" size="lg">
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Firma */}
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Datos de la firma</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Input id="sa-firma-nombre" label="Razón social" placeholder="García & Asociados S.A.S"
                value={form.firma.nombre} onChange={(e) => setFirma('nombre', e.target.value)} />
            </div>
            <Input id="sa-firma-nit" label="NIT" placeholder="900.123.456-7"
              value={form.firma.nit} onChange={(e) => setFirma('nit', e.target.value)} />
            <Input id="sa-firma-ciudad" label="Ciudad" placeholder="Bogotá"
              value={form.firma.ciudad} onChange={(e) => setFirma('ciudad', e.target.value)} />
          </div>
        </div>

        {/* Separador */}
        <div className="border-t border-gray-100" />

        {/* Usuario */}
        <div>
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Socio responsable (primer usuario)</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2">
              <Input id="sa-usuario-nombre" label="Nombre completo" placeholder="Carlos García"
                value={form.usuario.nombre} onChange={(e) => setUsuario('nombre', e.target.value)} />
            </div>
            <Input id="sa-usuario-email" label="Correo electrónico" type="email" placeholder="carlos@garcia.co"
              value={form.usuario.email} onChange={(e) => setUsuario('email', e.target.value)} />
            <Input id="sa-usuario-password" label="Contraseña temporal" type="password" placeholder="Mínimo 8 caracteres"
              value={form.usuario.password} onChange={(e) => setUsuario('password', e.target.value)} />
          </div>
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</p>
        )}

        <div className="flex justify-end gap-3 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={loading}>Crear firma</Button>
        </div>
      </form>
    </Modal>
  )
}
