'use client'

import { useEffect, useRef, useState } from 'react'
import { createBrowserClient } from '../lib/supabase'

/**
 * Colores por nivel de log.
 */
const levelColors = {
  info: 'text-[#888888]',
  warn: 'text-[#FFD700]',
  error: 'text-[#FF4444]',
  debug: 'text-[#444444]',
}

/**
 * Niveles disponibles para filtrar.
 */
const niveles = ['all', 'info', 'warn', 'error', 'debug']

export default function LogsPage() {
  const [logs, setLogs] = useState([])
  const [filtroNivel, setFiltroNivel] = useState('all')
  const [filtroAgente, setFiltroAgente] = useState('all')
  const [agentes, setAgentes] = useState([])
  const scrollRef = useRef(null)
  const supabaseRef = useRef(null)

  // Inicializar cliente de Supabase
  useEffect(() => {
    supabaseRef.current = createBrowserClient()
  }, [])

  // Cargar logs iniciales y agentes disponibles
  useEffect(() => {
    if (!supabaseRef.current) return

    const cargarInicial = async () => {
      // Cargar últimos 100 logs
      const { data: logsIniciales } = await supabaseRef.current
        .from('agent_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100)

      if (logsIniciales) {
        // Invertir para mostrar cronológicamente (más antiguo arriba)
        setLogs(logsIniciales.reverse())
      }

      // Obtener lista de agentes únicos
      const { data: agentesData } = await supabaseRef.current
        .from('agents')
        .select('name, display_name')
        .order('display_name', { ascending: true })

      if (agentesData) {
        setAgentes(agentesData)
      }
    }

    cargarInicial()
  }, [])

  // Suscribirse a nuevos logs con Supabase Realtime
  useEffect(() => {
    if (!supabaseRef.current) return

    const canal = supabaseRef.current
      .channel('logs-realtime')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'agent_logs',
        },
        (payload) => {
          setLogs((prev) => [...prev.slice(-499), payload.new])
        }
      )
      .subscribe()

    return () => {
      supabaseRef.current?.removeChannel(canal)
    }
  }, [])

  // Auto-scroll al fondo cuando llegan nuevos logs
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [logs])

  // Filtrar logs
  const logsFiltrados = logs.filter((log) => {
    if (filtroNivel !== 'all' && log.level !== filtroNivel) return false
    if (filtroAgente !== 'all' && log.agent_name !== filtroAgente) return false
    return true
  })

  /**
   * Formatea el timestamp del log.
   */
  function formatearTimestamp(fecha) {
    if (!fecha) return '--:--:--'
    return new Date(fecha).toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Logs</h1>
        <p className="text-sm text-text-secondary mt-1">
          Feed en tiempo real de logs del sistema (Supabase Realtime)
        </p>
      </div>

      {/* Filtros */}
      <div className="flex items-center gap-4 flex-wrap">
        {/* Filtro por nivel */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-muted">Nivel:</span>
          <div className="flex gap-1">
            {niveles.map((nivel) => (
              <button
                key={nivel}
                onClick={() => setFiltroNivel(nivel)}
                className={`
                  text-xs px-2.5 py-1 rounded transition-colors
                  ${filtroNivel === nivel
                    ? 'bg-accent/20 text-accent border border-accent/30'
                    : 'bg-card text-text-muted border border-border hover:text-text-secondary'
                  }
                `}
              >
                {nivel === 'all' ? 'Todos' : nivel.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* Filtro por agente */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-text-muted">Agente:</span>
          <select
            value={filtroAgente}
            onChange={(e) => setFiltroAgente(e.target.value)}
            className="text-xs px-2.5 py-1 rounded bg-card text-text-secondary border border-border focus:outline-none focus:border-accent/30"
          >
            <option value="all">Todos</option>
            {agentes.map((agente) => (
              <option key={agente.name} value={agente.name}>
                {agente.display_name || agente.name}
              </option>
            ))}
          </select>
        </div>

        {/* Contador de logs */}
        <span className="text-xs text-text-muted ml-auto">
          {logsFiltrados.length} logs
        </span>
      </div>

      {/* Terminal de logs */}
      <div className="bg-card border border-border rounded-lg overflow-hidden">
        <div
          ref={scrollRef}
          className="p-4 h-[600px] overflow-y-auto font-mono text-xs leading-relaxed"
        >
          {logsFiltrados.length > 0 ? (
            logsFiltrados.map((log, idx) => {
              const color = levelColors[log.level] || 'text-text-secondary'
              return (
                <div key={log.id || idx} className={`${color} py-0.5`}>
                  <span className="text-text-muted">
                    [{formatearTimestamp(log.created_at)}]
                  </span>{' '}
                  <span className="uppercase font-bold">
                    [{log.level}]
                  </span>{' '}
                  <span className="text-text-secondary">
                    [{log.agent_name}]
                  </span>{' '}
                  {log.message}
                </div>
              )
            })
          ) : (
            <div className="flex items-center justify-center h-full">
              <p className="text-text-muted">Esperando logs...</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
