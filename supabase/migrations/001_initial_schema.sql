-- ============================================================================
-- InsidePadel Media - Esquema inicial de base de datos
-- Migración: 001_initial_schema.sql
-- Descripción: Crea todas las tablas, índices, triggers y políticas RLS
-- ============================================================================

-- ============================================================================
-- Función auxiliar para actualizar updated_at automáticamente
-- ============================================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- Tabla: accounts
-- Descripción: Cuentas de Twitter/X que se monitorean para recolectar tweets
-- ============================================================================
CREATE TABLE accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT UNIQUE NOT NULL,                          -- Nombre de usuario en Twitter/X (sin @)
  display_name TEXT,                                     -- Nombre visible de la cuenta
  description TEXT,                                      -- Descripción/bio de la cuenta
  category TEXT,                                         -- Categoría: jugador, periodista, marca, etc.
  priority INT DEFAULT 5 CHECK (priority >= 1 AND priority <= 10), -- Prioridad de scraping (1=baja, 10=alta)
  is_active BOOLEAN DEFAULT TRUE,                        -- Si la cuenta está activa para monitoreo
  last_scraped_at TIMESTAMPTZ,                           -- Última vez que se recolectaron tweets
  last_tweet_at TIMESTAMPTZ,                             -- Fecha del último tweet encontrado
  total_tweets_collected INT DEFAULT 0,                  -- Total de tweets recolectados históricamente
  error_count INT DEFAULT 0,                             -- Contador de errores consecutivos
  last_error TEXT,                                       -- Último mensaje de error
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- Tabla: analysis_runs
-- Descripción: Cada ejecución del agente analista que agrupa tweets por temas
-- ============================================================================
CREATE TABLE analysis_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_date DATE NOT NULL,                                -- Fecha del análisis
  tweets_analyzed INT DEFAULT 0,                         -- Cantidad de tweets analizados
  accounts_scraped INT DEFAULT 0,                        -- Cantidad de cuentas procesadas
  main_topic_title TEXT,                                 -- Título del tema principal detectado
  main_topic_angle TEXT,                                 -- Ángulo editorial sugerido
  main_topic_score NUMERIC(3,1),                         -- Puntuación de relevancia del tema (0.0-10.0)
  main_topic_key_facts JSONB,                            -- Hechos clave del tema principal
  main_topic_source_accounts JSONB,                      -- Cuentas fuente del tema principal
  suggested_tone TEXT,                                   -- Tono sugerido para el contenido
  editorial_note TEXT,                                   -- Nota editorial adicional
  secondary_topics JSONB,                                -- Temas secundarios detectados
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')), -- Estado del análisis
  error TEXT,                                            -- Mensaje de error si falló
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- Tabla: tweets
-- Descripción: Tweets recolectados de las cuentas monitoreadas
-- ============================================================================
CREATE TABLE tweets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tweet_id TEXT UNIQUE NOT NULL,                         -- ID original del tweet en Twitter/X
  account_id UUID REFERENCES accounts(id),               -- Cuenta de origen
  username TEXT NOT NULL,                                 -- Username del autor (desnormalizado para consultas rápidas)
  text TEXT NOT NULL,                                    -- Contenido del tweet
  tweet_url TEXT,                                        -- URL completa del tweet
  type TEXT CHECK (type IN ('original', 'quote', 'reply')), -- Tipo de tweet
  likes INT DEFAULT 0,                                  -- Cantidad de likes
  retweets INT DEFAULT 0,                               -- Cantidad de retweets
  replies INT DEFAULT 0,                                 -- Cantidad de respuestas
  views INT DEFAULT 0,                                   -- Cantidad de visualizaciones
  engagement_score INT GENERATED ALWAYS AS (likes + retweets * 3 + replies) STORED, -- Puntuación de engagement calculada
  tweeted_at TIMESTAMPTZ,                                -- Fecha/hora de publicación del tweet
  scraped_at TIMESTAMPTZ DEFAULT NOW(),                  -- Fecha/hora de recolección
  is_analyzed BOOLEAN DEFAULT FALSE,                     -- Si ya fue procesado por el analista
  analysis_run_id UUID REFERENCES analysis_runs(id)      -- Ejecución de análisis donde se procesó (nullable)
);

