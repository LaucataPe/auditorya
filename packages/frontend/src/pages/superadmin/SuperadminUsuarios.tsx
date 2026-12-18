import { useQuery } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { UsuariosTabla, type UsuarioMetricas } from '../../components/superadmin/UsuariosTabla'

export function SuperadminUsuarios() {
  const { data: usuarios = [], isLoading } = useQuery<UsuarioMetricas[]>({
    queryKey: ['superadmin', 'usuarios'],
    queryFn: () => api.get<UsuarioMetricas[]>('/superadmin/usuarios'),
  })

  const firmas = new Set(usuarios.map((u) => u.firmaId)).size

  return (
    <div className="p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Usuarios del sistema</h1>
        <p className="text-sm text-gray-500 mt-1">
          {usuarios.length} usuarios en {firmas} firmas · clientes y encargos cuentan donde el usuario es el socio responsable
        </p>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-12">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-indigo-600 border-t-transparent" />
        </div>
      ) : (
        <UsuariosTabla usuarios={usuarios} searchPlaceholder="Buscar usuario, correo o firma…" />
      )}
    </div>
  )
}
