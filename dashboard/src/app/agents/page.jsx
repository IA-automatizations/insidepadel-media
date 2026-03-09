import { createClient } from '../lib/supabase'

/**
 * Calcula el tiempo relativo en español.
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

/**
 * Formatea una fecha a formato legible en español.
 */
function formatearFecha(fecha) {
  if (!fecha) return '—'
  return new Date(fecha).toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

/**
 * Formatea milisegundos a formato legible.
 */
function formatearDuracion(ms) {
  if (!ms) return '—'
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

/**
 * Colores del badge de estado de ejecución.
 */
const statusColors = {
  success: 'bg-[#00FF87]/20 text-[#00FF87]',
  failed: 'bg-[#FF4444]/20 text-[#FF4444]',
  running: 'bg-[#FFD700]/20 text-[#FFD700]',
}

export default async function AgentsPage() {
  const supabase = createClient()

  // Obtener todos los agentes
  const { data: agentes } = await supabase
    .from('agents')
    .select('*')
    .order('display_name', { ascending: true })

  // Obtener las últimas 10 ejecuciones por agente
  const { data: todasLasEjecuciones } = await supabase
    .from('agent_runs')
    .select('*')
    .order('started_at', { ascending: false })
    .limit(200)

  // Agrupar ejecuciones por agente
  const ejecucionesPorAgente = {}
  if (todasLasEjecuciones) {
    for (const run of todasLasEjecuciones) {
      const key = run.agent_id || run.agent_name
      if (!ejecucionesPorAgente[key]) {
        ejecucionesPorAgente[key] = []
      }
      // Máximo 10 por agente
      if (ejecucionesPorAgente[key].length < 10) {
        ejecucionesPorAgente[key].push(run)
      }
    }
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Agentes</h1>
        <p className="text-sm text-text-secondary mt-1">
          Gestión y monitoreo de agentes del sistema
        </p>
      </div>

      {/* Cards de agentes */}
      {agentes && agentes.length > 0 ? (
        <div className="space-y-6">
          {agentes.map((agente) => {
            const totalRuns = agente.total_runs || 0
            const successRuns = agente.successful_runs || 0
            const failedRuns = agente.failed_runs || 0
            const ratio = totalRuns > 0
              ? Math.round((successRuns / totalRuns) * 100)
              : 0

            const statusColor = statusColors[agente.last_run_status] || 'bg-text-muted/20 text-text-muted'

            // Ejecuciones de este agente
            const runs = ejecucionesPorAgente[agente.id] || ejecucionesPorAgente[agente.name] || []

            return (
              <div
                key={agente.id}
                className="bg-card border border-border rounded-lg p-4 space-y-4"
              >
                {/* Cabecera del agente */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {/* Indicador de activo */}
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        agente.is_active ? 'bg-accent' : 'bg-red-500'
                      }`}
                      title={agente.is_active ? 'Activo' : 'Inactivo'}
                    />
                    <div>
                      <h3 className="font-semibold text-text-primary">
                        {agente.display_name || agente.name}
                      </h3>
                      {agente.description && (
                        <p className="text-xs text-text-secondary mt-0.5">
                          {agente.description}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full ${statusColor}`}>
                      {agente.last_run_status || 'sin ejecución'}
                    </span>
                    {/* Botón placeholder "Ejecutar ahora" */}
                    <button
                      className="text-xs px-3 py-1 rounded bg-accent/10 text-accent border border-accent/20 cursor-not-allowed opacity-60"
                      disabled
                      title="Requiere componente cliente y API endpoint"
                    >
                      Ejecutar ahora
                    </button>
                  </div>
                </div>

                {/* Grid de métricas */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-4 text-xs">
                  <div>
                    <span className="text-text-muted block">Cron</span>
                    <span className="text-text-secondary font-mono">
                      {agente.cron_expression || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Próximo run</span>
                    <span className="text-text-secondary">
                      {tiempoRelativo(agente.next_run_at)}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Último run</span>
                    <span className="text-text-secondary">
                      {tiempoRelativo(agente.last_run_at)}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Total runs</span>
                    <span className="text-text-secondary font-mono">{totalRuns}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Exitosos</span>
                    <span className="text-accent font-mono">{successRuns}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Fallidos</span>
                    <span className={`font-mono ${failedRuns > 0 ? 'text-[#FF4444]' : 'text-text-muted'}`}>
                      {failedRuns}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted block">Duración prom.</span>
                    <span className="text-text-secondary font-mono">
                      {formatearDuracion(agente.avg_duration_ms)}
                    </span>
                  </div>
                </div>

                {/* Barra de ratio de éxito */}
                <div>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="text-text-muted">Ratio de éxito</span>
                    <span className="text-accent font-mono font-bold">{ratio}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-border rounded-full overflow-hidden">
                    <div
                      className="h-full bg-accent rounded-full transition-all"
                      style={{ width: `${ratio}%` }}
                    />
                  </div>
                </div>

                {/* Últimas 10 ejecuciones */}
                {runs.length > 0 && (
                  <div>
                    <h4 className="text-xs text-text-muted mb-2">Últimas ejecuciones</h4>
                    <div className="space-y-1">
                      {runs.map((run) => {
                        const runStatusColor = statusColors[run.status] || 'text-text-muted'
                        return (
                          <div
                            key={run.id}
                            className="flex items-center justify-between text-xs font-mono py-1 border-b border-border/50 last:border-0"
                          >
                            <div className="flex items-center gap-2">
                              <span className={`w-1.5 h-1.5 rounded-full ${
                                run.status === 'success' ? 'bg-accent' :
                                run.status === 'failed' ? 'bg-[#FF4444]' :
                                'bg-[#FFD700]'
                              }`} />
                              <span className="text-text-muted">
                                {formatearFecha(run.started_at)}
                              </span>
                            </div>
                            <div className="flex items-center gap-4">
                              <span className="text-text-secondary">
                                {formatearDuracion(run.duration_ms)}
                              </span>
                              <span className={
                                run.status === 'success' ? 'text-accent' :
                                run.status === 'failed' ? 'text-[#FF4444]' :
                                'text-[#FFD700]'
                              }>
                                {run.status}
                              </span>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {runs.length === 0 && (
                  <p className="text-xs text-text-muted">
                    Sin ejecuciones registradas.
                  </p>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg p-12 text-center">
          <p className="text-text-muted text-lg">
            No hay agentes configurados.
          </p>
        </div>
      )}
    </div>
  )
}
