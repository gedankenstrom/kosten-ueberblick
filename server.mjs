import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const distDir = path.join(__dirname, 'dist')
const dataDir = path.join(__dirname, 'data')
const dataFile = path.join(dataDir, 'shared-state.json')
const host = '0.0.0.0'
const port = Number(process.env.PORT || 9302)

const authUsername = process.env.AUTH_USERNAME
const authPassword = process.env.AUTH_PASSWORD
const sessionSecret = process.env.SESSION_SECRET
const sessionCookieSecure = process.env.SESSION_COOKIE_SECURE === 'true'
const cookieName = 'kosten-ueberblick.session'
const missingAuthSettings = Object.entries({ AUTH_USERNAME: authUsername, AUTH_PASSWORD: authPassword, SESSION_SECRET: sessionSecret })
  .filter(([, value]) => !value)
  .map(([name]) => name)

if (missingAuthSettings.length) {
  throw new Error(`Fehlende Umgebungsvariablen: ${missingAuthSettings.join(', ')}`)
}
if (authPassword.length < 12) {
  throw new Error('AUTH_PASSWORD muss mindestens 12 Zeichen lang sein')
}
if (Buffer.byteLength(sessionSecret, 'utf8') < 32) {
  throw new Error('SESSION_SECRET muss mindestens 32 Zeichen lang sein')
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left || ''), 'utf8')
  const b = Buffer.from(String(right || ''), 'utf8')
  return a.length === b.length && crypto.timingSafeEqual(a, b)
}

function signSession(payload) {
  return crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url')
}

