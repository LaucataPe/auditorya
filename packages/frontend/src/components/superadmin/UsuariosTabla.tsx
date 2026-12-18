import { useMemo } from 'react'
import type { ColumnDef } from '@tanstack/react-table'
import { DataTable } from '../ui/DataTable'
import { haceCuanto } from '../../lib/fechas'
import { cn } from '../../lib/cn'

/** Fila de GET /superadmin/usuarios (y /superadmin/firmas/:id/usuarios). */
export type UsuarioMetricas = {
  id: string
  firmaId: string
  firmaNombre: string
  nombre: string
  email: string
  rol: string
  createdAt: string
  encargosComoSocio: number
  encargosActivos: number
  clientes: number
  papelesAsignados: number
  acciones30d: number
  ultimaActividad: string | null
}

export const ROL_BADGE: Record<string, string> = {
  socio: 'bg-indigo-50 text-indigo-700',
  gerente: 'bg-violet-50 text-violet-700',
  senior: 'bg-amber-50 text-amber-700',
  asistente: 'bg-gray-100 text-gray-600',
}

/** Fecha de la última acción registrada en la pista de auditoría (no es el último login). */
export function Actividad({ fecha }: { fecha: string | null }) {
  if (!fecha) return <span className="text-gray-300">Sin actividad</span>
  const dias = (Date.now() - new Date(fecha).getTime()) / 86_400_000
  return (
    <span
      className={cn('whitespace-nowrap', dias > 30 ? 'text-gray-400' : 'text-gray-700')}
      title={new Date(fecha).toLocaleString('es-CO')}
    >
      {haceCuanto(fecha)}
    </span>
  )
}

const num = { align: 'right' as const, className: 'tabular-nums' }

export function UsuariosTabla({
  usuarios,
  mostrarFirma = true,
  searchPlaceholder,
  pageSize = 50,
}: {
  usuarios: UsuarioMetricas[]
  mostrarFirma?: boolean
  searchPlaceholder?: string
  pageSize?: number
}) {
  const columnas = useMemo<ColumnDef<UsuarioMetricas>[]>(() => {
    const cols: ColumnDef<UsuarioMetricas>[] = [
      {
        accessorKey: 'nombre',
        header: 'Usuario',
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="font-medium text-gray-900 truncate">{row.original.nombre}</p>
            <p className="text-[11px] text-gray-400 truncate">{row.original.email}</p>
          </div>
        ),
      },
    ]
    if (mostrarFirma) cols.push({ accessorKey: 'firmaNombre', header: 'Firma' })
    cols.push(
      {
        accessorKey: 'rol',
        header: 'Rol',
        cell: ({ getValue }) => {
          const rol = getValue<string>()
          return (
            <span className={cn('text-[11px] font-medium px-2 py-0.5 rounded-full capitalize', ROL_BADGE[rol] ?? 'bg-gray-100 text-gray-600')}>
              {rol}
            </span>
          )
        },
      },
      { accessorKey: 'clientes', header: 'Clientes', meta: num },
      {
        accessorKey: 'encargosComoSocio',
        header: 'Encargos (socio)',
        meta: num,
        cell: ({ row }) => (
          <span>
            {row.original.encargosComoSocio}
            {row.original.encargosActivos > 0 && (
              <span className="ml-1 text-[11px] text-indigo-600">({row.original.encargosActivos} activos)</span>
            )}
          </span>
        ),
      },
      { accessorKey: 'papelesAsignados', header: 'Papeles asignados', meta: num },
      { accessorKey: 'acciones30d', header: 'Acciones 30 d', meta: num },
      {
        id: 'ultimaActividad',
        header: 'Última actividad',
        accessorFn: (u) => u.ultimaActividad ?? '',
        cell: ({ row }) => <Actividad fecha={row.original.ultimaActividad} />,
      },
      {
        accessorKey: 'createdAt',
        header: 'Alta',
        cell: ({ getValue }) => (
          <span className="text-gray-500">{new Date(getValue<string>()).toLocaleDateString('es-CO')}</span>
        ),
      },
    )
    return cols
  }, [mostrarFirma])

  return (
    <DataTable
      columns={columnas}
      data={usuarios}
      searchPlaceholder={searchPlaceholder}
      emptyMessage="Sin usuarios."
      pageSize={pageSize}
      minWidth={mostrarFirma ? 1000 : 860}
    />
  )
}
