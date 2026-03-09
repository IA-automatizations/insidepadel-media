// =============================================================================
// twitter-poster.js
// Script para publicar tweets y threads en Twitter/X usando Playwright
// con sesión persistente y medidas anti-detección
// =============================================================================

const { chromium } = require('playwright');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

// --- Configuración ---

// Ruta de la sesión persistente del navegador (misma que el scraper)
const SESSION_PATH = path.join(__dirname, '..', '..', '.sessions', 'twitter');

// User agent realista para evadir detección
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// Viewport del navegador
const VIEWPORT = { width: 1280, height: 720 };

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
 * Escribe texto simulando el tipeo humano con delays aleatorios entre caracteres
 * @param {import('playwright').Page} page - Página de Playwright
 * @param {string} selector - Selector CSS del campo de texto
 * @param {string} text - Texto a escribir
 */
async function typeHumanLike(page, selector, text) {
  // Hacer click en el campo para enfocarlo
  await page.click(selector);
  await delay(300, 600);

  // Escribir carácter por carácter con delays aleatorios
  for (const char of text) {
    await page.keyboard.type(char, {
      delay: Math.floor(Math.random() * 100) + 50, // 50-150ms por carácter
    });
  }
}

/**
 * Crea un contexto persistente del navegador con medidas anti-detección
 * @param {boolean} headless - Si el navegador debe ser invisible
 * @returns {Promise<import('playwright').BrowserContext>}
 */
