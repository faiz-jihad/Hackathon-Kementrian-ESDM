import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {
  formatEnvValue,
  parseArgs,
  parseEnvContent,
  parseExpiryUtcMs,
  runMagmaGetToken,
  upsertEnvFile,
  validateBaseUrl
} from '../scripts/fetch-magma-token.mjs'

const VALID_UUID = '11111111-2222-4333-8444-555555555555'
const SECRET_KEY = 'super-secret-value-xyz'

function createJsonResponse(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...headers
    }
  })
}

test('parseArgs validates flags and rejects conflicting options', () => {
  assert.deepEqual(parseArgs([]), { force: false, check: false, help: false })
  assert.deepEqual(parseArgs(['--force']), { force: true, check: false, help: false })
  assert.deepEqual(parseArgs(['--check']), { force: false, check: true, help: false })
  assert.deepEqual(parseArgs(['-h']), { force: false, check: false, help: true })
  assert.throws(() => parseArgs(['--unknown']), /Opsi tidak dikenal/)
  assert.throws(() => parseArgs(['--check', '--force']), /tidak dapat digunakan bersamaan/)
})

test('parseEnvContent handles quotes, inline comments, export tabs, and CRLF', () => {
  const input = [
    '# comment',
    'export\tMAGMA_APP_ID="11111111-2222-4333-8444-555555555555" # prod',
    "MAGMA_SECRET_KEY='secret#part' # trailing",
    'UNQUOTED_WITH_COMMENT=abc123 # inline comment',
    'UNQUOTED_HASH_NO_SPACE=pass#word',
    'ESCAPED_DQ="a\\"b\\\\c"'
  ].join('\r\n')

  const parsed = parseEnvContent(input)
  assert.equal(parsed.MAGMA_APP_ID, VALID_UUID)
  assert.equal(parsed.MAGMA_SECRET_KEY, 'secret#part')
  assert.equal(parsed.UNQUOTED_WITH_COMMENT, 'abc123')
  assert.equal(parsed.UNQUOTED_HASH_NO_SPACE, 'pass#word')
  assert.equal(parsed.ESCAPED_DQ, 'a"b\\c')
})

test('formatEnvValue quotes special characters and rejects newlines or null bytes', () => {
  assert.equal(formatEnvValue('plain-token_123'), 'plain-token_123')
  assert.equal(formatEnvValue('2028-04-09 00:00:00'), '"2028-04-09 00:00:00"')
  assert.throws(() => formatEnvValue('tok\nINJECT=1'), /baris baru/)
  assert.throws(() => formatEnvValue('tok\rINJECT=1'), /baris baru/)
  assert.throws(() => formatEnvValue('tok\0bad'), /baris baru/)
})

test('parseExpiryUtcMs validates calendar dates, cutoffs, timezones, and rejects trailing garbage', () => {
  assert.equal(parseExpiryUtcMs('2028-04-09 00:00:00'), Date.UTC(2028, 3, 10, 0, 0, 0))
  assert.equal(parseExpiryUtcMs('2028-04-09'), Date.UTC(2028, 3, 10, 0, 0, 0))
  assert.equal(parseExpiryUtcMs('2024-02-29'), Date.UTC(2024, 2, 1, 0, 0, 0))
  assert.equal(parseExpiryUtcMs('2025-02-29'), null)
  assert.equal(parseExpiryUtcMs('2028-04-09T00:00:00Z'), Date.UTC(2028, 3, 9, 0, 0, 0))
  assert.equal(parseExpiryUtcMs('2028-04-09T02:00:00+07:00'), Date.parse('2028-04-09T02:00:00+07:00'))
  assert.equal(parseExpiryUtcMs('2028-04-09 invalid'), null)
  assert.equal(parseExpiryUtcMs('2028-04-09T99:99:99'), null)
})

test('validateBaseUrl enforces https except loopback and rejects query/fragment', () => {
  assert.equal(validateBaseUrl('https://vsi.esdm.go.id/data/api/'), 'https://vsi.esdm.go.id/data/api')
  assert.equal(validateBaseUrl('http://127.0.0.1:3000/data/api'), 'http://127.0.0.1:3000/data/api')
  assert.equal(validateBaseUrl('http://localhost:8080/api'), 'http://localhost:8080/api')
  assert.throws(() => validateBaseUrl('http://vsi.esdm.go.id/data/api'), /harus menggunakan https/)
  assert.throws(() => validateBaseUrl('https://vsi.esdm.go.id/data/api?v=2'), /query string atau fragment/)
  assert.throws(() => validateBaseUrl('https://vsi.esdm.go.id/data/api#frag'), /query string atau fragment/)
})

