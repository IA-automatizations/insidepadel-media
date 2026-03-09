import { createClient } from '../lib/supabase'

/**
 * Calcula el tiempo relativo en español desde una fecha dada.
 */
function tiempoRelativo(fecha) {
  if (!fecha) return 'Nunca'
  const ahora = new Date()
  const diff = ahora - new Date(fecha)
  const minutos = Math.floor(diff / 60000)
  const horas = Math.floor(diff / 3600000)
  const dias = Math.floor(diff / 86400000)

  if (minutos < 1) return 'Justo ahora'
  if (minutos < 60) return `hace ${minutos}m`
  if (horas < 24) return `hace ${horas}h`
  return `hace ${dias}d`
}

export default async function AccountsPage() {
  const supabase = createClient()

  // Obtener todas las cuentas de Twitter monitoreadas
  const { data: cuentas, error } = await supabase
    .from('twitter_accounts')
    .select('*')
    .order('username', { ascending: true })

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Cuentas</h1>
          <p className="text-sm text-text-secondary mt-1">
            Cuentas de Twitter monitoreadas por el scraper
          </p>
        </div>
        {/* Botón placeholder para agregar cuenta */}
        <button
          className="px-4 py-2 bg-accent/10 text-accent text-sm rounded-lg border border-accent/20 hover:bg-accent/20 transition-colors cursor-not-allowed opacity-60"
          disabled
          title="Funcionalidad pendiente: requiere componente cliente"
        >
          + Agregar cuenta
        </button>
      </div>

      {/* Tabla de cuentas */}
      {cuentas && cuentas.length > 0 ? (
        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-text-muted text-xs uppercase tracking-wider">
                  <th className="text-left px-4 py-3 font-medium">Usuario</th>
                  <th className="text-left px-4 py-3 font-medium">Nombre</th>
                  <th className="text-left px-4 py-3 font-medium">Categoría</th>
                  <th className="text-left px-4 py-3 font-medium">Prioridad</th>
                  <th className="text-center px-4 py-3 font-medium">Activa</th>
                  <th className="text-left px-4 py-3 font-medium">Último Scraping</th>
                  <th className="text-right px-4 py-3 font-medium">Tweets</th>
                  <th className="text-right px-4 py-3 font-medium">Errores</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {cuentas.map((cuenta) => (
                  <tr
                    key={cuenta.id}
                    className="hover:bg-white/[0.02] transition-colors"
                  >
                    {/* Usuario */}
                    <td className="px-4 py-3">
                      <span className="text-text-primary font-medium">
                        @{cuenta.username}
                      </span>
                    </td>

                    {/* Nombre */}
                    <td className="px-4 py-3 text-text-secondary">
                      {cuenta.display_name || '—'}
                    </td>

                    {/* Categoría */}
                    <td className="px-4 py-3">
                      <span className="text-xs px-2 py-0.5 rounded-full bg-white/5 text-text-secondary">
                        {cuenta.category || '—'}
                      </span>
                    </td>

                    {/* Prioridad */}
                    <td className="px-4 py-3 text-text-secondary font-mono">
                      {cuenta.priority ?? '—'}
                    </td>

                    {/* Activa (punto verde/rojo) */}
                    <td className="px-4 py-3 text-center">
                      <span
                        className={`inline-block w-2.5 h-2.5 rounded-full ${
                          cuenta.is_active ? 'bg-accent' : 'bg-red-500'
                        }`}
                        title={cuenta.is_active ? 'Activa' : 'Inactiva'}
                      />
                    </td>

                    {/* Último Scraping */}
                    <td className="px-4 py-3 text-text-secondary text-xs">
                      {tiempoRelativo(cuenta.last_scraped_at)}
                    </td>

                    {/* Tweets (conteo) */}
                    <td className="px-4 py-3 text-right text-text-secondary font-mono">
                      {cuenta.tweet_count ?? 0}
                    </td>

                    {/* Errores */}
                    <td className="px-4 py-3 text-right">
                      <span
                        className={`font-mono ${
                          (cuenta.error_count || 0) > 0 ? 'text-red-400' : 'text-text-muted'
                        }`}
                        title={cuenta.last_error || 'Sin errores'}
                      >
                        {cuenta.error_count ?? 0}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg p-12 text-center">
          <p className="text-text-muted text-lg mb-2">
            No hay cuentas monitoreadas.
          </p>
          <p className="text-text-muted text-sm">
            Agrega una cuenta para comenzar.
          </p>
        </div>
      )}
    </div>
  )
}
