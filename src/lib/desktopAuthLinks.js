import { DESKTOP_AUTH_CALLBACK } from './backend'

/**
 * Completes email links (password reset, email change) that the system
 * browser handed to the desktop application as quicknotes:// URLs. Only the
 * exact callback is honoured, and only its PKCE `code` is used: the code is
 * worthless without the verifier this installation stored when it asked for
 * the email, so a forged link cannot sign anybody in.
 */
export function parseDesktopAuthLink(link) {
  let url
  try {
    url = new URL(link)
  } catch {
    return null
  }
  const expected = new URL(DESKTOP_AUTH_CALLBACK)
  if (url.protocol !== expected.protocol || url.host !== expected.host || url.pathname !== expected.pathname) return null
  const error = url.searchParams.get('error_description') || new URLSearchParams(url.hash.slice(1)).get('error_description')
  if (error) return { error }
  const code = url.searchParams.get('code')
  return code && /^[A-Za-z0-9-]{8,128}$/.test(code) ? { code } : null
}

export function listenForDesktopAuthLinks(client, { onError } = {}) {
  const desktop = globalThis.window?.quicknotesDesktop
  if (!desktop?.isDesktop) return () => {}

  let active = true
  const drain = async () => {
    const links = await desktop.takeDeepLinks()
    for (const link of links) {
      if (!active) return
      const parsed = parseDesktopAuthLink(link)
      if (!parsed) continue
      if (parsed.error) {
        onError?.(parsed.error)
        continue
      }
      const { error } = await client.auth.exchangeCodeForSession(parsed.code)
      if (error) onError?.(error.message)
    }
  }
  void drain()
  const unsubscribe = desktop.onDeepLinkAvailable(() => void drain())
  return () => {
    active = false
    unsubscribe()
  }
}
