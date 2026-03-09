import { createClient } from '../lib/supabase'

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

export default async function TweetsPage() {
  const supabase = createClient()

  // Obtener tweets de las últimas 24 horas
  const hace24h = new Date()
  hace24h.setHours(hace24h.getHours() - 24)

  const { data: tweets } = await supabase
    .from('tweets')
    .select('*')
    .gte('created_at', hace24h.toISOString())
    .order('created_at', { ascending: false })
    .limit(100)

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Tweets</h1>
        <p className="text-sm text-text-secondary mt-1">
          Tweets recolectados en las últimas 24 horas
        </p>
      </div>

      {/* Lista de tweets */}
      {tweets && tweets.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {tweets.map((tweet) => (
            <div
              key={tweet.id}
              className="bg-card border border-border rounded-lg p-4 space-y-3"
            >
              {/* Cabecera del tweet */}
              <div className="flex items-center justify-between">
                <span className="font-bold text-text-primary text-sm">
                  @{tweet.username}
                </span>
                <div className="flex items-center gap-2">
                  {/* Badge de analizado */}
                  {tweet.is_analyzed && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-accent/10 text-accent">
                      Analizado
                    </span>
                  )}
                  <span className="text-xs text-text-muted">
                    {formatearFecha(tweet.tweeted_at || tweet.created_at)}
                  </span>
                </div>
              </div>

              {/* Texto del tweet */}
              <p className="text-sm text-text-secondary leading-relaxed">
                {tweet.text}
              </p>

              {/* Métricas */}
              <div className="flex items-center justify-between border-t border-border pt-3">
                <div className="flex items-center gap-4 text-xs text-text-muted">
                  <span>
                    Likes:{' '}
                    <span className="text-text-secondary font-mono">
                      {tweet.likes_count ?? 0}
                    </span>
                  </span>
                  <span>
                    RT:{' '}
                    <span className="text-text-secondary font-mono">
                      {tweet.retweets_count ?? 0}
                    </span>
                  </span>
                  <span>
                    Replies:{' '}
                    <span className="text-text-secondary font-mono">
                      {tweet.replies_count ?? 0}
                    </span>
                  </span>
                </div>

                {/* Engagement score */}
                <div className="text-right">
                  <span className="text-xs text-text-muted">Engagement: </span>
                  <span className="text-accent font-mono font-bold text-sm">
                    {tweet.engagement_score != null
                      ? tweet.engagement_score.toFixed(1)
                      : '—'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-card border border-border rounded-lg p-12 text-center">
          <p className="text-text-muted text-lg">
            No hay tweets recolectados aún.
          </p>
        </div>
      )}
    </div>
  )
}
