import { randomBytes } from 'node:crypto'
import { readFile, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const DEFAULT_BASE_URL = 'https://vsi.esdm.go.id/data/api'
const REQUEST_TIMEOUT_MS = 8000
const MS_PER_DAY = 86_400_000
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TOKEN_VALUE_PATTERN = /^[\x21-\x7E]+$/
const EXPIRED_AT_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])
const DEFAULT_ENV_FILE_PATH = fileURLToPath(new URL('../.env', import.meta.url))

export function printUsage(logFn = console.log) {
  logFn(`Penggunaan: npm run magma:gettoken [-- [opsi]]

Opsi:
  --check       Periksa status MAGMA_API_TOKEN di .env tanpa memanggil API
  --force       Paksa login ulang dan perbarui token di .env
  -h, --help    Tampilkan bantuan ini`)
}

export function parseArgs(argv) {
  const options = {
    force: false,
    check: false,
    help: false
  }

  for (const arg of argv) {
    if (arg === '--force') {
      options.force = true
    } else if (arg === '--check') {
      options.check = true
    } else if (arg === '--help' || arg === '-h') {
      options.help = true
    } else {
      throw new Error(`Opsi tidak dikenal: ${arg}`)
    }
  }

  if (options.check && options.force) {
    throw new Error('Opsi --check dan --force tidak dapat digunakan bersamaan.')
  }

  return options
}

function parseQuotedEnvValue(rawValue, quoteChar) {
  let result = ''
  let i = 1

  while (i < rawValue.length) {
    const ch = rawValue[i]
    if (quoteChar === '"' && ch === '\\' && i + 1 < rawValue.length) {
      const next = rawValue[i + 1]
      if (next === '"' || next === '\\') {
        result += next
        i += 2
        continue
      }
    }

    if (ch === quoteChar) {
      const remainder = rawValue.slice(i + 1).trim()
      if (remainder === '' || remainder.startsWith('#')) {
        return result
      }
      return rawValue
    }

    result += ch
    i += 1
  }

  return rawValue
}

/**
 * @param {string} content
 * @returns {Record<string, string>}
 */
export function parseEnvContent(content) {
  const values = {}
  const lines = content.split(/\r?\n/)

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed || trimmed.startsWith('#')) {
      continue
    }

    const line = trimmed.replace(/^export\s+/, '')
    const eqIndex = line.indexOf('=')
    if (eqIndex <= 0) {
      continue
    }

    const key = line.slice(0, eqIndex).trim()
    const rawValue = line.slice(eqIndex + 1).trim()

    let value
    if (rawValue.startsWith('"')) {
      value = parseQuotedEnvValue(rawValue, '"')
    } else if (rawValue.startsWith("'")) {
      value = parseQuotedEnvValue(rawValue, "'")
    } else {
      value = rawValue.replace(/\s+#.*$/, '').trim()
    }

    values[key] = value
  }

  return values
}

export async function readEnvFile(filePath) {
  try {
    const content = await readFile(filePath, 'utf8')
    return {
      exists: true,
      content,
      values: parseEnvContent(content)
    }
  } catch (err) {
    if (err && typeof err === 'object' && err.code === 'ENOENT') {
      return {
        exists: false,
        content: '',
        values: {}
      }
    }
    throw err
  }
}

export function resolveEnvValue(fileValues, key, env = process.env) {
  const fromFile = fileValues[key]
  if (typeof fromFile === 'string' && fromFile.trim().length > 0) {
    return fromFile.trim()
  }

  const fromProcess = env[key]
  if (typeof fromProcess === 'string' && fromProcess.trim().length > 0) {
    return fromProcess.trim()
  }

  return ''
}

