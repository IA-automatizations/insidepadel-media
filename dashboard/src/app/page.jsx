import { createClient } from './lib/supabase'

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

export default async function OverviewPage() {
  const supabase = createClient()

  // Obtener estadísticas principales
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)

  const [
    { count: tweetsHoy },
    { count: cuentasActivas },
    { count: postsPendientes },
    { data: agentes },
  ] = await Promise.all([
    // Tweets recolectados hoy
    supabase
      .from('tweets')
      .select('*', { count: 'exact', head: true })
      .gte('created_at', hoy.toISOString()),
    // Cuentas activas
    supabase
      .from('twitter_accounts')
      .select('*', { count: 'exact', head: true })
      .eq('is_active', true),
    // Posts pendientes de aprobación
    supabase
      .from('generated_posts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending'),
    // Todos los agentes
    supabase
      .from('agents')
      .select('*')
      .order('display_name', { ascending: true }),
  ])

  const agentesActivos = agentes?.filter((a) => a.is_active)?.length ?? 0

  // Tarjetas de estadísticas
  const stats = [
    { label: 'Tweets Hoy', valor: tweetsHoy ?? 0 },
    { label: 'Cuentas Activas', valor: cuentasActivas ?? 0 },
    { label: 'Posts Pendientes', valor: postsPendientes ?? 0 },
    { label: 'Agentes Activos', valor: agentesActivos },
  ]

  // Obtener últimos logs
  const { data: logs } = await supabase
    .from('agent_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(10)

  return (
    <div className="space-y-6">
      {/* Título de la página */}
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Overview</h1>
        <p className="text-sm text-text-secondary mt-1">
          Resumen general del sistema multi-agente
        </p>
      </div>

      {/* Grid de estadísticas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="bg-card border border-border rounded-lg p-4"
          >
            <p className="text-3xl font-bold font-mono text-accent">
              {stat.valor}
            </p>
            <p className="text-sm text-text-secondary mt-1">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* Grid de agentes */}
      <div>
        <h2 className="text-lg font-semibold text-text-primary mb-4">Agentes</h2>
        {agentes && agentes.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {agentes.map((agente) => {
              const totalRuns = agente.total_runs || 0
              const successRuns = agente.successful_runs || 0
              const ratio = totalRuns > 0
                ? Math.round((successRuns / totalRuns) * 100)
                : 0

              // Color del badge según el estado del último run
              const statusColors = {
                success: 'bg-accent/20 text-accent',
                failed: 'bg-red-500/20 text-red-400',
                running: 'bg-yellow-500/20 text-yellow-400',
              }
              const statusColor = statusColors[agente.last_run_status] || 'bg-text-muted/20 text-text-muted'

              return (
                <div
                  key={agente.id}
                  className="bg-card border border-border rounded-lg p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-text-primary">
                      {agente.display_name || agente.name}
                    </h3>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${statusColor}`}>
                      {agente.last_run_status || 'sin ejecución'}
                    </span>
                  </div>

                  {agente.description && (
                    <p className="text-xs text-text-secondary">{agente.description}</p>
                  )}

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-text-muted">Cron:</span>{' '}
                      <span className="text-text-secondary font-mono">
                        {agente.cron_expression || '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-text-muted">Último run:</span>{' '}
                      <span className="text-text-secondary">
                        {tiempoRelativo(agente.last_run_at)}
                      </span>
                    </div>
                    <div>
                      <span className="text-text-muted">Éxito:</span>{' '}
                      <span className="text-accent font-mono">{ratio}%</span>
                    </div>
                    <div>
                      <span className="text-text-muted">Runs:</span>{' '}
                      <span className="text-text-secondary font-mono">{totalRuns}</span>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="bg-card border border-border rounded-lg p-8 text-center">
            <p className="text-text-muted">No hay agentes configurados.</p>
          </div>
        )}
      </div>

      {/* Últimos logs */}
      <div>
        <h2 className="text-lg font-semibold text-text-primary mb-4">Últimos logs</h2>
        <div className="bg-card border border-border rounded-lg p-4">
          {logs && logs.length > 0 ? (
            <div className="space-y-1 font-mono text-xs">
              {logs.map((log) => {
                const levelColors = {
                  info: 'text-[#888888]',
                  warn: 'text-[#FFD700]',
                  error: 'text-[#FF4444]',
                  debug: 'text-text-muted',
                }
                const color = levelColors[log.level] || 'text-text-secondary'
                const timestamp = new Date(log.created_at).toLocaleTimeString('es-ES')

                return (
                  <div key={log.id} className={color}>
                    <span className="text-text-muted">[{timestamp}]</span>{' '}
                    <span className="uppercase">[{log.level}]</span>{' '}
                    <span className="text-text-secondary">[{log.agent_name}]</span>{' '}
                    {log.message}
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-text-muted text-sm text-center py-4">
              No hay logs recientes.
            </p>
          )}
          {/* Nota sobre Realtime */}
          <p className="text-text-muted text-xs mt-4 border-t border-border pt-3">
            Para logs en tiempo real, visita la sección{' '}
            <a href="/logs" className="text-accent hover:underline">Logs</a>{' '}
            que usa Supabase Realtime.
          </p>
        </div>
      </div>
    </div>
  )
}