function isAuthenticated(req) {
  try {
    const cookie = (req.headers.cookie || '')
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${cookieName}=`))
    if (!cookie) return false

    const token = decodeURIComponent(cookie.slice(cookieName.length + 1))
    const separator = token.lastIndexOf('.')
    if (separator < 1) return false

    const payload = token.slice(0, separator)
    const signature = token.slice(separator + 1)
    if (!safeEqual(signature, signSession(payload))) return false

    const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return session.username === authUsername && Number(session.expiresAt) > Date.now()
  } catch {
    return false
  }
}

function makeSessionCookie() {
  const payload = Buffer.from(JSON.stringify({
    username: authUsername,
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  })).toString('base64url')
  const token = `${payload}.${signSession(payload)}`
  const secure = sessionCookieSecure ? '; Secure' : ''
  return `${cookieName}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800${secure}`
}

const loginHtml = (showError = false) => `<!doctype html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>Anmeldung · Kostenüberblick</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 20px; color: #111827; background: #f5f5f7; font: 16px system-ui, sans-serif; }
    main { width: min(100%, 390px); padding: 30px; border: 1px solid rgba(15,23,42,.08); border-radius: 22px; background: white; box-shadow: 0 8px 30px rgba(15,23,42,.08); }
    h1 { margin: 0 0 8px; font-size: 1.7rem; }
    p { margin: 0 0 22px; color: #6b7280; }
    label { display: block; margin: 14px 0 6px; font-weight: 600; }
    input { width: 100%; padding: 12px 14px; border: 1px solid rgba(15,23,42,.14); border-radius: 14px; font: inherit; }
    button { width: 100%; margin-top: 22px; padding: 12px 14px; border: 0; border-radius: 14px; color: white; background: #111827; font: inherit; font-weight: 700; cursor: pointer; }
    .error { margin: 14px 0 0; color: #b42318; }
  </style>
</head>
<body>
  <main>
    <h1>Kostenüberblick</h1>
    <p>Bitte melde dich an, um deine Kostenübersicht zu öffnen.</p>
    <form method="post" action="/login">
      <label for="username">Benutzername</label>
      <input id="username" name="username" autocomplete="username" required autofocus>
      <label for="password">Passwort</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required>
      <button type="submit">Anmelden</button>
    </form>
    ${showError ? '<p class="error">Benutzername oder Passwort ist falsch.</p>' : ''}
  </main>
</body>
</html>`

function sendLoginPage(res, status = 200, showError = false) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  })
  res.end(loginHtml(showError))
}

const defaultState = {
  entries: [
    {
      id: crypto.randomUUID(),
      category: 'Wohnung',
      name: 'Kaltmiete',
      amount: 950,
      interval: 'monthly',
      partner: 'Vermieter',
      website: 'https://example.com',
      startDate: '2025-01-01',
      endDate: '',
      noticeMonths: 3,
      notes: 'Monatlich zum 1. fällig',
      entryType: 'shared',
    },
    {
      id: crypto.randomUUID(),
      category: 'Nebenkosten',
      name: 'Nebenkosten',
      amount: 220,
      interval: 'monthly',
      partner: 'Hausverwaltung',
      website: 'https://example.com',
      startDate: '2025-01-01',
      endDate: '',
      noticeMonths: 0,
      notes: 'Vorauszahlung',
      entryType: 'shared',
    },
    {
      id: crypto.randomUUID(),
      category: 'Energie',
      name: 'Strom',
      amount: 89,
      interval: 'monthly',
      partner: 'Stromanbieter',
      website: 'https://example.com',
      startDate: '2025-02-01',
      endDate: '2027-01-31',
      noticeMonths: 1,
      notes: '',
      entryType: 'shared',
    },
    {
      id: crypto.randomUUID(),
      category: 'Energie',
      name: 'Gas',
      amount: 76,
      interval: 'monthly',
      partner: 'Gasanbieter',
      website: 'https://example.com',
      startDate: '2025-02-01',
      endDate: '2026-12-31',
      noticeMonths: 1,
      notes: '',
      entryType: 'shared',
    },
    {
      id: crypto.randomUUID(),
      category: 'Telekommunikation',
      name: 'Internet',
      amount: 44.99,
      interval: 'monthly',
      partner: 'Provider',
      website: 'https://example.com',
      startDate: '2025-03-01',
      endDate: '2027-02-28',
      noticeMonths: 3,
      notes: 'Glasfaser 250 Mbit',
      entryType: 'shared',
    },
  ],
  categories: ['Wohnung', 'Nebenkosten', 'Energie', 'Telekommunikation'],
  personCount: 1,
  netSalary: null,
}

function ensureState() {
  fs.mkdirSync(dataDir, { recursive: true })
  if (!fs.existsSync(dataFile)) {
    fs.writeFileSync(dataFile, JSON.stringify(defaultState, null, 2))
  }
}

function readState() {
  ensureState()
  try {
    const raw = fs.readFileSync(dataFile, 'utf8')
    const parsed = JSON.parse(raw)
    return {
      entries: Array.isArray(parsed.entries) ? parsed.entries : defaultState.entries,
      categories: Array.isArray(parsed.categories) ? parsed.categories : defaultState.categories,
      personCount: typeof parsed.personCount === 'number' ? parsed.personCount : defaultState.personCount,
      netSalary: typeof parsed.netSalary === 'number' && Number.isFinite(parsed.netSalary) && parsed.netSalary >= 0 ? parsed.netSalary : null,
    }
  } catch {
    return defaultState
  }
}

function writeState(state) {
  ensureState()
  fs.writeFileSync(dataFile, JSON.stringify(state, null, 2))
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(payload))
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath)
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.json': 'application/json; charset=utf-8',
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404)
      res.end('Not found')
      return
    }
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' })
    res.end(data)
  })
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)


  if (url.pathname === '/login' && req.method === 'GET') {
    if (isAuthenticated(req)) {
      res.writeHead(303, { Location: '/', 'Cache-Control': 'no-store' })
      res.end()
      return
    }
    return sendLoginPage(res)
  }

  if (url.pathname === '/login' && req.method === 'POST') {
    const chunks = []
    let size = 0
    let tooLarge = false
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 8192) {
        tooLarge = true
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      if (tooLarge) {
        res.writeHead(413, { 'Cache-Control': 'no-store' })
        res.end('Request too large')
        return
      }
      const fields = new URLSearchParams(Buffer.concat(chunks).toString('utf8'))
      if (!safeEqual(fields.get('username'), authUsername) || !safeEqual(fields.get('password'), authPassword)) {
        return sendLoginPage(res, 401, true)
      }
      res.writeHead(303, {
        Location: '/',
        'Set-Cookie': makeSessionCookie(),
        'Cache-Control': 'no-store',
      })
      res.end()
    })
    return
  }

  if (url.pathname === '/logout' && req.method === 'POST') {
    const secure = sessionCookieSecure ? '; Secure' : ''
    res.writeHead(303, {
      Location: '/login',
      'Set-Cookie': `${cookieName}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`,
      'Cache-Control': 'no-store',
    })
    res.end()
    return
  }

  if (!isAuthenticated(req)) {
    if (url.pathname.startsWith('/api/')) {
      return sendJson(res, 401, { error: 'authentication_required' })
    }
    res.writeHead(303, { Location: '/login', 'Cache-Control': 'no-store' })
    res.end()
    return
  }

  if (url.pathname === '/api/state' && req.method === 'GET') {
    return sendJson(res, 200, readState())
  }

  if (url.pathname === '/api/state' && req.method === 'POST') {
    let body = ''
    req.on('data', (chunk) => {
      body += chunk
    })
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}')
        const nextState = {
          entries: Array.isArray(parsed.entries) ? parsed.entries : [],
          categories: Array.isArray(parsed.categories) ? parsed.categories : [],
          personCount: typeof parsed.personCount === 'number' ? parsed.personCount : 1,
          netSalary: typeof parsed.netSalary === 'number' && Number.isFinite(parsed.netSalary) && parsed.netSalary >= 0 ? parsed.netSalary : null,
        }
        writeState(nextState)
        sendJson(res, 200, { ok: true })
      } catch {
        sendJson(res, 400, { ok: false, error: 'invalid_json' })
      }
    })
    return
  }

  let requestedPath = url.pathname === '/' ? '/index.html' : url.pathname
  const filePath = path.join(distDir, requestedPath)

  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    return sendFile(res, filePath)
  }

  return sendFile(res, path.join(distDir, 'index.html'))
})

server.listen(port, host, () => {
  console.log(`Kosten-Überblick läuft auf http://${host}:${port}`)
})
