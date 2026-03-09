import './globals.css'
import Sidebar from './components/Sidebar'
import Timestamp from './components/Timestamp'

export const metadata = {
  title: 'InsidePadel Media',
  description: 'Panel de control del sistema multi-agente',
}

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>
        {/* Sidebar fijo a la izquierda */}
        <Sidebar />

        {/* Contenido principal con offset para el sidebar */}
        <div className="ml-60 min-h-screen">
          {/* Header superior */}
          <header className="sticky top-0 z-40 bg-background/80 backdrop-blur-sm border-b border-border px-6 py-4 flex items-center justify-between">
            <h2 className="text-sm font-medium text-text-secondary">
              InsidePadel Media
            </h2>
            <Timestamp />
          </header>

          {/* Área de contenido */}
          <main className="p-6">
            {children}
          </main>
        </div>
      </body>
    </html>
  )
}