async function createBrowserContext(headless = true) {
  const context = await chromium.launchPersistentContext(SESSION_PATH, {
    headless,
    viewport: VIEWPORT,
    userAgent: USER_AGENT,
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

  return context;
}

// =============================================================================
// Funciones principales
// =============================================================================

/**
 * Publica un tweet individual en Twitter/X
 * Abre sesión persistente, navega a la página de composición,
 * escribe el texto con delays humanos y publica.
 *
 * @param {string} text - Texto del tweet a publicar
 * @returns {Promise<string|null>} URL del tweet publicado o null si falla
 */
async function postTweet(text) {
  console.log('[POSTER] Iniciando publicación de tweet...');
  let context;

  try {
    // Lanzar navegador con sesión persistente
    context = await createBrowserContext(true);
    const page = await context.newPage();

    // Navegar a la página principal de Twitter
    console.log('[POSTER] Navegando a Twitter...');
    await page.goto('https://twitter.com/home', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await delay(2000, 4000);

    // Buscar el campo de composición del tweet en la página principal
    const composeSelector = '[data-testid="tweetTextarea_0"]';

    try {
      await page.waitForSelector(composeSelector, { timeout: 10000 });
      console.log('[POSTER] Campo de composición encontrado en la página principal');
    } catch {
      // Si no se encuentra en home, intentar navegar directamente a compose
      console.log('[POSTER] Intentando navegar a la página de composición...');
      await page.goto('https://twitter.com/compose/tweet', {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      await delay(2000, 3500);
      await page.waitForSelector(composeSelector, { timeout: 10000 });
    }

    // Escribir el texto del tweet simulando tipeo humano
    console.log('[POSTER] Escribiendo tweet...');
    await typeHumanLike(page, composeSelector, text);
    await delay(1000, 2000);

    // Hacer click en el botón de publicar
    console.log('[POSTER] Publicando tweet...');
    const publishButton = '[data-testid="tweetButtonInline"]';

    try {
      await page.waitForSelector(publishButton, { timeout: 5000 });
      await page.click(publishButton);
    } catch {
      // Intentar con el botón alternativo del modal de composición
      const altPublishButton = '[data-testid="tweetButton"]';
      await page.waitForSelector(altPublishButton, { timeout: 5000 });
      await page.click(altPublishButton);
    }

    // Esperar a que se publique (cambio de URL o confirmación visual)
    console.log('[POSTER] Esperando confirmación de publicación...');
    await delay(3000, 5000);

    // Intentar extraer la URL del tweet publicado
    // Navegar al perfil para obtener el tweet más reciente
    let tweetUrl = null;
    try {
      // Esperar un momento y buscar notificación de éxito o el tweet en el timeline
      await page.waitForSelector('article[data-testid="tweet"]', { timeout: 10000 });

      // Obtener la URL del primer tweet visible (el más reciente)
      tweetUrl = await page.evaluate(() => {
        const firstArticle = document.querySelector('article[data-testid="tweet"]');
        if (!firstArticle) return null;
        const timeLink = firstArticle.querySelector('time')?.closest('a');
        return timeLink ? `https://twitter.com${timeLink.getAttribute('href')}` : null;
      });
    } catch {
      console.warn('[POSTER] No se pudo extraer la URL del tweet publicado');
    }

    console.log(`[POSTER] Tweet publicado exitosamente${tweetUrl ? `: ${tweetUrl}` : ''}`);

    // Cerrar página y contexto
    await page.close();
    await context.close();

    return tweetUrl;
  } catch (err) {
    console.error('[POSTER] Error publicando tweet:', err.message);

    // Intentar cerrar el contexto si existe
    if (context) {
      try {
        await context.close();
      } catch {
        // Ignorar errores al cerrar
      }
    }

    throw err;
  }
}

/**
 * Publica un thread (hilo) de tweets en Twitter/X
 * Escribe el primer tweet, luego agrega los siguientes usando el botón
 * "Agregar otro tweet" y publica todo el hilo de una vez.
 *
 * @param {string[]} tweets - Array de textos para cada tweet del hilo
 * @returns {Promise<string|null>} URL del primer tweet del hilo o null si falla
 */
async function postThread(tweets) {
  if (!tweets || tweets.length === 0) {
    console.error('[POSTER] El array de tweets está vacío');
    return null;
  }

  if (tweets.length === 1) {
    // Si solo hay un tweet, usar la función simple
    return postTweet(tweets[0]);
  }

  console.log(`[POSTER] Iniciando publicación de thread con ${tweets.length} tweets...`);
  let context;

  try {
    // Lanzar navegador con sesión persistente
    context = await createBrowserContext(true);
    const page = await context.newPage();

    // Navegar a Twitter
    console.log('[POSTER] Navegando a Twitter...');
    await page.goto('https://twitter.com/home', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await delay(2000, 4000);

    // Buscar el campo de composición
    const composeSelector = '[data-testid="tweetTextarea_0"]';

    try {
      await page.waitForSelector(composeSelector, { timeout: 10000 });
    } catch {
      // Intentar con la página de composición directa
      await page.goto('https://twitter.com/compose/tweet', {
        waitUntil: 'domcontentloaded',
        timeout: 30000,
      });
      await delay(2000, 3500);
      await page.waitForSelector(composeSelector, { timeout: 10000 });
    }

    // Escribir el primer tweet del hilo
    console.log('[POSTER] Escribiendo tweet 1 del hilo...');
    await typeHumanLike(page, composeSelector, tweets[0]);
    await delay(1000, 2000);

    // Agregar los tweets restantes del hilo
    for (let i = 1; i < tweets.length; i++) {
      console.log(`[POSTER] Agregando tweet ${i + 1} del hilo...`);

      // Hacer click en el botón "Agregar otro tweet" (+)
      const addTweetButton = '[data-testid="addButton"]';
      try {
        await page.waitForSelector(addTweetButton, { timeout: 5000 });
        await page.click(addTweetButton);
      } catch {
        // Intentar con selector alternativo
        const altAddButton = '[aria-label="Add post"]';
        await page.waitForSelector(altAddButton, { timeout: 5000 });
        await page.click(altAddButton);
      }

      await delay(800, 1500);

      // Escribir en el nuevo campo de texto (el índice incrementa)
      const nextTextarea = `[data-testid="tweetTextarea_${i}"]`;
      try {
        await page.waitForSelector(nextTextarea, { timeout: 5000 });
        await typeHumanLike(page, nextTextarea, tweets[i]);
      } catch {
        // Si el selector indexado no funciona, usar el último textarea disponible
        console.warn(`[POSTER] Usando selector alternativo para tweet ${i + 1}`);
        const allTextareas = await page.$$('[data-testid^="tweetTextarea"]');
        const lastTextarea = allTextareas[allTextareas.length - 1];
        if (lastTextarea) {
          await lastTextarea.click();
          await delay(300, 600);
          for (const char of tweets[i]) {
            await page.keyboard.type(char, {
              delay: Math.floor(Math.random() * 100) + 50,
            });
          }
        }
      }

      await delay(1000, 2000);
    }

    // Publicar todo el hilo
    console.log('[POSTER] Publicando hilo completo...');
    const tweetAllButton = '[data-testid="tweetButtonInline"]';

    try {
      await page.waitForSelector(tweetAllButton, { timeout: 5000 });
      await page.click(tweetAllButton);
    } catch {
      // Intentar con el botón alternativo
      const altButton = '[data-testid="tweetButton"]';
      await page.waitForSelector(altButton, { timeout: 5000 });
      await page.click(altButton);
    }

    // Esperar a que se publique
    console.log('[POSTER] Esperando confirmación de publicación del hilo...');
    await delay(4000, 6000);

    // Intentar extraer la URL del primer tweet del hilo
    let threadUrl = null;
    try {
      await page.waitForSelector('article[data-testid="tweet"]', { timeout: 10000 });

      threadUrl = await page.evaluate(() => {
        const firstArticle = document.querySelector('article[data-testid="tweet"]');
        if (!firstArticle) return null;
        const timeLink = firstArticle.querySelector('time')?.closest('a');
        return timeLink ? `https://twitter.com${timeLink.getAttribute('href')}` : null;
      });
    } catch {
      console.warn('[POSTER] No se pudo extraer la URL del hilo publicado');
    }

    console.log(`[POSTER] Hilo publicado exitosamente${threadUrl ? `: ${threadUrl}` : ''}`);

    // Cerrar página y contexto
    await page.close();
    await context.close();

    return threadUrl;
  } catch (err) {
    console.error('[POSTER] Error publicando hilo:', err.message);

    if (context) {
      try {
        await context.close();
      } catch {
        // Ignorar errores al cerrar
      }
    }

    throw err;
  }
}

/**
 * Configura la sesión de Twitter abriendo un navegador visible
 * para que el usuario inicie sesión manualmente.
 * La sesión se guarda en el directorio persistente para uso posterior.
 */
async function setupSession() {
  console.log('[SETUP] Iniciando configuración de sesión de Twitter...');
  let context;

  try {
    // Lanzar navegador VISIBLE para que el usuario pueda interactuar
    context = await chromium.launchPersistentContext(SESSION_PATH, {
      headless: false, // Visible para login manual
      viewport: VIEWPORT,
      userAgent: USER_AGENT,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-setuid-sandbox',
      ],
    });

    // Ocultar navigator.webdriver
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', {
        get: () => undefined,
      });
    });

    const page = await context.newPage();

    // Navegar a la página de login de Twitter
    console.log('[SETUP] Navegando a Twitter login...');
    await page.goto('https://twitter.com/login', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });

    // Informar al usuario que debe iniciar sesión manualmente
    console.log('');
    console.log('==========================================================');
    console.log('  Inicia sesión manualmente en el navegador...');
    console.log('  El script esperará hasta que llegues a la página principal.');
    console.log('==========================================================');
    console.log('');

    // Esperar hasta que el usuario esté en la página principal (/home)
    await page.waitForURL('**/home**', { timeout: 300000 }); // 5 minutos de timeout

    console.log('[SETUP] Sesión detectada correctamente');
    await delay(2000, 3000);

    // Cerrar navegador para guardar la sesión
    await page.close();
    await context.close();

    console.log('');
    console.log('==========================================================');
    console.log('  Sesión guardada exitosamente');
    console.log(`  Directorio: ${SESSION_PATH}`);
    console.log('==========================================================');
    console.log('');
  } catch (err) {
    console.error('[SETUP] Error durante la configuración de sesión:', err.message);

    if (context) {
      try {
        await context.close();
      } catch {
        // Ignorar errores al cerrar
      }
    }

    throw err;
  }
}

