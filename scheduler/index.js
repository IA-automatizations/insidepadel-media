// =============================================================================
// InsidePadel Media — Scheduler principal
// Servidor Express con cron programado y endpoints de control
// =============================================================================

const express = require('express');
const cron = require('node-cron');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { createClient } = require('@supabase/supabase-js');
const { runFullCycle } = require('./cycle');

// Cliente de Supabase
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// Estado en memoria para el endpoint /health
let lastRun = null;
let nextRun = null;
let scheduledTask = null;

const app = express();
app.use(express.json());

// =============================================================================
// Endpoints
// =============================================================================

/**
 * POST /trigger — Dispara un ciclo completo manualmente.
 * Requiere header x-secret con el valor de SCHEDULER_SECRET.
 */
app.post('/trigger', async (req, res) => {
  // Validar autenticación
  const secret = req.headers['x-secret'];
  if (!secret || secret !== process.env.SCHEDULER_SECRET) {
    console.warn('[trigger] Intento de acceso no autorizado');
    return res.status(401).json({ success: false, message: 'No autorizado' });
  }

  try {
    console.log('[trigger] Ciclo disparado manualmente');
    // Ejecutar en background para no bloquear la respuesta
    runFullCycle()
      .then(() => {
        lastRun = new Date().toISOString();
        console.log('[trigger] Ciclo manual completado');
      })
      .catch((err) => {
        console.error('[trigger] Error en ciclo manual:', err.message);
      });

    return res.json({ success: true, message: 'Ciclo iniciado' });
  } catch (err) {
    console.error('[trigger] Error al iniciar ciclo:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * POST /post/twitter — Publica un tweet o hilo en Twitter/X.
 * Requiere header Authorization: Bearer <SCHEDULER_SECRET>.
 * Body: { text, isThread, tweets }
 */
app.post('/post/twitter', async (req, res) => {
  // Validar autenticación con Bearer token
  const authHeader = req.headers['authorization'];
  const expectedToken = `Bearer ${process.env.SCHEDULER_SECRET}`;

  if (!authHeader || authHeader !== expectedToken) {
    console.warn('[post/twitter] Intento de acceso no autorizado');
    return res.status(401).json({ success: false, message: 'No autorizado' });
  }

  const { text, isThread, tweets } = req.body;

  try {
    // Importar el módulo de publicación en Twitter
    const twitterPoster = require('./twitter-poster');

    let url;
    if (isThread && tweets && tweets.length > 0) {
      // Publicar hilo de tweets
      url = await twitterPoster.postThread(tweets);
      console.log(`[post/twitter] Hilo publicado: ${url}`);
    } else if (text) {
      // Publicar tweet individual
      url = await twitterPoster.postTweet(text);
      console.log(`[post/twitter] Tweet publicado: ${url}`);
    } else {
      return res.status(400).json({ success: false, message: 'Se requiere "text" o "tweets" en el body' });
    }

    return res.json({ success: true, url });
  } catch (err) {
    console.error('[post/twitter] Error al publicar:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
});

/**
 * GET /health — Endpoint de salud para monitoreo.
 * Devuelve estado, uptime y tiempos de ejecución.
 */
app.get('/health', (req, res) => {
  return res.json({
    status: 'ok',
    uptime: process.uptime(),
    nextRun,
    lastRun,
  });
});

// =============================================================================
// Inicialización del cron y servidor
// =============================================================================

async function start() {
  try {
    // Obtener la expresión cron del agente scraper desde Supabase
    const { data: agent, error } = await supabase
      .from('agents')
      .select('cron_expression')
      .eq('name', 'scraper')
      .single();

    if (error) {
      console.error('[startup] Error al obtener configuración del agente scraper:', error.message);
      console.warn('[startup] Se usará cron por defecto: 0 */4 * * *');
    }

    const cronExpression = agent?.cron_expression || '0 */4 * * *';

    // Validar la expresión cron antes de programar
    if (!cron.validate(cronExpression)) {
      console.error(`[startup] Expresión cron inválida: "${cronExpression}". Se usará 0 */4 * * *`);
    }

    const validCron = cron.validate(cronExpression) ? cronExpression : '0 */4 * * *';

    // Programar la tarea con node-cron
    scheduledTask = cron.schedule(validCron, async () => {
      console.log(`[cron] Ejecutando ciclo programado — ${new Date().toISOString()}`);
      lastRun = new Date().toISOString();

      try {
        await runFullCycle();
        console.log('[cron] Ciclo programado completado');
      } catch (err) {
        console.error('[cron] Error en ciclo programado:', err.message);
      }
    }, {
      timezone: 'America/Caracas',
    });

    // Calcular próxima ejecución (informativo)
    nextRun = `Programado con cron: ${validCron} (America/Caracas)`;

    console.log(`[startup] Cron programado: "${validCron}" (timezone: America/Caracas)`);

    // Iniciar servidor Express
    const PORT = process.env.SCHEDULER_PORT || 3001;
    const server = app.listen(PORT, () => {
      console.log(`[startup] Scheduler escuchando en puerto ${PORT}`);
      console.log(`[startup] Endpoints disponibles:`);
      console.log(`  POST /trigger   — Disparar ciclo manualmente (requiere x-secret)`);
      console.log(`  POST /post/twitter — Publicar tweet/hilo (requiere Bearer token)`);
      console.log(`  GET  /health    — Estado del servicio`);
    });

    // =========================================================================
    // Manejo graceful de señales para PM2
    // =========================================================================

    const gracefulShutdown = (signal) => {
      console.log(`[shutdown] Señal ${signal} recibida. Cerrando gracefully...`);

      // Detener la tarea cron
      if (scheduledTask) {
        scheduledTask.stop();
        console.log('[shutdown] Tarea cron detenida');
      }

      // Cerrar el servidor HTTP
      server.close(() => {
        console.log('[shutdown] Servidor HTTP cerrado');
        process.exit(0);
      });

      // Forzar cierre si no se completa en 10 segundos
      setTimeout(() => {
        console.error('[shutdown] Cierre forzado por timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

  } catch (err) {
    console.error('[startup] Error fatal al iniciar el scheduler:', err.message);
    process.exit(1);
  }
}

// Iniciar el scheduler
start();
