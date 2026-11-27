import { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Database,
  ExternalLink,
  KeyRound,
  Link2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  User,
  Wand2,
} from 'lucide-react'

import { MIN_PASSWORD_LENGTH, validateNewPassword } from '../../lib/authValidation'
import { SchemaState } from '../../lib/backendSchema'
import {
  connectBackend,
  getDesktopSetup,
  probeBackend,
  signInToNewProject,
} from '../../lib/cloudConnection'
import { normalizeUsername, validateUsername } from '../../lib/usernames'
import { buttonClasses } from '../ui'
import { AuthField, SubmitButton } from './AuthFormControls'

const ACCESS_TOKEN_PAGE = 'https://supabase.com/dashboard/account/tokens'
const API_KEYS_HELP = 'https://supabase.com/docs/guides/api/api-keys'

function PanelHeading({ icon: Icon, eyebrow, title, children }) {
  return (
    <>
      <Icon className="mb-5 h-6 w-6 text-accent-text" aria-hidden="true" />
      <p className="mb-2 text-ui-sm font-bold uppercase tracking-[0.14em] text-accent-text">{eyebrow}</p>
      <h1 className="text-[30px] font-bold leading-[1.15] tracking-[-0.035em] text-content">{title}</h1>
      {children && <p className="mt-3 text-ui-lg leading-6 text-content-muted">{children}</p>}
    </>
  )
}

function BackLink({ onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-4 flex w-full items-center justify-center gap-2 py-2 text-ui-md font-semibold text-content-muted hover:text-content"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      {children}
    </button>
  )
}

function Notice({ tone = 'danger', children }) {
  const tones = {
    danger: 'border-danger-border bg-danger-soft text-danger-text',
    warning: 'border-[var(--qn-warning-border)] bg-warning-soft text-warning-text',
    success: 'border-accent-border bg-accent-soft text-accent-text',
  }
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={`mt-4 rounded-card border px-3 py-2 text-ui-md ${tones[tone]}`}>
      {children}
    </div>
  )
}

function ExternalHelp({ href, children }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="inline-flex items-center gap-1 font-semibold text-accent-text underline-offset-2 hover:underline"
    >
      {children}
      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
    </a>
  )
}

/** "Sync across devices": the two ways of connecting a project. */
export function SyncOptions({ onChoose, onBack }) {
  const desktopSetup = getDesktopSetup()
  const options = [
    ...(desktopSetup
      ? [{
          mode: 'setup',
          icon: Wand2,
          title: 'Set it up for me',
          description: 'Paste a Supabase access token. QuickNotes prepares a project, secures it and creates your account.',
        }]
      : []),
    {
      mode: 'connect',
      icon: Link2,
      title: 'I already have a project',
      description: 'Enter the project URL and publishable key, for example on a second computer.',
    },
  ]

  return (
    <div className="auth-form-animate">
      <PanelHeading icon={Cloud} eyebrow="Optional cloud sync" title="Sync across devices.">
        Your notes stay on this device either way. Sync uses your own free Supabase project, so nobody else
        holds your data.
      </PanelHeading>

      <div className="my-7 grid gap-3">
        {options.map(({ mode, icon: Icon, title, description }) => (
          <button
            key={mode}
            type="button"
            onClick={() => onChoose(mode)}
            className="group flex items-start gap-3 rounded-card border border-strong bg-surface-raised p-4 text-left shadow-xs transition-colors hover:border-accent hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--qn-accent-soft)]"
          >
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-accent-soft text-accent-text">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-ui-lg font-semibold text-content">{title}</span>
              <span className="mt-0.5 block text-ui-md leading-5 text-content-muted">{description}</span>
            </span>
            <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-content-subtle transition-colors group-hover:text-accent-text" aria-hidden="true" />
          </button>
        ))}
      </div>

      <BackLink onClick={onBack}>Back to the local workspace</BackLink>
    </div>
  )
}

