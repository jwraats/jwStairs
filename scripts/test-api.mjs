import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'

// Run a Release build in an isolated working directory so the test never opens
// the controller database or sends commands to a running controller.
const bin = resolve(import.meta.dirname, '../JW.Stairs/bin/Release/net11.0')
const trusted = 'https://studio.example'
const foreign = 'https://untrusted.example'

async function startApi(t, args = []) {
  const cwd = await mkdtemp(join(tmpdir(), 'jwstairs-test-'))
  const server = spawn('dotnet', [
    join(bin, 'JW.Stairs.dll'), '--contentRoot', bin, '--urls', 'http://127.0.0.1:0',
    '--JWStairs:SimulateSpi=true', '--JWStairs:LedCount=710', ...args,
  ], { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] })
  const exited = once(server, 'exit')
  t.after(async () => {
    server.kill()
    await exited
    await rm(cwd, { recursive: true, force: true, maxRetries: 3 })
  })
  const lines = createInterface({ input: server.stdout })
  for await (const line of lines) {
    const url = line.match(/Now listening on: (http:\/\/127\.0\.0\.1:\d+)/)
    if (url) return url[1]
  }
  throw new Error('API exited before listening. Run dotnet build -c Release first.')
}

test('default browser policy protects writes and playback while allowing local clients', async t => {
  const api = await startApi(t)
  const read = await fetch(api + '/shows', { headers: { Origin: foreign } })
  assert.equal(read.headers.get('access-control-allow-origin'), null)
  const play = api + '/animation/color?color=000000'
  for (const headers of [{ Origin: foreign }, { Origin: 'null' }, { Referer: foreign + '/' },
    { 'Sec-Fetch-Site': 'cross-site' }]) {
    assert.equal((await fetch(play, { headers })).status, 403)
  }
  assert.equal((await fetch(play)).status, 200)
  assert.equal((await fetch(play, { headers: { Referer: api + '/' } })).status, 200)
  const post = (path, body, origin = api) => fetch(api + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify(body),
  })
  assert.equal((await post('/scenes', { name: 'foreign' }, foreign)).status, 403)
  assert.equal((await post('/scenes', { name: '   ' })).status, 400)
  assert.equal((await post('/scenes', { name: 'a'.repeat(129) })).status, 400)
  const created = await post('/scenes', { name: 'test' })
  assert.equal(created.status, 201)
  const scene = '/scenes/' + (await created.json()).id
  const frames = scene + '/frames'
  for (const batch of [Array.from({ length: 1025 }, (_, orderNr) => ({ orderNr })),
    Array.from({ length: 353 }, (_, orderNr) => ({ orderNr, leds: null }))]) {
    assert.equal((await post(frames, batch)).status, 400)
  }
  assert.deepEqual(await (await fetch(api + frames)).json(), [])
  assert.equal((await post(frames, [{ orderNr: 1, leds: null }])).status, 201)
  assert.equal((await (await fetch(api + frames)).json())[0].leds.length, 710)
  const preview = await fetch(api + scene + '/preview.gif')
  assert.equal(preview.headers.get('content-type'), 'image/gif')
  assert.equal(Buffer.from(await preview.arrayBuffer()).toString('ascii', 0, 3), 'GIF')
})

test('a configured frontend can preflight and play shows', async t => {
  const api = await startApi(t, ['--AllowedCorsOrigins:0=' + trusted])
  const response = await fetch(api + '/scenes', {
    method: 'OPTIONS',
    headers: { Origin: trusted, 'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type' },
  })
  assert.equal(response.status, 204)
  assert.equal(response.headers.get('access-control-allow-origin'), trusted)
  const play = api + '/animation/color?color=000000'
  assert.equal((await fetch(play, { headers: { Origin: trusted } })).status, 200)
  assert.equal((await fetch(play, { headers: { Origin: foreign } })).status, 403)
})
