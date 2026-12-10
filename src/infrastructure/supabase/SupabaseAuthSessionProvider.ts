import type { AuthSession, AuthSessionProvider, AuthUser, MockRole } from '../../application/auth/AuthSessionProvider'
import { supabase } from './supabaseClient'
import { featureFlags } from '../../config/featureFlags'

interface PerfilRow {
  id: string
  nombre: string
  rol: MockRole
  email: string | null
  activo: boolean
  sucursal_id: number | null
}

const SESSION_TTL_MS = 8 * 3600000
// La tablet del cliente queda encendida meses: su sesión se renueva sola con el refresh token de
// Supabase y nunca debe vencer por este TTL.
const PANTALLA_TTL_MS = 10 * 365 * 24 * 3600000

const ttlFor = (user: AuthUser) => (user.role === 'pantalla' ? PANTALLA_TTL_MS : SESSION_TTL_MS)
const conVencimiento = (session: AuthSession): AuthSession => ({ ...session, expiresAt: new Date(Date.now() + ttlFor(session.user)).toISOString() })

const resolveSession = async (userId: string): Promise<AuthSession> => {
  const { data, error } = await supabase.from('perfil').select('id,nombre,rol,email,activo,sucursal_id').eq('id', userId).maybeSingle()
  if (error) throw error
  const perfil = data as PerfilRow | null
  const user: AuthUser = perfil
    ? { id: perfil.id, name: perfil.nombre, role: perfil.rol, active: perfil.activo, email: perfil.email ?? undefined, sucursalId: perfil.sucursal_id ?? undefined }
    // No perfil row for this auth user: keep existing PosPage handling (hasProfile===false -> 'unauthorized' block screen).
    : { id: userId, name: '', role: 'operario', active: true, hasProfile: false }
  return conVencimiento({ user, expiresAt: '' })
}

// Caché del perfil, por userId: el perfil se lee una vez por login. getSession() lo llaman muchos
// componentes (incl. CashSessionContext en cada tick) y los eventos de auth se repiten (SIGNED_IN al
// recuperar el foco, TOKEN_REFRESHED cada hora por pestaña, INITIAL_SESSION). Antes el TTL era de
// 5 min y el 9-dic hubo 431 GET /perfil para 9 usuarios. Ahora:
// - los eventos de auth del mismo usuario reusan el perfil en caché y solo extienden `expiresAt`;
// - getSession() vuelve a leer perfil solo si la copia tiene más de 60 min (refresco de seguridad);
// - refreshProfile() fuerza la lectura (p. ej. tras editar roles).
// Si una relectura falla y hay copia del mismo usuario, se sigue usando la copia (Brief I: un error
// de red no expulsa a nadie); se reintenta en la próxima llamada.
export const PROFILE_TTL_MS = 60 * 60000
let cache: { userId: string; session: AuthSession; fetchedAt: number } | null = null
let inflight: { userId: string; promise: Promise<AuthSession> } | null = null
let generation = 0

export const invalidarSesionCache = () => { cache = null; inflight = null; generation++ }

const fetchProfile = (userId: string): Promise<AuthSession> => {
  if (inflight && inflight.userId === userId) return inflight.promise
  const gen = generation
  const previa = cache && cache.userId === userId ? cache.session : null
  const promise: Promise<AuthSession> = resolveSession(userId).then(
    (session) => {
      // No se cachean resultados de antes de una invalidación.
      if (gen === generation) cache = { userId, session, fetchedAt: Date.now() }
      return session
    },
    (error: unknown) => {
      // Sin copia previa del mismo usuario el error sube como antes (no se cachean errores).
      if (previa && gen === generation) return previa
      throw error
    },
  ).finally(() => { if (inflight?.promise === promise) inflight = null })
  inflight = { userId, promise }
  return promise
}

const resolveSessionCached = (userId: string): Promise<AuthSession> => {
  if (cache && cache.userId === userId && Date.now() - cache.fetchedAt < PROFILE_TTL_MS) return Promise.resolve(cache.session)
  return fetchProfile(userId)
}

/** Para eventos de auth: con perfil en caché del mismo usuario (de cualquier edad) no consulta;
 * solo extiende `expiresAt`. */
const sessionForAuthEvent = (userId: string): Promise<AuthSession> => {
  if (cache && cache.userId === userId) {
    cache = { ...cache, session: conVencimiento(cache.session) }
    return Promise.resolve(cache.session)
  }
  return fetchProfile(userId)
}

export class SupabaseAuthSessionProvider implements AuthSessionProvider {
  private listeners = new Set<(session: AuthSession | null) => void>()

  constructor() {
    // El proveedor se importa también en modo mock; no debe crear el cliente real.
    if (!featureFlags.supabase) return
    // Brief I: un 401 de una consulta cualquiera (JWT vencido, red caída, lo que
    // sea) NO es motivo para expulsar — solo un SIGNED_OUT real de GoTrueClient
    // (logout explícito, o refresco de token fallado de verdad: eso también lo
    // emite como SIGNED_OUT, no hace falta reimplementarlo acá). Antes, cualquier
    // evento con `authSession` null caía por la misma rama que SIGNED_OUT —
    // INITIAL_SESSION con sesión null (arranque en frío, nunca hubo login) es
    // legítimo y sigue mostrando el login, pero ya no se trata como una expulsión.
    supabase.auth.onAuthStateChange((event: string, authSession: { user: { id: string } } | null) => {
      // Supabase re-emite SIGNED_IN al recuperar el foco: solo invalida si cambió el usuario.
      // USER_UPDATED (cambio de email/contraseña en auth) no toca rol ni nombre de perfil.
      if (event === 'SIGNED_OUT' || (authSession && cache && authSession.user.id !== cache.userId)) invalidarSesionCache()
      if (event === 'SIGNED_OUT') {
        this.listeners.forEach((listener) => listener(null))
        return
      }
      if (!authSession) {
        if (event === 'INITIAL_SESSION') this.listeners.forEach((listener) => listener(null))
        return
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED') {
        void sessionForAuthEvent(authSession.user.id)
          .then((session) => this.listeners.forEach((listener) => listener(session)))
          // Un fallo al leer perfil no expulsa: la sesión vigente sigue y se reintenta luego.
          .catch(() => undefined)
      }
    })
  }

  async getSession(): Promise<AuthSession | null> {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    const authSession = data.session
    if (!authSession) return null
    return resolveSessionCached(authSession.user.id)
  }

  /** Vuelve a leer el perfil del usuario actual (p. ej. después de que un admin edita roles)
   * y avisa a los suscriptores. */
  async refreshProfile(): Promise<AuthSession | null> {
    const { data, error } = await supabase.auth.getSession()
    if (error) throw error
    const authSession = data.session
    if (!authSession) return null
    if (cache && cache.userId === authSession.user.id) cache = { ...cache, fetchedAt: Number.NEGATIVE_INFINITY }
    const session = await fetchProfile(authSession.user.id)
    this.listeners.forEach((listener) => listener(session))
    return session
  }

  async setMockUser(): Promise<void> {
    throw new Error('No aplica en modo Supabase — usa signIn/signOut')
  }

  subscribe(listener: (session: AuthSession | null) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
  }

  async signOut(): Promise<void> {
    await supabase.auth.signOut()
  }
}

export const supabaseAuthSessionProvider = new SupabaseAuthSessionProvider()
