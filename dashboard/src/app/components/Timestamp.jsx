'use client'

import { useEffect, useState } from 'react'

/**
 * Componente cliente que muestra la fecha/hora actual,
 * actualizada cada segundo.
 */
export default function Timestamp() {
  const [now, setNow] = useState(null)

  useEffect(() => {
    // Establecer la hora inmediatamente al montar
    setNow(new Date())

    const interval = setInterval(() => {
      setNow(new Date())
    }, 1000)

    return () => clearInterval(interval)
  }, [])

  if (!now) return <span className="text-text-muted text-sm font-mono">--:--:--</span>

  const formatted = now.toLocaleString('es-ES', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })

  return (
    <span className="text-text-muted text-sm font-mono">
      {formatted}
    </span>
  )
}