// =============================================================================
// Exportaciones
// =============================================================================

module.exports = { postTweet, postThread, setupSession };

// =============================================================================
// Ejecución desde CLI
// Uso:
//   node twitter-poster.js setup    -> Configura la sesión (login manual)
//   node twitter-poster.js test     -> Publica un tweet de prueba
// =============================================================================

if (require.main === module) {
  const command = process.argv[2];

  if (command === 'setup') {
    // Configurar sesión: abre navegador para login manual
    setupSession()
      .then(() => {
        process.exit(0);
      })
      .catch((err) => {
        console.error('[CLI] Error fatal:', err);
        process.exit(1);
      });
  } else if (command === 'test') {
    // Publicar tweet de prueba
    postTweet('Test desde InsidePadel \uD83C\uDFBE')
      .then((url) => {
        console.log(`[CLI] Tweet de prueba publicado: ${url || 'URL no disponible'}`);
        process.exit(0);
      })
      .catch((err) => {
        console.error('[CLI] Error fatal:', err);
        process.exit(1);
      });
  } else {
    console.log('Uso: node twitter-poster.js <comando>');
    console.log('');
    console.log('Comandos disponibles:');
    console.log('  setup  - Abre navegador para iniciar sesión manualmente');
    console.log('  test   - Publica un tweet de prueba');
    process.exit(0);
  }
}