-- ============================================================================
-- Tabla: posts
-- Descripción: Contenido generado por el escritor para publicar en redes
-- ============================================================================
CREATE TABLE posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  analysis_run_id UUID REFERENCES analysis_runs(id),     -- Análisis que originó este post
  topic_summary TEXT,                                    -- Resumen del tema

  -- Contenido para Twitter/X
  twitter_text TEXT,                                     -- Texto del tweet principal
  twitter_is_thread BOOLEAN DEFAULT FALSE,               -- Si es un hilo de tweets
  twitter_thread JSONB,                                  -- Array de tweets del hilo
  twitter_hashtags JSONB,                                -- Hashtags sugeridos para Twitter

  -- Contenido para Instagram
  instagram_caption TEXT,                                -- Texto del caption de Instagram
  instagram_hashtags TEXT,                               -- Hashtags para Instagram
  instagram_image_suggestion TEXT,                       -- Sugerencia de imagen para el post

  -- Flujo de aprobación
  approval_status TEXT DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected', 'modified')),
  approved_at TIMESTAMPTZ,                               -- Fecha de aprobación
  user_modification TEXT,                                -- Modificaciones del usuario

  -- Métricas de publicación en Twitter
  twitter_published_at TIMESTAMPTZ,                      -- Fecha de publicación en Twitter
  twitter_post_url TEXT,                                 -- URL del tweet publicado
  twitter_likes INT DEFAULT 0,                           -- Likes del tweet publicado
  twitter_retweets INT DEFAULT 0,                        -- Retweets del tweet publicado
  twitter_impressions INT DEFAULT 0,                     -- Impresiones del tweet publicado

  -- Métricas de publicación en Instagram
  instagram_published_at TIMESTAMPTZ,                    -- Fecha de publicación en Instagram
  instagram_post_url TEXT,                               -- URL del post de Instagram

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- Tabla: scheduled_posts
-- Descripción: Posts programados para publicación automática
-- ============================================================================
CREATE TABLE scheduled_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES posts(id),                     -- Post a publicar
  platform TEXT CHECK (platform IN ('twitter', 'instagram')), -- Plataforma de destino
  scheduled_for TIMESTAMPTZ NOT NULL,                    -- Fecha/hora programada para publicación
  status TEXT DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'published', 'failed', 'cancelled')), -- Estado de la publicación
  published_at TIMESTAMPTZ,                              -- Fecha/hora real de publicación
  error TEXT,                                            -- Mensaje de error si falló
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- Tabla: agents
-- Descripción: Registro de agentes del sistema y su configuración
-- ============================================================================
CREATE TABLE agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,                             -- Identificador interno del agente
  display_name TEXT NOT NULL,                            -- Nombre visible del agente
  description TEXT,                                      -- Descripción de la función del agente
  is_active BOOLEAN DEFAULT TRUE,                        -- Si el agente está habilitado
  cron_expression TEXT,                                  -- Expresión cron para ejecución programada (null = manual)
  next_run_at TIMESTAMPTZ,                               -- Próxima ejecución programada
  last_run_at TIMESTAMPTZ,                               -- Última ejecución
  last_run_status TEXT,                                  -- Estado de la última ejecución
  total_runs INT DEFAULT 0,                              -- Total de ejecuciones
  successful_runs INT DEFAULT 0,                         -- Ejecuciones exitosas
  failed_runs INT DEFAULT 0,                             -- Ejecuciones fallidas
  avg_duration_ms INT DEFAULT 0,                         -- Duración promedio en milisegundos
  config JSONB DEFAULT '{}',                             -- Configuración personalizada del agente
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- Tabla: agent_runs
-- Descripción: Historial de ejecuciones de cada agente
-- ============================================================================
CREATE TABLE agent_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID REFERENCES agents(id),                   -- Agente que ejecutó
  agent_name TEXT NOT NULL,                              -- Nombre del agente (desnormalizado)
  status TEXT DEFAULT 'running' CHECK (status IN ('running', 'success', 'failed')), -- Estado de la ejecución
  started_at TIMESTAMPTZ DEFAULT NOW(),                  -- Inicio de la ejecución
  finished_at TIMESTAMPTZ,                               -- Fin de la ejecución
  duration_ms INT,                                       -- Duración en milisegundos
  input_summary TEXT,                                    -- Resumen de los datos de entrada
  output_summary TEXT,                                   -- Resumen de los resultados
  error TEXT,                                            -- Mensaje de error si falló
  metadata JSONB DEFAULT '{}'                            -- Metadatos adicionales
);

