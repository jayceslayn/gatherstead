import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Follow the actual installed Nitro -> NFT -> node-pre-gyp graph, including its pnpm patch.
let resolveFrom = createRequire(import.meta.url)
for (const name of ['@nuxt/nitro-server', 'nitropack', '@vercel/nft', '@mapbox/node-pre-gyp']) {
  resolveFrom = createRequire(resolveFrom.resolve(`${name}/package.json`))
}
const versioning = resolveFrom('./lib/util/versioning.js') as {
  evaluate: (...args: unknown[]) => Record<string, unknown>
}
const s3Setup = resolveFrom('./lib/util/s3_setup.js') as {
  detect: (...args: unknown[]) => Record<string, string>
  get_s3: (...args: unknown[]) => unknown
}
const tar = resolveFrom('tar') as {
  create: (options: { cwd: string, file: string, gzip: boolean }, files: string[]) => Promise<void>
  extract: (options: { cwd: string, file: string, strip: number }) => Promise<void>
}

type Operation = (gyp: object, argv: string[], callback: (error?: Error | null) => void) => void
const install = resolveFrom('./lib/install.js') as Operation
const pack = resolveFrom('./lib/package.js') as Operation
const testpackage = resolveFrom('./lib/testpackage.js') as Operation
const gyp = { package_json: { name: 'tar-compat-fixture', version: '1.0.0' }, opts: {}, todo: [] }
const invoke = (operation: Operation) => new Promise<void>((resolve, reject) => {
  operation(gyp, [], error => error ? reject(error) : resolve())
})

describe('node-pre-gyp tar 8 compatibility', () => {
  let root: string
  let archive: string
  let target: string
  let payload: Buffer

  beforeEach(async () => {
    vi.stubEnv('http_proxy', '')
    vi.stubEnv('HTTP_PROXY', '')
    vi.stubEnv('npm_config_proxy', '')
    root = await mkdtemp(join(tmpdir(), 'gatherstead-tar-compat-'))
    const source = join(root, 'source')
    await mkdir(join(source, 'package'), { recursive: true })
    await writeFile(join(source, 'package', 'addon.node'), 'fixture binary')
    archive = join(root, 'fixture.tgz')
    await tar.create({ cwd: source, file: archive, gzip: true }, ['package'])
    payload = await readFile(archive)
    target = join(root, 'output')
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
    await rm(root, { recursive: true, force: true })
  })

  it('installs a local archive and reports malformed archives', async () => {
    const options = { hosted_tarball: `file://${archive}`, module_path: target, module_name: 'addon' }
    vi.spyOn(versioning, 'evaluate').mockReturnValue(options)
    await invoke(install)
    expect(await readFile(join(target, 'addon.node'), 'utf8')).toBe('fixture binary')

    await writeFile(archive, 'not a tar archive')
    await rm(target, { recursive: true, force: true })
    await expect(invoke(install)).rejects.toThrow()
  })

  it('installs an HTTP archive and waits for extraction to finish', async () => {
    const server = createServer((_request, response) => response.end(payload))
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing HTTP fixture address')
      vi.spyOn(versioning, 'evaluate').mockReturnValue({
        hosted_tarball: `http://127.0.0.1:${address.port}/fixture.tgz`, module_path: target, module_name: 'addon',
      })
      await invoke(install)
      expect(await readFile(join(target, 'addon.node'), 'utf8')).toBe('fixture binary')
      payload = Buffer.from('not a tar archive')
      await rm(target, { recursive: true, force: true })
      await expect(invoke(install)).rejects.toThrow()
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    }
  })

  it('installs an authenticated S3 archive after a 403 response', async () => {
    const server = createServer((_request, response) => { response.statusCode = 403; response.end() })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const oldKey = process.env.AWS_ACCESS_KEY_ID
    const oldSecret = process.env.AWS_SECRET_ACCESS_KEY
    try {
      process.env.AWS_ACCESS_KEY_ID = 'fixture'
      process.env.AWS_SECRET_ACCESS_KEY = 'fixture'
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing HTTP fixture address')
      vi.spyOn(versioning, 'evaluate').mockReturnValue({
        hosted_tarball: `http://127.0.0.1:${address.port}/fixture.tgz`, module_path: target, module_name: 'addon',
        package_name: 'fixture.tgz',
      })
      vi.spyOn(s3Setup, 'detect').mockReturnValue({ prefix: '', bucket: 'fixture' })
      vi.spyOn(s3Setup, 'get_s3').mockReturnValue({
        getObject: (_options: unknown, callback: (error: null, data: { Body: Buffer }) => void) => callback(null, { Body: payload }),
      })
      await invoke(install)
      expect(await readFile(join(target, 'addon.node'), 'utf8')).toBe('fixture binary')
      payload = Buffer.from('not a tar archive')
      await rm(target, { recursive: true, force: true })
      await expect(invoke(install)).rejects.toThrow()
    } finally {
      if (oldKey === undefined) delete process.env.AWS_ACCESS_KEY_ID
      else process.env.AWS_ACCESS_KEY_ID = oldKey
      if (oldSecret === undefined) delete process.env.AWS_SECRET_ACCESS_KEY
      else process.env.AWS_SECRET_ACCESS_KEY = oldSecret
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    }
  })

  it('packages and tests an archive using the tar 8 promise API', async () => {
    const source = join(root, 'binary')
    const staged = join(root, 'staged.tgz')
    await mkdir(source)
    await writeFile(join(source, 'addon.node'), 'fixture binary')
    const spy = vi.spyOn(versioning, 'evaluate').mockReturnValue({
      module_path: source, module_name: 'addon', staged_tarball: staged,
    })
    await invoke(pack)
    await mkdir(target)
    await tar.extract({ file: staged, cwd: target, strip: 1 })
    expect(await readFile(join(target, 'addon.node'), 'utf8')).toBe('fixture binary')

    const testTarget = join(root, 'test-package')
    spy.mockReturnValue({ module_path: testTarget, staged_tarball: staged, runtime: 'electron' })
    await invoke(testpackage)
    expect(await readFile(join(testTarget, 'addon.node'), 'utf8')).toBe('fixture binary')
  })
})