export function formatEnvValue(value) {
  if (/[\r\n\0]/.test(value)) {
    throw new Error('Nilai environment variable tidak boleh mengandung baris baru atau karakter null.')
  }

  if (/[\s#"\\']/.test(value)) {
    const escaped = value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    return `"${escaped}"`
  }

  return value
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export async function upsertEnvFile(filePath, existingContent, updates) {
  const eol = existingContent.includes('\r\n') ? '\r\n' : '\n'
  const lines = existingContent.length > 0 ? existingContent.split(/\r?\n/) : []

  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop()
  }

  const updateEntries = Object.entries(updates).map(([key, value]) => ({
    key,
    formatted: `${key}=${formatEnvValue(value)}`,
    pattern: new RegExp(`^\\s*(?:export\\s+)?${escapeRegExp(key)}\\s*=`)
  }))
  const written = new Set()
  const updatedLines = []

  for (const line of lines) {
    const matched = updateEntries.find((entry) => entry.pattern.test(line))
    if (!matched) {
      updatedLines.push(line)
      continue
    }

    // Deduplicate managed keys so stale duplicate entries cannot shadow updated values.
    if (!written.has(matched.key)) {
      written.add(matched.key)
      updatedLines.push(matched.formatted)
    }
  }

  for (const entry of updateEntries) {
    if (!written.has(entry.key)) {
      updatedLines.push(entry.formatted)
    }
  }

  const nextContent = `${updatedLines.join(eol)}${eol}`
  const tempPath = `${filePath}.tmp.${process.pid}.${randomBytes(8).toString('hex')}`

  try {
    await writeFile(tempPath, nextContent, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    try {
      await rename(tempPath, filePath)
    } catch (err) {
      if (err && typeof err === 'object' && (err.code === 'EPERM' || err.code === 'EXDEV')) {
        await writeFile(filePath, nextContent, { encoding: 'utf8', mode: 0o600 })
      } else {
        throw err
      }
    }
  } finally {
    await unlink(tempPath).catch(() => {})
  }
}

// MAGMA Open API v2 date-only / midnight expired_at values remain valid until
// the end of that calendar day: 00:00:00 UTC (07:00 WIB) on the following day.
export function parseExpiryUtcMs(expiredAt) {
  if (typeof expiredAt !== 'string') {
    return null
  }

  const match = EXPIRED_AT_PATTERN.exec(expiredAt.trim())
  if (!match) {
    return null
  }

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const checkDate = new Date(Date.UTC(year, month - 1, day))

  if (
    checkDate.getUTCFullYear() !== year ||
    checkDate.getUTCMonth() !== month - 1 ||
    checkDate.getUTCDate() !== day
  ) {
    return null
  }

  const hasTime = match[4] !== undefined
  if (!hasTime) {
    return Date.UTC(year, month - 1, day + 1, 0, 0, 0)
  }

  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = Number(match[6])
  if (hour > 23 || minute > 59 || second > 59) {
    return null
  }

  const tz = match[7] || ''
  if (tz && tz !== 'Z') {
    const tzHours = Number(tz.slice(1, 3))
    const tzMinutes = Number(tz.slice(4, 6))
    if (tzHours > 23 || tzMinutes > 59) {
      return null
    }
  }

  if (hour === 0 && minute === 0 && second === 0 && !tz) {
    return Date.UTC(year, month - 1, day + 1, 0, 0, 0)
  }

  if (tz) {
    const parsedMs = Date.parse(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}${tz}`)
    return Number.isNaN(parsedMs) ? null : parsedMs
  }

  return Date.UTC(year, month - 1, day, hour, minute, second)
}

export function getRemainingDays(expiryUtcMs, nowMs = Date.now()) {
  return Math.max(0, Math.ceil((expiryUtcMs - nowMs) / MS_PER_DAY))
}

function maskToken(token) {
  if (token.length >= 8) {
    return `***${token.slice(-4)}`
  }
  return '[disembunyikan]'
}

export function validateBaseUrl(rawBaseUrl) {
  const cleaned = rawBaseUrl.trim().replace(/\/+$/, '')
  let parsed

  try {
    parsed = new URL(cleaned)
  } catch {
    throw new Error('MAGMA_API_BASE_URL bukan URL yang valid.')
  }

  if (parsed.search || parsed.hash) {
    throw new Error('MAGMA_API_BASE_URL tidak boleh berisi query string atau fragment.')
  }

  const isHttps = parsed.protocol === 'https:'
  const isLoopbackHttp = parsed.protocol === 'http:' && LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())

  if (!isHttps && !isLoopbackHttp) {
    throw new Error('MAGMA_API_BASE_URL harus menggunakan https (http hanya diizinkan untuk localhost/loopback).')
  }

  return cleaned
}

function isTimeoutError(err) {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'name' in err &&
      (err.name === 'TimeoutError' || err.name === 'AbortError')
  )
}

async function parseJsonSafely(response) {
  try {
    return await response.json()
  } catch (err) {
    if (isTimeoutError(err)) {
      throw err
    }
    return null
  }
}

export function handleCheckCommand(
  existingToken,
  existingExpiresAt,
  { now = () => Date.now(), stdout = console.log, stderr = console.error } = {}
) {
  if (!existingToken) {
    stderr('MAGMA_API_TOKEN belum tersedia di .env.')
    return 1
  }

  const expiryUtcMs = parseExpiryUtcMs(existingExpiresAt)
  if (expiryUtcMs === null) {
    stderr('MAGMA_API_TOKEN tersedia, tetapi MAGMA_API_TOKEN_EXPIRES_AT tidak ada atau tidak valid.')
    return 1
  }

  const nowMs = now()
  if (nowMs < expiryUtcMs) {
    const remainingDays = getRemainingDays(expiryUtcMs, nowMs)
    stdout(
      `Token MAGMA (${maskToken(existingToken)}) masih berlaku hingga ${existingExpiresAt} (sisa sekitar ${remainingDays} hari).`
    )
    return 0
  }

  stderr(`Token MAGMA (${maskToken(existingToken)}) sudah kedaluwarsa (${existingExpiresAt}).`)
  return 1
}

function formatRetryAfterMessage(retryAfter) {
  if (!retryAfter || !retryAfter.trim()) {
    return ''
  }

  const trimmed = retryAfter.trim()
  if (/^\d+$/.test(trimmed)) {
    return ` Coba lagi setelah ${trimmed} detik (header Retry-After).`
  }

  return ` Coba lagi setelah ${trimmed} (header Retry-After).`
}

export async function runMagmaGetToken({
  argv = process.argv.slice(2),
  envFilePath = DEFAULT_ENV_FILE_PATH,
  env = process.env,
  fetchImpl = fetch,
  now = () => Date.now(),
  stdout = console.log,
  stderr = console.error
} = {}) {
  let options
  try {
    options = parseArgs(argv)
  } catch (err) {
    stderr(err instanceof Error ? err.message : 'Argumen tidak valid.')
    printUsage(stdout)
    return 1
  }

  if (options.help) {
    printUsage(stdout)
    return 0
  }

  const envFile = await readEnvFile(envFilePath)
  const existingToken = typeof envFile.values.MAGMA_API_TOKEN === 'string'
    ? envFile.values.MAGMA_API_TOKEN.trim()
    : ''
  const existingExpiresAt = typeof envFile.values.MAGMA_API_TOKEN_EXPIRES_AT === 'string'
    ? envFile.values.MAGMA_API_TOKEN_EXPIRES_AT.trim()
    : ''

  if (options.check) {
    return handleCheckCommand(existingToken, existingExpiresAt, { now, stdout, stderr })
  }

  if (!options.force && existingToken) {
    const expiryUtcMs = parseExpiryUtcMs(existingExpiresAt)
    const nowMs = now()

    if (expiryUtcMs !== null && nowMs < expiryUtcMs) {
      const remainingDays = getRemainingDays(expiryUtcMs, nowMs)
      stdout(
        `Token MAGMA (${maskToken(existingToken)}) masih berlaku hingga ${existingExpiresAt} (sisa sekitar ${remainingDays} hari). Permintaan login dilewati untuk menjaga kuota 1 kali per jam. Gunakan --force jika perlu memperbarui token.`
      )
      return 0
    }

    if (expiryUtcMs === null) {
      stderr(
        'MAGMA_API_TOKEN sudah ada di .env tanpa nilai MAGMA_API_TOKEN_EXPIRES_AT yang valid. Permintaan login dilewati agar tidak terkena batas permintaan login. Jalankan dengan --force untuk memperbarui token.'
      )
      return 1
    }
  }

  let baseUrl
  try {
    const rawBaseUrl = resolveEnvValue(envFile.values, 'MAGMA_API_BASE_URL', env) || DEFAULT_BASE_URL
    baseUrl = validateBaseUrl(rawBaseUrl)
  } catch (err) {
    stderr(err instanceof Error ? err.message : 'MAGMA_API_BASE_URL tidak valid.')
    return 1
  }

  const appId = resolveEnvValue(envFile.values, 'MAGMA_APP_ID', env)
  const secretKey = resolveEnvValue(envFile.values, 'MAGMA_SECRET_KEY', env)

  if (!appId || !UUID_PATTERN.test(appId)) {
    stderr('MAGMA_APP_ID belum diisi atau bukan format UUID yang valid. Periksa berkas .env.')
    return 1
  }

  if (!secretKey) {
    stderr('MAGMA_SECRET_KEY belum diisi. Periksa berkas .env.')
    return 1
  }

  const loginUrl = new URL(baseUrl)
  loginUrl.pathname = `${loginUrl.pathname.replace(/\/+$/, '')}/login/stakeholder`
  loginUrl.searchParams.set('app_id', appId)
  loginUrl.searchParams.set('secret_key', secretKey)

  let response
  try {
    response = await fetchImpl(loginUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json'
      },
      redirect: 'manual',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    })
  } catch (err) {
    if (isTimeoutError(err)) {
      stderr(`Permintaan login MAGMA melebihi batas waktu ${REQUEST_TIMEOUT_MS / 1000} detik. Berkas .env tidak diubah.`)
    } else {
      stderr('Permintaan login MAGMA gagal karena gangguan jaringan. Berkas .env tidak diubah.')
    }
    return 1
  }

  if (response.status >= 300 && response.status < 400) {
    stderr(`Permintaan login MAGMA ditolak karena server mengembalikan redirect (${response.status}). Berkas .env tidak diubah.`)
    return 1
  }

  if (response.status === 401) {
    stderr(
      'Login ditolak (401): MAGMA_APP_ID atau MAGMA_SECRET_KEY tidak cocok. Perhatikan batas 10 percobaan gagal per jam.'
    )
    return 1
  }

  if (response.status === 403) {
    stderr('Login ditolak (403): app_id nonaktif atau sudah melewati masa berlaku.')
    return 1
  }

  if (response.status === 429) {
    const waitInfo = formatRetryAfterMessage(response.headers.get('retry-after'))
    stderr(`Batas permintaan login tercapai (429).${waitInfo} Script tidak melakukan retry otomatis.`)
    return 1
  }

  if (!response.ok) {
    stderr(`Login MAGMA gagal dengan status HTTP ${response.status}. Berkas .env tidak diubah.`)
    return 1
  }

  let payload
  try {
    payload = await parseJsonSafely(response)
  } catch (err) {
    if (isTimeoutError(err)) {
      stderr(`Permintaan login MAGMA melebihi batas waktu ${REQUEST_TIMEOUT_MS / 1000} detik. Berkas .env tidak diubah.`)
      return 1
    }
    throw err
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.token !== 'string' ||
    !TOKEN_VALUE_PATTERN.test(payload.token) ||
    typeof payload.expired_at !== 'string' ||
    payload.expired_at.trim().length === 0
  ) {
    stderr('Respons login MAGMA tidak memiliki field token dan expired_at yang valid. Berkas .env tidak diubah.')
    return 1
  }

  const token = payload.token
  const expiredAt = payload.expired_at.trim()

  if (parseExpiryUtcMs(expiredAt) === null) {
    stderr('Format expired_at pada respons login MAGMA tidak valid. Berkas .env tidak diubah.')
    return 1
  }

  await upsertEnvFile(envFilePath, envFile.content, {
    MAGMA_API_TOKEN: token,
    MAGMA_API_TOKEN_EXPIRES_AT: expiredAt
  })

  const daysInfo =
    typeof payload.days_remaining === 'number' && Number.isFinite(payload.days_remaining)
      ? `, days_remaining: ${payload.days_remaining}`
      : ''

  stdout(
    `Token MAGMA (${maskToken(token)}) berhasil disimpan ke .env (expired_at: ${expiredAt}${daysInfo}).`
  )
  return 0
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  runMagmaGetToken()
    .then((exitCode) => {
      process.exitCode = exitCode
    })
    .catch((err) => {
      const message = err instanceof Error ? err.message : 'Terjadi kesalahan yang tidak terduga.'
      console.error(`Gagal menjalankan script token MAGMA: ${message}`)
      process.exitCode = 1
    })
}