/** "I already have a project": URL + publishable key, checked before anything is saved. */
export function ConnectProject({ onBack, onSetUp }) {
  const [url, setUrl] = useState('')
  const [publicKey, setPublicKey] = useState('')
  const [errors, setErrors] = useState({})
  const [checking, setChecking] = useState(false)
  const [outcome, setOutcome] = useState(null)
  const canSetUp = Boolean(getDesktopSetup())

  const submit = async (event) => {
    event.preventDefault()
    setErrors({})
    setOutcome(null)
    setChecking(true)
    try {
      const probe = await probeBackend({ url, publicKey })
      if (probe.schema.state === SchemaState.CURRENT || probe.schema.state === SchemaState.NEWER) {
        connectBackend(probe.config)
        return
      }
      setOutcome(probe)
    } catch (error) {
      setErrors(error.field ? { [error.field]: error.message } : { form: error.message })
    } finally {
      setChecking(false)
    }
  }

  return (
    <div className="auth-form-animate">
      <PanelHeading icon={Link2} eyebrow="Connect a project" title="Use your Supabase project.">
        Find both values in Supabase under Project Settings → API Keys.{' '}
        <ExternalHelp href={API_KEYS_HELP}>About API keys</ExternalHelp>
      </PanelHeading>

      <form onSubmit={submit} noValidate className="mt-7 space-y-4">
        <AuthField
          id="qn-cloud-url"
          label="Project URL"
          icon={Link2}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://abcdefghijklmnopqrst.supabase.co"
          autoComplete="url"
          spellCheck={false}
          error={errors.url}
        />
        <AuthField
          id="qn-cloud-key"
          label="Publishable key"
          icon={KeyRound}
          value={publicKey}
          onChange={(event) => setPublicKey(event.target.value)}
          placeholder="sb_publishable_…"
          autoComplete="off"
          spellCheck={false}
          error={errors.key}
        />
        {!errors.key && (
          <p className="flex items-start gap-2 text-ui-sm leading-5 text-content-subtle">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
            Never paste a secret or service_role key here: QuickNotes refuses them, because they bypass every access rule.
          </p>
        )}
        {errors.form && <Notice>{errors.form}</Notice>}
        <SubmitButton loading={checking}>Check and connect</SubmitButton>
      </form>

      {outcome?.schema.state === SchemaState.MISSING && (
        <Notice tone="warning">
          This project has no QuickNotes database yet.{' '}
          {canSetUp
            ? 'Use “Set it up for me” to create it.'
            : 'Set it up from the QuickNotes desktop app, or apply the migrations described in the README.'}
          {canSetUp && (
            <button type="button" onClick={onSetUp} className={buttonClasses({ variant: 'secondary' }) + ' mt-3 w-full'}>
              <Wand2 className="h-4 w-4" aria-hidden="true" />
              Set it up for me
            </button>
          )}
        </Notice>
      )}

      {outcome?.schema.state === SchemaState.OUTDATED && (
        <Notice tone="warning">
          The QuickNotes database in this project is older than this app. You can connect now; sync stays paused
          until the database is updated{canSetUp ? ' (Set it up for me updates it)' : ''}.
          <div className="mt-3 grid gap-2">
            {canSetUp && (
              <button type="button" onClick={onSetUp} className={buttonClasses({ variant: 'secondary' }) + ' w-full'}>
                <Database className="h-4 w-4" aria-hidden="true" />
                Update the database
              </button>
            )}
            <button type="button" onClick={() => connectBackend(outcome.config)} className={buttonClasses({ variant: 'ghost' }) + ' w-full'}>
              Connect anyway
            </button>
          </div>
        </Notice>
      )}

      <BackLink onClick={onBack}>Back</BackLink>
    </div>
  )
}

const STEP_ORDER = ['token', 'target', 'account', 'working', 'done']

