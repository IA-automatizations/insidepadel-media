# InsidePadel Media

Sistema multi-agente de monitoreo de Twitter/X y generación automática de contenido para **InsidePadel** — medio de contenido sobre pádel profesional y amateur.

## Arquitectura

```
Twitter/X ──► Scraper ──► Analyst ──► Writer ──► Publisher ──► Twitter/X
                │            │           │           │
                └────────────┴───────────┴───────────┘
                          Supabase (PostgreSQL)
                                │
                          Dashboard (Next.js)
```

### Agentes
| Agente | Función |
|--------|---------|
| **Orchestrator** | Recibe comandos por WhatsApp, coordina el sistema |
| **Scraper** | Recolecta tweets de cuentas monitoreadas via Playwright |
| **Analyst** | Agrupa tweets por tema, scoring, selecciona ángulo editorial |
| **Writer** | Genera contenido para Twitter e Instagram con voz InsidePadel |
| **Publisher** | Envía preview por WhatsApp, publica contenido aprobado |

### Stack
- **Backend/Scheduler**: Node.js + node-cron + Express
- **Scraping/Posting**: Playwright (sesión persistente, sin API de Twitter)
- **DB**: Supabase (PostgreSQL + Realtime)
- **Dashboard**: Next.js 14 + Tailwind CSS
- **Agentes**: OpenClaw

## Setup

### 1. Supabase

1. Crea un proyecto en [supabase.com](https://supabase.com)
2. Ejecuta la migración inicial:
   ```bash
   # En el SQL Editor de Supabase, ejecuta:
   supabase/migrations/001_initial_schema.sql
   ```
3. Copia las credenciales (URL, anon key, service role key)

### 2. Sesión de Twitter

```bash
# Instalar dependencias
npm install

# Instalar navegadores de Playwright
npx playwright install chromium

# Abrir browser para login manual
npm run twitter:setup

# Verificar que la sesión funciona
npm run twitter:test-post
```

> La sesión se guarda en `.sessions/twitter/`. En VPS necesitarás VNC o X11 forwarding para el login manual.

### 3. Variables de entorno

```bash
cp .env.example .env
# Editar .env con tus credenciales
```

### 4. Dashboard

```bash
cd dashboard
npm install
npm run dev
# Accesible en http://localhost:3000
```

### 5. OpenClaw

Configura OpenClaw apuntando a los prompts en `agents/prompts/` y las tools en `agents/tools/openclaw-tools.yaml`.

### 6. Scheduler

```bash
# Desarrollo
npm run dev:scheduler

# Producción con PM2
pm2 start scheduler/index.js --name insidepadel-scheduler
```

### 7. PM2 (Producción)

```bash
pm2 start scheduler/index.js --name insidepadel-scheduler
pm2 save
pm2 startup
```

## Estructura

```
insidepadel-media/
├── agents/
│   ├── prompts/          # Prompts de cada agente (.md)
│   └── tools/            # Definición de tools para OpenClaw
├── scripts/
│   └── playwright/       # Scripts de scraping y posting
├── scheduler/            # Cron + Express + ciclo de ejecución
├── supabase/
│   └── migrations/       # Schema SQL
├── dashboard/            # Next.js 14 app
├── .env.example
└── package.json
```

## Comandos

| Comando | Descripción |
|---------|-------------|
| `npm run dev:dashboard` | Inicia el dashboard en modo desarrollo |
| `npm run dev:scheduler` | Inicia el scheduler |
| `npm run scraper:test` | Ejecuta el scraper manualmente |
| `npm run twitter:setup` | Abre browser para login manual en Twitter |
| `npm run twitter:test-post` | Publica un tweet de prueba |

## Notas

- La sesión de Twitter expira cada ~30 días. El dashboard alertará cuando falle.
- El scheduler es stateless: siempre lee la config de Supabase al iniciar.
- Supabase Realtime está habilitado en: `logs`, `agent_runs`, `posts`, `scheduled_posts`.
- Recomendado: empezar con 5-10 cuentas y ciclos cada 4-6 horas.
