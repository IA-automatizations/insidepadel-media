// =============================================================================
// InsidePadel Media — Ciclo completo de ejecución de agentes
// Orquesta las fases: scraper → analyst → writer → publisher
// =============================================================================

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

// Cliente de Supabase para operaciones de base de datos
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY
);

// =============================================================================
// Helpers de gestión de ejecuciones
// =============================================================================

/**
 * Registra el inicio de una ejecución de agente.
 * Crea un registro en agent_runs y actualiza estadísticas del agente.
 * @param {string} agentName - Nombre del agente (ej: 'scraper', 'analyst')
 * @param {string} inputSummary - Resumen de los datos de entrada
 * @returns {string} ID de la ejecución creada
 */
async function startRun(agentName, inputSummary = '') {
  // Obtener el agente por nombre
  const { data: agent, error: agentError } = await supabase
    .from('agents')
    .select('id, total_runs')
    .eq('name', agentName)
    .single();

  if (agentError) {
    console.error(`[${agentName}] Error al buscar agente:`, agentError.message);
    throw new Error(`Agente "${agentName}" no encontrado: ${agentError.message}`);
  }

  // Crear registro de ejecución
  const { data: run, error: runError } = await supabase
    .from('agent_runs')
    .insert({
      agent_id: agent.id,
      agent_name: agentName,
      status: 'running',
      input_summary: inputSummary,
    })
    .select('id')
    .single();

  if (runError) {
    console.error(`[${agentName}] Error al crear agent_run:`, runError.message);
    throw new Error(`No se pudo registrar la ejecución: ${runError.message}`);
  }

  // Actualizar estadísticas del agente
  const { error: updateError } = await supabase
    .from('agents')
    .update({
      last_run_at: new Date().toISOString(),
      total_runs: (agent.total_runs || 0) + 1,
    })
    .eq('id', agent.id);

  if (updateError) {
    console.warn(`[${agentName}] Advertencia: no se pudo actualizar el agente:`, updateError.message);
  }

  console.log(`[${agentName}] Ejecución iniciada — run_id: ${run.id}`);
  return run.id;
}

/**
 * Registra la finalización de una ejecución de agente.
 * Actualiza agent_run con resultados y estadísticas del agente.
 * @param {string} runId - ID de la ejecución
 * @param {string} agentName - Nombre del agente
 * @param {'success'|'failed'} status - Estado final
 * @param {string} outputSummary - Resumen de los resultados
 * @param {string|null} error - Mensaje de error (si aplica)
 */
async function finishRun(runId, agentName, status, outputSummary = '', error = null) {
  // Obtener la ejecución para calcular duración
  const { data: run, error: fetchError } = await supabase
    .from('agent_runs')
    .select('started_at')
    .eq('id', runId)
    .single();

  if (fetchError) {
    console.error(`[${agentName}] Error al obtener ejecución para finalizar:`, fetchError.message);
  }

  // Calcular duración en milisegundos
  const durationMs = run
    ? Math.round(Date.now() - new Date(run.started_at).getTime())
    : null;

  // Actualizar el registro de ejecución
  const { error: updateRunError } = await supabase
    .from('agent_runs')
    .update({
      status,
      finished_at: new Date().toISOString(),
      duration_ms: durationMs,
      output_summary: outputSummary,
      error: error,
    })
    .eq('id', runId);

  if (updateRunError) {
    console.error(`[${agentName}] Error al actualizar agent_run:`, updateRunError.message);
  }

  // Actualizar estadísticas del agente
  const { data: agent, error: agentFetchError } = await supabase
    .from('agents')
    .select('id, successful_runs, failed_runs')
    .eq('name', agentName)
    .single();

  if (!agentFetchError && agent) {
    const updateData = { last_run_status: status };
    if (status === 'success') {
      updateData.successful_runs = (agent.successful_runs || 0) + 1;
    } else {
      updateData.failed_runs = (agent.failed_runs || 0) + 1;
    }

    await supabase.from('agents').update(updateData).eq('id', agent.id);
  }

  // Registrar en tabla de logs
  await log(runId, agentName, status === 'failed' ? 'error' : 'info',
    `Ejecución finalizada — estado: ${status}, duración: ${durationMs}ms`,
    { output_summary: outputSummary, error }
  );

  console.log(`[${agentName}] Ejecución finalizada — estado: ${status}, duración: ${durationMs}ms`);
}

/**
 * Inserta un registro en la tabla de logs centralizada.
 * @param {string|null} agentRunId - ID de la ejecución asociada
 * @param {string} agentName - Nombre del agente
 * @param {'info'|'warn'|'error'|'debug'} level - Nivel de severidad
 * @param {string} message - Mensaje del log
 * @param {object} metadata - Datos adicionales estructurados
 */