/** "Set it up for me" (desktop): token → project → account → setup → done. */
export function SetupWizard({ onBack }) {
  const setup = getDesktopSetup()
  const [step, setStep] = useState('token')
  const [token, setToken] = useState('')
  const [targets, setTargets] = useState(null)
  const [choice, setChoice] = useState('')
  const [organization, setOrganization] = useState('')
  const [account, setAccount] = useState({ username: '', email: '', password: '', confirm: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [result, setResult] = useState(null)
  const headingRef = useRef(null)

  useEffect(() => setup?.onProgress((entry) => setProgress(entry.message || '')), [setup])
  const errorRef = useRef(null)
  useEffect(() => headingRef.current?.focus(), [step])
  useEffect(() => {
    if (!errors.target && !errors.form) return
    errorRef.current?.scrollIntoView({ block: 'nearest' })
    errorRef.current?.focus()
  }, [errors.target, errors.form])

  // The token lives only in this component's memory and is dropped when the
  // wizard closes; it is never written to storage.
  useEffect(() => () => setToken(''), [])

  if (!setup) return null

  const loadTargets = async (event) => {
    event.preventDefault()
    setErrors({})
    setBusy(true)
    const response = await setup.listTargets(token.trim())
    setBusy(false)
    if (response.error) return setErrors({ token: response.error.message })
    setTargets(response.result)
    setOrganization(response.result.organizations[0]?.slug || '')
    setChoice(response.result.projects.find(project => project.status === 'ACTIVE_HEALTHY')?.ref || 'new')
    setStep('target')
  }

  const chooseTarget = (event) => {
    event.preventDefault()
    if (choice === 'new' && !organization) return setErrors({ target: 'Choose the organization for the new project.' })
    setErrors({})
    setStep('account')
  }

  const runSetup = async (event) => {
    event.preventDefault()
    const nextErrors = {}
    const usernameError = validateUsername(account.username)
    if (usernameError) nextErrors.username = usernameError
    if (!/\S+@\S+\.\S+/.test(account.email)) nextErrors.email = 'Enter a valid email address'
    const passwordError = validateNewPassword(account.password)
    if (passwordError) nextErrors.password = passwordError
    if (account.password !== account.confirm) nextErrors.confirm = 'Passwords do not match'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setStep('working')
    setProgress('Starting…')
    const target = choice === 'new'
      ? { create: { organization, name: 'QuickNotes' } }
      : { ref: choice }
    const response = await setup.provision({
      token: token.trim(),
      target,
      account: { email: account.email.trim(), password: account.password, username: normalizeUsername(account.username) },
    })
    if (response.error) {
      // Return to the step the failure is about, so it can be acted on there.
      const projectProblem = ['project_limit', 'target_invalid', 'unknown_schema', 'schema_conflict', 'forbidden', 'project_not_ready'].includes(response.error.code)
      setErrors(projectProblem ? { target: response.error.message } : { form: response.error.message })
      setStep(projectProblem ? 'target' : 'account')
      return
    }
    setToken('')
    setResult(response.result)
    setStep('done')
  }

  const finish = async () => {
    setBusy(true)
    setErrors({})
    try {
      if (result.account === 'created') {
        await signInToNewProject({ url: result.url, publicKey: result.publicKey, email: account.email.trim(), password: account.password })
      }
      connectBackend({ url: result.url, publicKey: result.publicKey })
    } catch (error) {
      setErrors({ form: error.message || 'Signing in failed. Use the sign-in form after the restart.' })
      connectBackend({ url: result.url, publicKey: result.publicKey })
    }
  }

  const stepNumber = Math.min(STEP_ORDER.indexOf(step) + 1, 4)
  const selectedProject = targets?.projects.find(project => project.ref === choice)

  return (
    <div className="auth-form-animate">
      <p className="mb-4 text-ui-sm font-semibold text-content-subtle" aria-live="polite">Step {stepNumber} of 4</p>

      {step === 'token' && (
        <>
          <div ref={headingRef} tabIndex={-1} className="outline-none">
            <PanelHeading icon={KeyRound} eyebrow="Set it up for me" title="Connect your Supabase account.">
              Create an access token in Supabase and paste it here. QuickNotes uses it once for this setup and never
              stores it. <ExternalHelp href={ACCESS_TOKEN_PAGE}>Open Access Tokens</ExternalHelp>
            </PanelHeading>
          </div>
          <form onSubmit={loadTargets} noValidate className="mt-7 space-y-4">
            <AuthField
              id="qn-setup-token"
              label="Access token"
              icon={KeyRound}
              type="password"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="sbp_…"
              autoComplete="off"
              spellCheck={false}
              error={errors.token}
            />
            <SubmitButton loading={busy}>Continue</SubmitButton>
          </form>
        </>
      )}

      {step === 'target' && targets && (
        <>
          <div ref={headingRef} tabIndex={-1} className="outline-none">
            <PanelHeading icon={Database} eyebrow="Set it up for me" title="Choose a project.">
              Use a project only for QuickNotes: setup adds its tables and turns off public sign-up, so only accounts
              you create can sign in.
            </PanelHeading>
          </div>
          <form onSubmit={chooseTarget} className="mt-6 space-y-2">
            <fieldset className="space-y-2">
              <legend className="sr-only">Supabase project</legend>
              {targets.projects.map(project => {
                const usable = project.status === 'ACTIVE_HEALTHY'
                return (
                  <label
                    key={project.ref}
                    className={`flex items-center gap-3 rounded-card border p-3 ${choice === project.ref ? 'border-accent bg-accent-soft' : 'border-strong bg-surface-raised'} ${usable ? 'cursor-pointer' : 'opacity-60'}`}
                  >
                    <input type="radio" name="qn-setup-target" value={project.ref} checked={choice === project.ref} disabled={!usable} onChange={() => setChoice(project.ref)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-ui-md font-semibold text-content" title={project.name}>{project.name}</span>
                      <span className="block text-ui-sm text-content-muted">
                        {usable ? `${project.region} · ${project.ref}` : 'Paused – restore it in Supabase to use it'}
                      </span>
                    </span>
                  </label>
                )
              })}
              <label className={`flex items-center gap-3 rounded-card border p-3 cursor-pointer ${choice === 'new' ? 'border-accent bg-accent-soft' : 'border-strong bg-surface-raised'}`}>
                <input type="radio" name="qn-setup-target" value="new" checked={choice === 'new'} onChange={() => setChoice('new')} />
                <Plus className="h-4 w-4 text-accent-text" aria-hidden="true" />
                <span className="text-ui-md font-semibold text-content">Create a new project</span>
              </label>
            </fieldset>
            {choice === 'new' && (
              <div className="pt-2">
                <label htmlFor="qn-setup-org" className="mb-1.5 block text-ui-sm font-semibold text-content-muted">Organization</label>
                <select
                  id="qn-setup-org"
                  value={organization}
                  onChange={(event) => setOrganization(event.target.value)}
                  className="h-11 w-full rounded-[10px] border border-strong bg-surface-raised px-3 text-ui-lg text-content"
                >
                  {targets.organizations.map(org => <option key={org.slug} value={org.slug}>{org.name}</option>)}
                </select>
                <p className="mt-1.5 text-ui-sm text-content-subtle">Free plans allow two active projects per account.</p>
              </div>
            )}
            {selectedProject && (
              <p className="flex items-start gap-2 pt-1 text-ui-sm leading-5 text-warning-text">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                Public sign-up will be turned off for “{selectedProject.name}”.
              </p>
            )}
            {errors.target && <div ref={errorRef} tabIndex={-1} className="outline-none"><Notice>{errors.target}</Notice></div>}
            <div className="pt-4"><SubmitButton loading={false}>Continue</SubmitButton></div>
          </form>
        </>
      )}

      {step === 'account' && (
        <>
          <div ref={headingRef} tabIndex={-1} className="outline-none">
            <PanelHeading icon={User} eyebrow="Set it up for me" title="Create your account.">
              You sign in with these on every computer. Use the email address of your Supabase account so password
              reset emails can reach you.
            </PanelHeading>
          </div>
          <form onSubmit={runSetup} noValidate className="mt-7 space-y-4">
            <AuthField id="qn-setup-username" label="Username" icon={User} value={account.username}
              onChange={(event) => setAccount(current => ({ ...current, username: event.target.value }))}
              autoComplete="username" error={errors.username} />
            <AuthField id="qn-setup-email" label="Email" icon={Mail} type="email" value={account.email}
              onChange={(event) => setAccount(current => ({ ...current, email: event.target.value }))}
              autoComplete="email" error={errors.email} />
            <AuthField id="qn-setup-password" label={`Password (at least ${MIN_PASSWORD_LENGTH} characters)`} icon={Lock} type="password" value={account.password}
              onChange={(event) => setAccount(current => ({ ...current, password: event.target.value }))}
              autoComplete="new-password" error={errors.password} />
            <AuthField id="qn-setup-confirm" label="Confirm password" icon={Lock} type="password" value={account.confirm}
              onChange={(event) => setAccount(current => ({ ...current, confirm: event.target.value }))}
              autoComplete="new-password" error={errors.confirm} />
            {errors.form && <div ref={errorRef} tabIndex={-1} className="outline-none"><Notice>{errors.form}</Notice></div>}
            <SubmitButton loading={false}>Set up QuickNotes</SubmitButton>
          </form>
        </>
      )}

      {step === 'working' && (
        <div ref={headingRef} tabIndex={-1} className="outline-none">
          <PanelHeading icon={RefreshCw} eyebrow="Set it up for me" title="Setting up your project.">
            This takes a minute, longer when Supabase is creating a new project. Keep QuickNotes open.
          </PanelHeading>
          <p role="status" aria-live="polite" className="mt-7 flex items-center gap-3 rounded-card border border-subtle bg-surface-raised px-4 py-3 text-ui-md text-content">
            <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-accent-text" aria-hidden="true" />
            {progress}
          </p>
        </div>
      )}

      {step === 'done' && result && (
        <>
          <div ref={headingRef} tabIndex={-1} className="outline-none">
            <PanelHeading icon={CheckCircle2} eyebrow="Ready" title="Your sync project is ready.">
              {result.account === 'exists'
                ? 'An account with this email already exists in the project. Sign in with its password after the restart.'
                : 'Your account is created and sign-up is closed to everyone else.'}
            </PanelHeading>
          </div>
          {result.advisories === null && (
            <Notice tone="warning">Supabase’s security check could not be run. You can run it in the Supabase dashboard under Advisors.</Notice>
          )}
          {result.advisories?.length > 0 && (
            <Notice tone="warning">
              Supabase’s security check reported {result.advisories.length} item{result.advisories.length === 1 ? '' : 's'}:
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {result.advisories.map((item, index) => <li key={index}>{item.title}</li>)}
              </ul>
            </Notice>
          )}
          {result.advisories?.length === 0 && <Notice tone="success">Supabase’s security check found no problems.</Notice>}
          {errors.form && <Notice>{errors.form}</Notice>}
          <button type="button" onClick={finish} disabled={busy} aria-busy={busy || undefined} className={buttonClasses({ variant: 'primary' }) + ' mt-6 w-full'}>
            Open my synced workspace
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </>
      )}

      {step !== 'working' && step !== 'done' && (
        <BackLink onClick={step === 'token' ? onBack : () => setStep(STEP_ORDER[STEP_ORDER.indexOf(step) - 1])}>Back</BackLink>
      )}
    </div>
  )
}