-- ============================================================================
-- Tabla: logs
-- Descripción: Registro centralizado de logs de todos los agentes
-- ============================================================================
CREATE TABLE logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_run_id UUID REFERENCES agent_runs(id),           -- Ejecución asociada (nullable para logs del sistema)
  agent_name TEXT,                                       -- Nombre del agente que generó el log
  level TEXT DEFAULT 'info' CHECK (level IN ('info', 'warn', 'error', 'debug')), -- Nivel de severidad
  message TEXT NOT NULL,                                 -- Mensaje del log
  metadata JSONB DEFAULT '{}',                           -- Datos adicionales estructurados
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================================
-- Índices para optimización de consultas
-- ============================================================================

-- Tweets: búsqueda por cuenta, ordenamiento por fecha y engagement
CREATE INDEX idx_tweets_account_id ON tweets(account_id);
CREATE INDEX idx_tweets_tweeted_at ON tweets(tweeted_at);
CREATE INDEX idx_tweets_engagement_score ON tweets(engagement_score);

-- Logs: consulta por fecha y por agente
CREATE INDEX idx_logs_created_at ON logs(created_at);
CREATE INDEX idx_logs_agent_name ON logs(agent_name);

-- Agent runs: historial por agente
CREATE INDEX idx_agent_runs_agent_id ON agent_runs(agent_id);

-- Posts: filtrado por estado de aprobación
CREATE INDEX idx_posts_approval_status ON posts(approval_status);

-- Scheduled posts: búsqueda por fecha programada
CREATE INDEX idx_scheduled_posts_scheduled_for ON scheduled_posts(scheduled_for);

-- ============================================================================
-- Triggers para actualizar updated_at automáticamente
-- ============================================================================

CREATE TRIGGER trigger_accounts_updated_at
  BEFORE UPDATE ON accounts
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trigger_posts_updated_at
  BEFORE UPDATE ON posts
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER trigger_agents_updated_at
  BEFORE UPDATE ON agents
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- ============================================================================
-- Datos iniciales: Agentes del sistema
-- ============================================================================

INSERT INTO agents (name, display_name, description, cron_expression) VALUES
  ('orchestrator', 'Orquestador', 'Coordina el flujo completo del sistema', NULL),
  ('scraper', 'Scraper de Twitter', 'Recolecta tweets de cuentas monitoreadas', '0 */4 * * *'),
  ('analyst', 'Analista de Contenido', 'Agrupa y analiza tweets por temas', NULL),
  ('writer', 'Escritor de Contenido', 'Genera posts para Twitter e Instagram', NULL),
  ('publisher', 'Publicador', 'Publica contenido aprobado en redes sociales', NULL);

-- ============================================================================
-- Supabase Realtime: habilitar en tablas clave
-- ============================================================================

ALTER PUBLICATION supabase_realtime ADD TABLE logs;
ALTER PUBLICATION supabase_realtime ADD TABLE agent_runs;
ALTER PUBLICATION supabase_realtime ADD TABLE posts;
ALTER PUBLICATION supabase_realtime ADD TABLE scheduled_posts;

-- ============================================================================
-- Row Level Security (RLS)
-- Se habilita RLS en todas las tablas con políticas permisivas para service_role
-- ============================================================================

-- Habilitar RLS en todas las tablas
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE tweets ENABLE ROW LEVEL SECURITY;
ALTER TABLE analysis_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE logs ENABLE ROW LEVEL SECURITY;

-- Políticas permisivas para service_role (acceso completo desde el backend)
CREATE POLICY "Acceso completo para service_role" ON accounts
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Acceso completo para service_role" ON tweets
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Acceso completo para service_role" ON analysis_runs
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Acceso completo para service_role" ON posts
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Acceso completo para service_role" ON scheduled_posts
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Acceso completo para service_role" ON agents
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Acceso completo para service_role" ON agent_runs
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);

CREATE POLICY "Acceso completo para service_role" ON logs
  FOR ALL TO service_role USING (TRUE) WITH CHECK (TRUE);
