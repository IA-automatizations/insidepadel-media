// =============================================================================
// twitter-scraper.js
// Script de scraping de cuentas de Twitter/X usando Playwright con sesión persistente
// Extrae tweets, métricas y los guarda en Supabase
// =============================================================================

const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

// --- Configuración ---

// Ruta de la sesión persistente del navegador (relativa al root del proyecto)
const SESSION_PATH = path.join(__dirname, '..', '..', '.sessions', 'twitter');

// User agent realista para evadir detección
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Viewport del navegador
const VIEWPORT = { width: 1280, height: 720 };

// Nombre del agente para los logs
const AGENT_NAME = 'twitter-scraper';

// --- Cliente de Supabase ---

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// =============================================================================
// Helpers
// =============================================================================

/**
 * Retorna una promesa que se resuelve después de un delay aleatorio
 * entre min y max milisegundos
 * @param {number} min - Milisegundos mínimos
 * @param {number} max - Milisegundos máximos
 * @returns {Promise<void>}
 */
function delay(min = 1500, max = 3500) {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Registra un log en la tabla de logs de Supabase
 * @param {string|null} agentRunId - ID de la ejecución del agente
 * @param {string} agentName - Nombre del agente
 * @param {string} level - Nivel del log (info, warn, error)
 * @param {string} message - Mensaje del log
 * @param {object} metadata - Datos adicionales opcionales
 */
async function logToSupabase(agentRunId, agentName, level, message, metadata = {}) {
  try {
    await supabase.from('logs').insert({
      agent_run_id: agentRunId,
      agent_name: agentName,
      level,
      message,
      metadata,
      created_at: new Date().toISOString(),
    });
  } catch (err) {
    // Si falla el log, no queremos que rompa el flujo principal
    console.error('[LOG ERROR]', err.message);
  }
}

// =============================================================================
// Función principal de scraping
// =============================================================================

/**
 * Scraper principal: obtiene cuentas activas de Supabase, navega a cada perfil,
 * extrae tweets con métricas y los guarda en la base de datos.
 * @param {string|null} agentRunId - ID opcional de la ejecución del agente
 */
async function scrapeAccounts(agentRunId = null) {
  console.log('[SCRAPER] Iniciando scraping de cuentas de Twitter...');
  await logToSupabase(agentRunId, AGENT_NAME, 'info', 'Iniciando scraping de cuentas');

  // 1. Obtener cuentas activas ordenadas por prioridad (DESC) y última vez scrapeada (ASC)
  const { data: accounts, error: accountsError } = await supabase
    .from('accounts')
    .select('*')
    .eq('is_active', true)
    .order('priority', { ascending: false })
    .order('last_scraped_at', { ascending: true, nullsFirst: true });

  if (accountsError) {
    console.error('[SCRAPER] Error obteniendo cuentas:', accountsError.message);
    await logToSupabase(agentRunId, AGENT_NAME, 'error', 'Error obteniendo cuentas', {
      error: accountsError.message,
    });
    return;
  }

  if (!accounts || accounts.length === 0) {
    console.log('[SCRAPER] No hay cuentas activas para scrapear');
    await logToSupabase(agentRunId, AGENT_NAME, 'info', 'No hay cuentas activas');
    return;
  }

  console.log(`[SCRAPER] Se encontraron ${accounts.length} cuentas activas`);

  // 2. Lanzar contexto persistente del navegador con anti-detección
  let context;
  try {
    context = await chromium.launchPersistentContext(SESSION_PATH, {
      headless: true,
      viewport: VIEWPORT,
      userAgent: USER_AGENT,
      // Permisos y configuraciones adicionales para parecer un navegador real
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-setuid-sandbox',
      ],
    });

    // Ocultar la propiedad navigator.webdriver para evadir detección
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined,
      });
    });

    console.log('[SCRAPER] Navegador lanzado correctamente');
    await logToSupabase(agentRunId, AGENT_NAME, 'info', 'Navegador lanzado');
  } catch (err) {
    console.error('[SCRAPER] Error lanzando navegador:', err.message);
    await logToSupabase(agentRunId, AGENT_NAME, 'error', 'Error lanzando navegador', {
      error: err.message,
    });
    return;
  }

  // 3. Iterar por cada cuenta
  for (const account of accounts) {
    const username = account.username;
    console.log(`\n[SCRAPER] --- Procesando @${username} ---`);

    try {
      await logToSupabase(agentRunId, AGENT_NAME, 'info', `Iniciando scraping de @${username}`, {
        account_id: account.id,
      });

      const page = await context.newPage();

      // a. Navegar al perfil del usuario
      const profileUrl = `https://twitter.com/${username}`;
      console.log(`[SCRAPER] Navegando a ${profileUrl}`);
      await page.goto(profileUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

      // Esperar un delay aleatorio para simular comportamiento humano
      await delay(2000, 4000);

      // b. Esperar a que carguen los tweets (selector de artículos)
      try {
        await page.waitForSelector('article[data-testid="tweet"]', { timeout: 15000 });
        console.log(`[SCRAPER] Tweets cargados para @${username}`);
      } catch {
        console.warn(`[SCRAPER] No se encontraron tweets para @${username}, saltando...`);
        await logToSupabase(agentRunId, AGENT_NAME, 'warn', `No se encontraron tweets para @${username}`);
        await page.close();
        continue;
      }

      // c. Hacer scroll 3-5 veces con delays aleatorios para cargar más tweets
      const scrollCount = Math.floor(Math.random() * 3) + 3; // entre 3 y 5 scrolls
      console.log(`[SCRAPER] Realizando ${scrollCount} scrolls para cargar más tweets`);

      for (let i = 0; i < scrollCount; i++) {
        await page.evaluate(() => window.scrollBy(0, window.innerHeight * 1.5));
        await delay(1500, 3500);
      }

      // d. Extraer tweets del DOM
      const rawTweets = await page.evaluate((targetUsername) => {
        const articles = document.querySelectorAll('article[data-testid="tweet"]');
        const extracted = [];

        articles.forEach((article) => {
          try {
            // Extraer texto del tweet
            const tweetTextEl = article.querySelector('[data-testid="tweetText"]');
            const tweetText = tweetTextEl ? tweetTextEl.innerText.trim() : '';

            // Extraer URL del tweet desde el enlace del timestamp (time > a)
            const timeLink = article.querySelector('time')?.closest('a');
            const tweetUrl = timeLink ? timeLink.getAttribute('href') : null;

            // Extraer tweet_id de la URL
            const tweetId = tweetUrl ? tweetUrl.split('/').pop() : null;

            // Determinar tipo de tweet
            let tweetType = 'original';

            // Verificar si es un quote tweet (tiene un tweet citado embebido)
            const quoteTweet = article.querySelector('[data-testid="quoteTweet"]');
            if (quoteTweet) {
              tweetType = 'quote';
            }

            // Verificar si es una respuesta (tiene indicador de "Replying to")
            const replyIndicator = article.querySelector('[data-testid="socialContext"]');
            const replyText = article.textContent || '';
            if (replyText.includes('Replying to') || replyText.includes('En respuesta a')) {
              tweetType = 'reply';
            }

            // Verificar si es un retweet simple (sin texto propio del usuario)
            // Los retweets simples tienen un indicador de "retweeted" en el contexto social
            const socialContext = article.querySelector('[data-testid="socialContext"]');
            const isSimpleRetweet =
              socialContext &&
              (socialContext.textContent.includes('retweeted') ||
                socialContext.textContent.includes('retuiteó'));

            // Extraer métricas desde los aria-labels o elementos del grupo de acciones
            const metrics = { likes: 0, retweets: 0, replies: 0, views: 0 };

            // Intentar extraer desde aria-labels de los botones de acción
            const replyBtn = article.querySelector('[data-testid="reply"]');
            const retweetBtn = article.querySelector('[data-testid="retweet"]');
            const likeBtn = article.querySelector('[data-testid="like"]');

            if (replyBtn) {
              const label = replyBtn.getAttribute('aria-label') || '';
              const match = label.match(/(\d+)/);
              if (match) metrics.replies = parseInt(match[1], 10);
            }
            if (retweetBtn) {
              const label = retweetBtn.getAttribute('aria-label') || '';
              const match = label.match(/(\d+)/);
              if (match) metrics.retweets = parseInt(match[1], 10);
            }
            if (likeBtn) {
              const label = likeBtn.getAttribute('aria-label') || '';
              const match = label.match(/(\d+)/);
              if (match) metrics.likes = parseInt(match[1], 10);
            }

            // Intentar extraer vistas (views) desde el enlace de analytics
            const analyticsLink = article.querySelector('a[href*="/analytics"]');
            if (analyticsLink) {
              const label = analyticsLink.getAttribute('aria-label') || '';
              const match = label.match(/(\d[\d,]*)/);
              if (match) metrics.views = parseInt(match[1].replace(/,/g, ''), 10);
            }

            extracted.push({
              tweet_id: tweetId,
              tweet_url: tweetUrl ? `https://twitter.com${tweetUrl}` : null,
              text: tweetText,
              tweet_type: tweetType,
              is_simple_retweet: isSimpleRetweet || false,
              metrics,
            });
          } catch {
            // Ignorar tweets individuales que no se puedan parsear
          }
        });

        return extracted;
      }, username);

      console.log(`[SCRAPER] Se extrajeron ${rawTweets.length} tweets en bruto de @${username}`);

      // e. Filtrar: descartar retweets simples (sin comentario del usuario)
      const tweets = rawTweets.filter((t) => !t.is_simple_retweet && t.tweet_id);
      console.log(`[SCRAPER] ${tweets.length} tweets válidos después de filtrar retweets simples`);

      // f. Upsert de tweets en Supabase por tweet_id
      let upsertedCount = 0;
      for (const tweet of tweets) {
        const { error: upsertError } = await supabase
          .from('tweets')
          .upsert(
            {
              tweet_id: tweet.tweet_id,
              account_id: account.id,
              username: username,
              tweet_url: tweet.tweet_url,
              text: tweet.text,
              tweet_type: tweet.tweet_type,
              likes: tweet.metrics.likes,
              retweets: tweet.metrics.retweets,
              replies: tweet.metrics.replies,
              views: tweet.metrics.views,
              scraped_at: new Date().toISOString(),
            },
            { onConflict: 'tweet_id' }
          );

        if (upsertError) {
          console.warn(`[SCRAPER] Error guardando tweet ${tweet.tweet_id}:`, upsertError.message);
        } else {
          upsertedCount++;
        }
      }

      console.log(`[SCRAPER] ${upsertedCount} tweets guardados/actualizados para @${username}`);

      // g. Actualizar cuenta: last_scraped_at y total_tweets_collected
      const newTotal = (account.total_tweets_collected || 0) + upsertedCount;
      await supabase
        .from('accounts')
        .update({
          last_scraped_at: new Date().toISOString(),
          total_tweets_collected: newTotal,
        })
        .eq('id', account.id);

      // h. Registrar log de éxito
      await logToSupabase(agentRunId, AGENT_NAME, 'info', `Scraping completado para @${username}`, {
        account_id: account.id,
        tweets_extracted: rawTweets.length,
        tweets_saved: upsertedCount,
        tweets_filtered: rawTweets.length - tweets.length,
      });

      console.log(`[SCRAPER] --- @${username} procesado exitosamente ---`);

      // Cerrar la pestaña del perfil
      await page.close();

      // Delay entre cuentas para no levantar sospechas
      await delay(3000, 6000);
    } catch (err) {
      // 4. En caso de error en una cuenta: registrar error y continuar con la siguiente
      console.error(`[SCRAPER] Error procesando @${username}:`, err.message);

      // Incrementar contador de errores y guardar último error
      const newErrorCount = (account.error_count || 0) + 1;
      await supabase
        .from('accounts')
        .update({
          error_count: newErrorCount,
          last_error: err.message,
        })
        .eq('id', account.id);

      // Registrar error en los logs
      await logToSupabase(agentRunId, AGENT_NAME, 'error', `Error en @${username}`, {
        account_id: account.id,
        error: err.message,
        stack: err.stack,
      });

      // Continuar con la siguiente cuenta (el loop no se rompe)
    }
  }

  // 5. Cerrar contexto del navegador
  try {
    await context.close();
    console.log('\n[SCRAPER] Navegador cerrado');
  } catch (err) {
    console.error('[SCRAPER] Error cerrando navegador:', err.message);
  }

  console.log('[SCRAPER] Scraping finalizado');
  await logToSupabase(agentRunId, AGENT_NAME, 'info', 'Scraping finalizado', {
    total_accounts: accounts.length,
  });
}

// =============================================================================
// Exportaciones y ejecución desde CLI
// =============================================================================

module.exports = { scrapeAccounts };

// Si se ejecuta directamente con `node twitter-scraper.js [agentRunId]`
if (require.main === module) {
  const agentRunId = process.argv[2] || null;

  scrapeAccounts(agentRunId)
    .then(() => {
      console.log('[SCRAPER] Proceso terminado correctamente');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[SCRAPER] Error fatal:', err);
      process.exit(1);
    });
}