async function log(agentRunId, agentName, level, message, metadata = {}) {
  const { error } = await supabase
    .from('logs')
    .insert({
      agent_run_id: agentRunId,
      agent_name: agentName,
      level,
      message,
      metadata,
    });

  if (error) {
    // Fallback a console si no se puede escribir en Supabase
    console.error(`[LOG ERROR] No se pudo escribir log en Supabase:`, error.message);
    console.log(`[${agentName}] [${level.toUpperCase()}] ${message}`);
  }
}

// =============================================================================
// Ciclo completo de ejecución
// =============================================================================

/**
 * Ejecuta el ciclo completo: scraper → analyst → writer → publisher.
 * Cada fase se ejecuta secuencialmente y depende de la anterior.
 */
async function runFullCycle() {
  console.log('=== Iniciando ciclo completo ===');
  await log(null, 'orchestrator', 'info', 'Iniciando ciclo completo...');

  // -------------------------------------------------------------------------
  // Fase 1: Scraper — Recolectar tweets de cuentas monitoreadas
  // -------------------------------------------------------------------------
  let scraperRunId;
  try {
    scraperRunId = await startRun('scraper', 'Ejecución programada del scraper');

    // Importación dinámica del scraper (módulo ESM o CommonJS)
    const scraperModule = await import('../scripts/playwright/twitter-scraper.js');
    const scrapeAccounts = scraperModule.scrapeAccounts || scraperModule.default?.scrapeAccounts;

    if (!scrapeAccounts) {
      throw new Error('No se encontró la función scrapeAccounts en twitter-scraper.js');
    }

    await scrapeAccounts(scraperRunId);
    await finishRun(scraperRunId, 'scraper', 'success', 'Scraping completado');
  } catch (err) {
    console.error('[scraper] Error:', err.message);
    if (scraperRunId) {
      await finishRun(scraperRunId, 'scraper', 'failed', '', err.message);
    }
    await log(scraperRunId, 'scraper', 'error', `Error en fase scraper: ${err.message}`, {
      stack: err.stack,
    });
    // El ciclo continúa verificando si hay tweets existentes sin analizar
  }

  // -------------------------------------------------------------------------
  // Fase 2: Verificar tweets nuevos de las últimas 24 horas
  // -------------------------------------------------------------------------
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { data: newTweets, error: tweetsError } = await supabase
    .from('tweets')
    .select('id, tweet_id, username, text, likes, retweets, replies, views, engagement_score, tweeted_at')
    .gte('scraped_at', since)
    .eq('is_analyzed', false)
    .order('engagement_score', { ascending: false });

  if (tweetsError) {
    console.error('[cycle] Error al consultar tweets:', tweetsError.message);
    await log(null, 'orchestrator', 'error', `Error al consultar tweets: ${tweetsError.message}`);
    return;
  }

  if (!newTweets || newTweets.length === 0) {
    console.log('[cycle] No hay tweets nuevos para analizar');
    await log(null, 'orchestrator', 'info', 'No hay tweets nuevos para analizar. Ciclo finalizado sin acción.');
    return;
  }

  console.log(`[cycle] ${newTweets.length} tweets nuevos encontrados para analizar`);

  // -------------------------------------------------------------------------
  // Fase 3: Analyst — Analizar y agrupar tweets por tema
  // -------------------------------------------------------------------------
  let analystRunId;
  let analysisData;
  try {
    analystRunId = await startRun('analyst', `Analizando ${newTweets.length} tweets`);

    // Enviar tweets al agente analista vía OpenClaw
    const analystResponse = await fetch(process.env.OPENCLAW_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent: 'analyst',
        prompt: 'Analiza los siguientes tweets de padel y agrupa por temas relevantes. Identifica el tema principal, su ángulo editorial, puntuación de relevancia, hechos clave y cuentas fuente.',
        data: { tweets: newTweets },
      }),
    });

    if (!analystResponse.ok) {
      throw new Error(`OpenClaw respondió con status ${analystResponse.status}: ${await analystResponse.text()}`);
    }

    analysisData = await analystResponse.json();

    // Guardar resultado del análisis en Supabase
    const { data: analysisRun, error: analysisError } = await supabase
      .from('analysis_runs')
      .insert({
        run_date: new Date().toISOString().split('T')[0],
        tweets_analyzed: newTweets.length,
        main_topic_title: analysisData.main_topic_title || null,
        main_topic_angle: analysisData.main_topic_angle || null,
        main_topic_score: analysisData.main_topic_score || null,
        main_topic_key_facts: analysisData.main_topic_key_facts || null,
        main_topic_source_accounts: analysisData.main_topic_source_accounts || null,
        suggested_tone: analysisData.suggested_tone || null,
        editorial_note: analysisData.editorial_note || null,
        secondary_topics: analysisData.secondary_topics || null,
        status: 'completed',
      })
      .select('id')
      .single();

    if (analysisError) {
      throw new Error(`Error al guardar análisis: ${analysisError.message}`);
    }

    // Marcar tweets como analizados
    const tweetIds = newTweets.map((t) => t.id);
    const { error: markError } = await supabase
      .from('tweets')
      .update({ is_analyzed: true, analysis_run_id: analysisRun.id })
      .in('id', tweetIds);

    if (markError) {
      console.warn('[analyst] Advertencia: no se pudieron marcar tweets como analizados:', markError.message);
    }

    // Adjuntar el ID del analysis_run al resultado para las fases siguientes
    analysisData._analysis_run_id = analysisRun.id;

    await finishRun(analystRunId, 'analyst', 'success', `Análisis completado: tema principal "${analysisData.main_topic_title || 'N/A'}"`);
  } catch (err) {
    console.error('[analyst] Error:', err.message);
    if (analystRunId) {
      await finishRun(analystRunId, 'analyst', 'failed', '', err.message);
    }
    await log(analystRunId, 'analyst', 'error', `Error en fase analyst: ${err.message}`, {
      stack: err.stack,
    });
    return; // Sin análisis no se puede continuar
  }

  // -------------------------------------------------------------------------
  // Fase 4: Writer — Generar contenido para redes sociales
  // -------------------------------------------------------------------------
  let writerRunId;
  let postData;
  try {
    writerRunId = await startRun('writer', `Generando contenido sobre "${analysisData.main_topic_title || 'tema detectado'}"`);

    const writerResponse = await fetch(process.env.OPENCLAW_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent: 'writer',
        prompt: 'Genera contenido para Twitter e Instagram basado en el análisis proporcionado. Incluye tweet principal, hilo opcional, caption de Instagram y hashtags.',
        data: { analysis: analysisData },
      }),
    });

    if (!writerResponse.ok) {
      throw new Error(`OpenClaw respondió con status ${writerResponse.status}: ${await writerResponse.text()}`);
    }

    postData = await writerResponse.json();

    // Guardar el post generado en Supabase con estado 'pending'
    const { data: savedPost, error: postError } = await supabase
      .from('posts')
      .insert({
        analysis_run_id: analysisData._analysis_run_id,
        topic_summary: analysisData.main_topic_title || '',
        twitter_text: postData.twitter_text || null,
        twitter_is_thread: postData.twitter_is_thread || false,
        twitter_thread: postData.twitter_thread || null,
        twitter_hashtags: postData.twitter_hashtags || null,
        instagram_caption: postData.instagram_caption || null,
        instagram_hashtags: postData.instagram_hashtags || null,
        instagram_image_suggestion: postData.instagram_image_suggestion || null,
        approval_status: 'pending',
      })
      .select('id')
      .single();

    if (postError) {
      throw new Error(`Error al guardar post: ${postError.message}`);
    }

    // Adjuntar ID del post para la fase publisher
    postData._post_id = savedPost.id;

    await finishRun(writerRunId, 'writer', 'success', `Post generado (id: ${savedPost.id})`);
  } catch (err) {
    console.error('[writer] Error:', err.message);
    if (writerRunId) {
      await finishRun(writerRunId, 'writer', 'failed', '', err.message);
    }
    await log(writerRunId, 'writer', 'error', `Error en fase writer: ${err.message}`, {
      stack: err.stack,
    });
    return; // Sin post no se puede publicar
  }

  // -------------------------------------------------------------------------
  // Fase 5: Publisher — Notificar por WhatsApp para revisión
  // -------------------------------------------------------------------------
  let publisherRunId;
  try {
    publisherRunId = await startRun('publisher', `Notificando post (id: ${postData._post_id})`);

    const publisherResponse = await fetch(process.env.OPENCLAW_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        agent: 'publisher',
        prompt: 'Envía una notificación por WhatsApp con el contenido generado para revisión y aprobación.',
        data: {
          post: postData,
          post_id: postData._post_id,
          analysis: analysisData,
        },
      }),
    });

    if (!publisherResponse.ok) {
      throw new Error(`OpenClaw respondió con status ${publisherResponse.status}: ${await publisherResponse.text()}`);
    }

    const publisherResult = await publisherResponse.json();
    await finishRun(publisherRunId, 'publisher', 'success', `Notificación enviada: ${publisherResult.message || 'OK'}`);
  } catch (err) {
    console.error('[publisher] Error:', err.message);
    if (publisherRunId) {
      await finishRun(publisherRunId, 'publisher', 'failed', '', err.message);
    }
    await log(publisherRunId, 'publisher', 'error', `Error en fase publisher: ${err.message}`, {
      stack: err.stack,
    });
  }

  // -------------------------------------------------------------------------
  // Ciclo finalizado
  // -------------------------------------------------------------------------
  console.log('=== Ciclo completo finalizado ===');
  await log(null, 'orchestrator', 'info', 'Ciclo completo finalizado', {
    tweets_analizados: newTweets.length,
    tema_principal: analysisData?.main_topic_title || 'N/A',
  });
}

module.exports = { runFullCycle, startRun, finishRun };