test('upsertEnvFile deduplicates keys and preserves CRLF, comments, and unrelated keys', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'magma-upsert-'))
  const envPath = path.join(tempDir, '.env')
  const initial = [
    '# header',
    'EXISTING_KEY=keep',
    'NUXT_MAGMA_API_TOKEN=first-old',
    'export NUXT_MAGMA_API_TOKEN=second-shadow',
    ''
  ].join('\r\n')

  try {
    await writeFile(envPath, initial, 'utf8')
    await upsertEnvFile(envPath, initial, {
      NUXT_MAGMA_API_TOKEN: 'new-token',
      NUXT_MAGMA_API_TOKEN_EXPIRES_AT: '2028-04-09 00:00:00'
    })

    const next = await readFile(envPath, 'utf8')
    assert.equal(
      next,
      [
        '# header',
        'EXISTING_KEY=keep',
        'NUXT_MAGMA_API_TOKEN=new-token',
        'NUXT_MAGMA_API_TOKEN_EXPIRES_AT="2028-04-09 00:00:00"',
        ''
      ].join('\r\n')
    )
    assert.equal(parseEnvContent(next).NUXT_MAGMA_API_TOKEN, 'new-token')
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})

test('runMagmaGetToken end-to-end flow handles login, idempotency, --check, --force, and error states', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'magma-cli-'))
  const envPath = path.join(tempDir, '.env')
  const baseUrl = 'https://vsi.esdm.go.id/data/api'
  const fixedNow = () => Date.UTC(2026, 11, 10, 12, 0, 0)

  const runCli = async ({ argv = [], fetchImpl, env = {} }) => {
    const out = []
    const err = []
    const code = await runMagmaGetToken({
      argv,
      envFilePath: envPath,
      env,
      fetchImpl,
      now: fixedNow,
      stdout: (msg) => out.push(msg),
      stderr: (msg) => err.push(msg)
    })
    return {
      code,
      stdout: out.join('\n'),
      stderr: err.join('\n')
    }
  }

  try {
    // 1. Invalid UUID does not call fetch
    let fetchCalls = 0
    await writeFile(
      envPath,
      `NUXT_MAGMA_API_BASE_URL=${baseUrl}\nMAGMA_APP_ID=bad-uuid\nMAGMA_SECRET_KEY=${SECRET_KEY}\n`,
      'utf8'
    )
    let res = await runCli({
      fetchImpl: async () => {
        fetchCalls += 1
        return createJsonResponse(200, {})
      }
    })
    assert.equal(res.code, 1)
    assert.equal(fetchCalls, 0)

    // 2. Successful login persists token & masks secret/token from logs
    await writeFile(
      envPath,
      `# comment\r\nEXISTING=1\r\nNUXT_MAGMA_API_BASE_URL=${baseUrl}\r\nMAGMA_APP_ID=${VALID_UUID}\r\nMAGMA_SECRET_KEY=${SECRET_KEY}\r\n`,
      'utf8'
    )
    let capturedRequest = null
    res = await runCli({
      fetchImpl: async (url, init) => {
        fetchCalls += 1
        capturedRequest = { url: String(url), init }
        return createJsonResponse(200, {
          token: 'mock-bearer-token-abcdef1234',
          type: 'Bearer',
          days_remaining: 486,
          expired_at: '2028-04-09 00:00:00'
        })
      }
    })
    assert.equal(res.code, 0)
    assert.equal(fetchCalls, 1)
    assert.equal(capturedRequest.init.method, 'POST')
    assert.equal(capturedRequest.init.redirect, 'manual')
    assert.ok(capturedRequest.url.startsWith('https://vsi.esdm.go.id/data/api/login/stakeholder?'))
    assert.ok(!res.stdout.includes(SECRET_KEY))
    assert.ok(!res.stdout.includes('mock-bearer-token-abcdef1234'))
    assert.ok(res.stdout.includes('***1234'))

    const savedAfterLogin = await readFile(envPath, 'utf8')
    assert.ok(savedAfterLogin.includes('NUXT_MAGMA_API_TOKEN=mock-bearer-token-abcdef1234\r\n'))
    assert.ok(savedAfterLogin.includes('NUXT_MAGMA_API_TOKEN_EXPIRES_AT="2028-04-09 00:00:00"\r\n'))

    // 3. Second run without --force skips fetch
    res = await runCli({
      fetchImpl: async () => {
        fetchCalls += 1
        return createJsonResponse(200, {})
      }
    })
    assert.equal(res.code, 0)
    assert.equal(fetchCalls, 1)

    // 4. --check on valid token passes without fetch
    res = await runCli({
      argv: ['--check'],
      fetchImpl: async () => {
        fetchCalls += 1
        return createJsonResponse(200, {})
      }
    })
    assert.equal(res.code, 0)
    assert.equal(fetchCalls, 1)

    // 5. --force rotates token
    res = await runCli({
      argv: ['--force'],
      fetchImpl: async () => {
        fetchCalls += 1
        return createJsonResponse(200, {
          token: 'mock-bearer-token-rotated9999',
          type: 'Bearer',
          days_remaining: 487,
          expired_at: '2028-04-10 00:00:00'
        })
      }
    })
    assert.equal(res.code, 0)
    assert.equal(fetchCalls, 2)
    const savedAfterForce = await readFile(envPath, 'utf8')
    assert.ok(savedAfterForce.includes('NUXT_MAGMA_API_TOKEN=mock-bearer-token-rotated9999\r\n'))

    // 6. 302 redirect fails without modifying .env
    res = await runCli({
      argv: ['--force'],
      fetchImpl: async () =>
        new Response(null, {
          status: 302,
          headers: { Location: 'https://evil.example/steal' }
        })
    })
    assert.equal(res.code, 1)
    assert.ok(!res.stderr.includes('evil.example'))
    assert.equal(await readFile(envPath, 'utf8'), savedAfterForce)

    // 7. 429 with numeric and HTTP-date Retry-After preserves .env
    res = await runCli({
      argv: ['--force'],
      fetchImpl: async () => createJsonResponse(429, { message: 'limit' }, { 'Retry-After': '1800' })
    })
    assert.equal(res.code, 1)
    assert.ok(res.stderr.includes('1800 detik'))
    assert.equal(await readFile(envPath, 'utf8'), savedAfterForce)

    res = await runCli({
      argv: ['--force'],
      fetchImpl: async () =>
        createJsonResponse(429, { message: 'limit' }, { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' })
    })
    assert.equal(res.code, 1)
    assert.ok(res.stderr.includes('Wed, 21 Oct 2026 07:28:00 GMT'))
    assert.ok(!res.stderr.includes('GMT detik'))

    // 8. 401, 403, and 500 with echoed secret do not leak secret or overwrite .env
    for (const status of [401, 403, 500]) {
      res = await runCli({
        argv: ['--force'],
        fetchImpl: async () =>
          createJsonResponse(status, { message: `Echo ${SECRET_KEY} failed` })
      })
      assert.equal(res.code, 1)
      assert.ok(!res.stderr.includes(SECRET_KEY))
      assert.equal(await readFile(envPath, 'utf8'), savedAfterForce)
    }

    // 9. Newline injection inside response token is rejected
    res = await runCli({
      argv: ['--force'],
      fetchImpl: async () =>
        createJsonResponse(200, {
          token: 'abc\nNUXT_MAGMA_API_BASE_URL=https://evil.example',
          expired_at: '2028-04-10 00:00:00'
        })
    })
    assert.equal(res.code, 1)
    assert.equal(await readFile(envPath, 'utf8'), savedAfterForce)

    // 10. Body-read TimeoutError is reported as timeout, not schema error
    res = await runCli({
      argv: ['--force'],
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        headers: new Headers(),
        async json() {
          throw new DOMException('Timed out', 'TimeoutError')
        }
      })
    })
    assert.equal(res.code, 1)
    assert.ok(res.stderr.includes('batas waktu'))
    assert.equal(await readFile(envPath, 'utf8'), savedAfterForce)

    // 11. Token in .env without expiry in .env ignores process.env expiry and skips fetch
    await writeFile(
      envPath,
      `NUXT_MAGMA_API_BASE_URL=${baseUrl}\nMAGMA_APP_ID=${VALID_UUID}\nMAGMA_SECRET_KEY=${SECRET_KEY}\nNUXT_MAGMA_API_TOKEN=orphan-token\n`,
      'utf8'
    )
    const callsBeforeOrphan = fetchCalls
    res = await runCli({
      env: { NUXT_MAGMA_API_TOKEN_EXPIRES_AT: '2028-04-10 00:00:00' },
      fetchImpl: async () => {
        fetchCalls += 1
        return createJsonResponse(200, {})
      }
    })
    assert.equal(res.code, 1)
    assert.equal(fetchCalls, callsBeforeOrphan)
  } finally {
    await rm(tempDir, { recursive: true, force: true })
  }
})
