import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  BACKEND_STORAGE_KEY,
  clearSavedBackendConfig,
  normalizeProjectUrl,
  projectRefFromUrl,
  readSavedBackendConfig,
  resolveBackendConfig,
  saveBackendConfig,
  validatePublicKey,
} from './backendConfig'

const REF = 'abcdefghijklmnopqrst'
const URL_OK = `https://${REF}.supabase.co`
const jwt = (claims) =>
  ['header', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'signature'].join('.')
const ANON = jwt({ iss: 'supabase', ref: REF, role: 'anon' })
const PUBLISHABLE = 'sb_publishable_' + 'x'.repeat(30)

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('project URL', () => {
  it('normalizes hosted and local URLs to their origin', () => {
    expect(normalizeProjectUrl(`${URL_OK}/`)).toBe(URL_OK)
    expect(normalizeProjectUrl(`  ${REF}.supabase.co `)).toBe(URL_OK)
    expect(normalizeProjectUrl('http://127.0.0.1:54321')).toBe('http://127.0.0.1:54321')
    expect(projectRefFromUrl(URL_OK)).toBe(REF)
    expect(projectRefFromUrl('https://notes.example.com')).toBe('')
  })

  it.each([
    ['', 'url_required'],
    [`http://${REF}.supabase.co`, 'url_insecure'],
    ['ftp://example.com', 'url_insecure'],
    [`${URL_OK}/rest/v1`, 'url_invalid'],
    [`${URL_OK}?x=1`, 'url_invalid'],
    [`https://user:pass@${REF}.supabase.co`, 'url_invalid'],
    ['not a url', 'url_invalid'],
  ])('rejects %j', (value, code) => {
    expect(() => normalizeProjectUrl(value)).toThrow(expect.objectContaining({ code }))
  })
})

describe('public key', () => {
  it('accepts publishable and anon keys', () => {
    expect(validatePublicKey(` ${PUBLISHABLE} `)).toBe(PUBLISHABLE)
    expect(validatePublicKey(ANON, URL_OK)).toBe(ANON)
  })

  it('refuses every form of secret key', () => {
    expect(() => validatePublicKey('sb_secret_' + 'y'.repeat(30))).toThrow(expect.objectContaining({ code: 'key_secret' }))
    expect(() => validatePublicKey(jwt({ ref: REF, role: 'service_role' }), URL_OK))
      .toThrow(expect.objectContaining({ code: 'key_secret' }))
  })

  it('refuses keys of another project, unknown roles and non-keys', () => {
    expect(() => validatePublicKey(jwt({ ref: 'zzzzzzzzzzzzzzzzzzzz', role: 'anon' }), URL_OK))
      .toThrow(expect.objectContaining({ code: 'key_mismatch' }))
    expect(() => validatePublicKey(jwt({ ref: REF, role: 'authenticated' }), URL_OK))
      .toThrow(expect.objectContaining({ code: 'key_invalid' }))
    expect(() => validatePublicKey('hello')).toThrow(expect.objectContaining({ code: 'key_invalid' }))
    expect(() => validatePublicKey('')).toThrow(expect.objectContaining({ code: 'key_required' }))
  })
})

describe('saved connection', () => {
  it('round-trips a valid connection and prefers it over the build', () => {
    saveBackendConfig({ url: `${URL_OK}/`, publicKey: PUBLISHABLE })
    expect(readSavedBackendConfig()).toEqual({ url: URL_OK, publicKey: PUBLISHABLE, source: 'device' })
    expect(resolveBackendConfig({ VITE_SUPABASE_URL: 'https://other.example.com', VITE_SUPABASE_ANON_KEY: PUBLISHABLE }))
      .toMatchObject({ url: URL_OK, source: 'device' })

    clearSavedBackendConfig()
    expect(readSavedBackendConfig()).toBeNull()
  })

  it('never loads a secret key that was written to storage by other means', () => {
    localStorage.setItem(
      BACKEND_STORAGE_KEY,
      JSON.stringify({ version: 1, url: URL_OK, publicKey: 'sb_secret_' + 'z'.repeat(30) }),
    )
    expect(readSavedBackendConfig()).toBeNull()
    expect(resolveBackendConfig({})).toBeNull()
  })

  it('does not save an invalid connection', () => {
    expect(() => saveBackendConfig({ url: URL_OK, publicKey: jwt({ ref: REF, role: 'service_role' }) })).toThrow()
    expect(localStorage.getItem(BACKEND_STORAGE_KEY)).toBeNull()
  })

  it('runs local-only instead of using a secret key from the build', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(resolveBackendConfig({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_' + 'q'.repeat(30) }))
      .toBeNull()
    expect(error).toHaveBeenCalled()
    expect(resolveBackendConfig({ VITE_SUPABASE_URL: URL_OK, VITE_SUPABASE_ANON_KEY: ANON }))
      .toEqual({ url: URL_OK, publicKey: ANON, source: 'build' })
  })
})
