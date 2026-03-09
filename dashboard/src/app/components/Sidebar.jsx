'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/**
 * Enlaces de navegación del sidebar.
 * Cada uno con su ruta y etiqueta en español.
 */
const navLinks = [
  { href: '/', label: 'Overview' },
  { href: '/accounts', label: 'Cuentas' },
  { href: '/tweets', label: 'Tweets' },
  { href: '/posts', label: 'Posts' },
  { href: '/agents', label: 'Agentes' },
  { href: '/logs', label: 'Logs' },
]

export default function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="fixed left-0 top-0 h-screen w-60 bg-card border-r border-border flex flex-col z-50">
      {/* Logo / Título */}
      <div className="p-6 border-b border-border">
        <h1 className="text-lg font-bold text-text-primary tracking-tight">
          InsidePadel
          <span className="text-accent ml-1">Media</span>
        </h1>
        <p className="text-xs text-text-muted mt-1">Panel de control</p>
      </div>

      {/* Navegación */}
      <nav className="flex-1 py-4">
        {navLinks.map((link) => {
          const isActive = pathname === link.href
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`
                block px-6 py-2.5 text-sm transition-colors
                ${isActive
                  ? 'text-accent bg-accent/5 border-r-2 border-accent'
                  : 'text-text-secondary hover:text-text-primary hover:bg-white/[0.02]'
                }
              `}
            >
              {link.label}
            </Link>
          )
        })}
      </nav>

      {/* Pie del sidebar */}
      <div className="p-4 border-t border-border">
        <p className="text-xs text-text-muted">Sistema multi-agente</p>
      </div>
    </aside>
  )
}
