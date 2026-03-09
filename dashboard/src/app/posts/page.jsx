import { createClient } from '../lib/supabase'

/**
 * Colores y etiquetas para cada estado de post.
 */
const statusConfig = {
  pending: { label: 'Pendiente', color: 'bg-[#FFD700]/20 text-[#FFD700]' },
  approved: { label: 'Aprobado', color: 'bg-[#00FF87]/20 text-[#00FF87]' },
  rejected: { label: 'Rechazado', color: 'bg-[#FF4444]/20 text-[#FF4444]' },
  modified: { label: 'Modificado', color: 'bg-[#4488FF]/20 text-[#4488FF]' },
  published: { label: 'Publicado', color: 'bg-[#00FF87]/20 text-[#00FF87]' },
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
  })
}

/**
 * Trunca un texto a un máximo de caracteres.
 */
function truncar(texto, max = 120) {
  if (!texto) return '—'
  return texto.length > max ? texto.slice(0, max) + '...' : texto
}

export default async function PostsPage() {
  const supabase = createClient()

  // Obtener posts generados, ordenados por fecha de creación
  const { data: posts } = await supabase
    .from('generated_posts')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50)

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Posts</h1>
        <p className="text-sm text-text-secondary mt-1">
          Posts generados por el agente de contenido
        </p>
      </div>

      {/* Lista de posts */}
      {posts && posts.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {posts.map((post) => {
            const config = statusConfig[post.status] || statusConfig.pending

            return (
              <div
                key={post.id}
                className="bg-card border border-border rounded-lg p-4 space-y-3"
              >
                {/* Cabecera: tema + badge de estado */}
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-semibold text-text-primary text-sm leading-tight">
                    {post.topic_summary || 'Sin tema'}
                  </h3>
                  <span className={`text-xs px-2 py-0.5 rounded-full whitespace-nowrap ${config.color}`}>
                    {config.label}
                  </span>
                </div>

                {/* Texto de Twitter en bloque de cita */}
                {post.twitter_text && (
                  <blockquote className="border-l-2 border-accent/30 pl-3 text-sm text-text-secondary italic">
                    {post.twitter_text}
                  </blockquote>
                )}

                {/* Caption de Instagram (truncado) */}
                {post.instagram_caption && (
                  <div>
                    <span className="text-xs text-text-muted">Instagram:</span>
                    <p className="text-xs text-text-secondary mt-0.5">
                      {truncar(post.instagram_caption, 150)}
                    </p>
                  </div>
                )}

                {/* Pie: fecha + acciones */}
                <div className="flex items-center justify-between border-t border-border pt-3">
                  <span className="text-xs text-text-muted">
                    {formatearFecha(post.created_at)}
                  </span>

                  <div className="flex items-center gap-2">
                    {/* Botones placeholder para posts pendientes */}
                    {post.status === 'pending' && (
                      <>
                        <button
                          className="text-xs px-3 py-1 rounded bg-accent/10 text-accent border border-accent/20 cursor-not-allowed opacity-60"
                          disabled
                          title="Requiere componente cliente"
                        >
                          Aprobar
                        </button>
                        <button
                          className="text-xs px-3 py-1 rounded bg-red-500/10 text-red-400 border border-red-500/20 cursor-not-allowed opacity-60"
                          disabled
                          title="Requiere componente cliente"
                        >
                          Rechazar
                        </button>
                      </>
                    )}

                    {/* Link al tweet publicado */}
                    {post.status === 'published' && post.tweet_url && (
                      <a
                        href={post.tweet_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-accent hover:underline"
                      >
                        Ver tweet
                      </a>
                    )}

                    {/* Métricas de publicación */}
                    {post.status === 'published' && post.engagement_score != null && (
                      <span className="text-xs text-text-muted">
                        Engagement:{' '}
                        <span className="text-accent font-mono">
                          {post.engagement_score.toFixed(1)}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg p-12 text-center">
          <p className="text-text-muted text-lg">
            No hay posts generados.
          </p>
        </div>
      )}
    </div>
  )
}
