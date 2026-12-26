import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Code2, Copy, ExternalLink, KeyRound, Play, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import { EmptyState, LoadingState, StatusPill } from '../components/UI'
import { apiRequest } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'

export function DeveloperOverviewPage() {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    apiRequest('/api/developer/overview').then(setData).finally(() => setLoading(false))
  }, [])

  return (
    <WorkspaceShell
      type="developer"
      eyebrow="INTEGRATION PORTAL"
      title="Developer Overview"
      subtitle="Explore ScholarOne’s working internal APIs, clearly labelled sandbox adapters, and OpenAPI/Swagger documentation."
      actions={
        <a className="btn btn-primary btn-small" href="/docs" target="_blank" rel="noreferrer">
          Open Swagger UI <ExternalLink size={15} />
        </a>
      }
    >
      {loading || !data ? <LoadingState /> : (
        <div className="stack-list">
          <div className="scholarship-grid">
            {data.integration_tiers.map((t) => (
              <div className="panel" key={t.tier}>
                <StatusPill status={t.status} />
                <h3 style={{ marginTop: 10 }}>{t.tier}</h3>
                <p className="muted" style={{ marginTop: 6 }}>{t.description}</p>
              </div>
            ))}
          </div>

          <div className="panel table-wrap">
            <div className="panel-heading">
              <div><h3>API Endpoint Catalog</h3><p>Live OpenAPI schema available at /openapi.json</p></div>
              <Link className="btn btn-outline btn-small" to="/developer/playground">Try Playground</Link>
            </div>
            <table className="data-table">
              <thead><tr><th>Method</th><th>Endpoint</th><th>Auth</th><th>Type</th><th>Description</th></tr></thead>
              <tbody>
                {data.endpoints.map((ep) => (
                  <tr key={`${ep.method}-${ep.path}`}>
                    <td><span className="method-badge">{ep.method}</span></td>
                    <td><code>{ep.path}</code></td>
                    <td>{ep.auth}</td>
                    <td><StatusPill status={ep.category === 'Internal API' ? 'Live' : 'Sandbox'} /></td>
                    <td>{ep.description}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function ApiDocsPage() {
  return (
    <WorkspaceShell type="developer" eyebrow="OPENAPI 3.1" title="API Documentation" subtitle="Interactive Swagger UI, ReDoc, and raw OpenAPI JSON served directly from the FastAPI backend.">
      <div className="scholarship-grid">
        <div className="panel">
          <h3>Swagger UI</h3>
          <p className="muted">Interactive documentation to inspect schemas and execute requests.</p>
          <a className="btn btn-primary btn-small" style={{ marginTop: 14 }} href="/docs" target="_blank" rel="noreferrer">Open /docs <ExternalLink size={14} /></a>
        </div>
        <div className="panel">
          <h3>ReDoc</h3>
          <p className="muted">Clean three-panel reference view of all endpoints and models.</p>
          <a className="btn btn-outline btn-small" style={{ marginTop: 14 }} href="/redoc" target="_blank" rel="noreferrer">Open /redoc <ExternalLink size={14} /></a>
        </div>
        <div className="panel">
          <h3>OpenAPI JSON</h3>
          <p className="muted">Machine-readable spec for SDK and Postman import.</p>
          <a className="btn btn-outline btn-small" style={{ marginTop: 14 }} href="/openapi.json" target="_blank" rel="noreferrer">Open /openapi.json <ExternalLink size={14} /></a>
        </div>
      </div>
      <div className="panel" style={{ marginTop: 18 }}>
        <h3>Authentication</h3>
        <p className="muted">Protected endpoints accept either a session Bearer token (from <code>POST /api/auth/login</code>) or a developer API key via <code>X-API-Key</code>.</p>
        <pre className="code-sample">{`curl -X POST http://localhost:8000/api/eligibility/check \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: sk_one_YOUR_KEY" \\
  -d '{"scholarship_id": 1}'`}</pre>
      </div>
    </WorkspaceShell>
  )
}

export function ApiKeysPage() {
  const { user } = useAuth()
  const { notify } = useToast()
  const [keys, setKeys] = useState([])
  const [name, setName] = useState('')
  const [newKey, setNewKey] = useState('')
  const [loading, setLoading] = useState(true)

  const canManage = user && ['developer', 'admin'].includes(user.role)

  const load = () => {
    if (!canManage) { setLoading(false); return }
    apiRequest('/api/developer/keys')
      .then((d) => setKeys(d.items || []))
      .finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [canManage])

  const create = async (e) => {
    e.preventDefault()
    try {
      const res = await apiRequest('/api/developer/keys', { method: 'POST', body: { name } })
      setNewKey(res.api_key)
      setName('')
      notify('API key created. Copy it now — it will not be shown again.')
      load()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  const revoke = async (id) => {
    try {
      await apiRequest(`/api/developer/keys/${id}`, { method: 'DELETE' })
      notify('API key revoked.')
      load()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <WorkspaceShell type="developer" eyebrow="ACCESS TOKENS" title="API Keys" subtitle="Keys are hashed with SHA-256 on the server and displayed once upon creation.">
      {!canManage ? (
        <div className="panel">
          <EmptyState icon={KeyRound} title="Developer or Admin login required" text="Log in with a developer or admin account to generate and revoke API keys." actionLabel="Go to login" actionTo="/login" />
        </div>
      ) : (
        <div className="stack-list">
          <form className="panel form-inline" onSubmit={create}>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Key label (e.g. Campus Portal Sandbox)" />
            <button className="btn btn-primary btn-small"><Plus size={15} /> Create API key</button>
          </form>

          {newKey && (
            <div className="panel">
              <div className="inline-alert alert-warn">
                Copy this key now — it cannot be viewed again after leaving this page.
              </div>
              <div className="key-reveal">
                <code>{newKey}</code>
                <button className="btn btn-outline btn-small" onClick={() => { navigator.clipboard?.writeText(newKey); notify('Copied API key.') }}>
                  <Copy size={14} /> Copy
                </button>
              </div>
            </div>
          )}

          <div className="panel table-wrap">
            {loading ? <LoadingState /> : keys.length === 0 ? (
              <EmptyState icon={KeyRound} title="No API keys yet" text="Create your first key above to call protected APIs." />
            ) : (
              <table className="data-table">
                <thead><tr><th>Name</th><th>Prefix</th><th>Status</th><th>Last used</th><th>Action</th></tr></thead>
                <tbody>
                  {keys.map((k) => (
                    <tr key={k.id}>
                      <td><b>{k.name}</b></td>
                      <td><code>{k.key_prefix}</code></td>
                      <td><StatusPill status={k.is_active ? 'Active' : 'Revoked'} /></td>
                      <td>{k.last_used_at ? new Date(k.last_used_at).toLocaleString('en-IN') : 'Never'}</td>
                      <td>
                        {k.is_active && (
                          <button className="icon-button danger-icon" onClick={() => revoke(k.id)} title="Revoke key">
                            <Trash2 size={14} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function ApiPlaygroundPage() {
  const [endpoint, setEndpoint] = useState('/api/health')
  const [method, setMethod] = useState('GET')
  const [body, setBody] = useState('{"scholarship_id": 1}')
  const [response, setResponse] = useState('')
  const [loading, setLoading] = useState(false)

  const presets = [
    ['GET', '/api/health', ''],
    ['GET', '/api/scholarships?page_size=2', ''],
    ['GET', '/api/developer/sandbox/nsp', ''],
    ['POST', '/api/eligibility/check', '{"scholarship_id": 1}'],
  ]

  const run = async () => {
    setLoading(true)
    setResponse('')
    try {
      const parsed = method === 'POST' && body.trim() ? JSON.parse(body) : undefined
      const res = await apiRequest(endpoint, { method, body: parsed })
      setResponse(JSON.stringify(res, null, 2))
    } catch (e) {
      setResponse(JSON.stringify({ error: e.message, status: e.status }, null, 2))
    } finally {
      setLoading(false)
    }
  }

  return (
    <WorkspaceShell type="developer" eyebrow="LIVE TESTER" title="API Playground" subtitle="Send real HTTP requests to ScholarOne’s running backend endpoints.">
      <div className="panel stack-list">
        <div className="filter-pills">
          {presets.map(([m, ep, b]) => (
            <button key={`${m}-${ep}`} onClick={() => { setMethod(m); setEndpoint(ep); setBody(b) }}>
              {m} {ep}
            </button>
          ))}
        </div>
        <div className="form-inline">
          <select value={method} onChange={(e) => setMethod(e.target.value)} style={{ maxWidth: 110 }}>
            <option value="GET">GET</option>
            <option value="POST">POST</option>
          </select>
          <input value={endpoint} onChange={(e) => setEndpoint(e.target.value)} />
          <button className="btn btn-primary btn-small" onClick={run} disabled={loading}>
            <Play size={14} /> {loading ? 'Sending...' : 'Send request'}
          </button>
        </div>
        {method === 'POST' && (
          <textarea className="code-input" rows={4} value={body} onChange={(e) => setBody(e.target.value)} />
        )}
        <pre className="code-sample" style={{ minHeight: 180 }}>
          {response || '// Response JSON will appear here'}
        </pre>
      </div>
    </WorkspaceShell>
  )
}

export function SandboxPage() {
  const [adapters, setAdapters] = useState([])
  const [result, setResult] = useState(null)
  const [activeKey, setActiveKey] = useState('')

  useEffect(() => {
    apiRequest('/api/developer/overview').then((d) => setAdapters(d.adapters || [])).catch(() => {})
  }, [])

  const test = async (key) => {
    setActiveKey(key)
    const res = await apiRequest(`/api/developer/sandbox/${key}`)
    setResult(res)
  }

  return (
    <WorkspaceShell type="developer" eyebrow="SANDBOX ADAPTERS" title="Sandbox Integrations" subtitle="Test modular government portal adapters returning clearly labelled simulated payloads.">
      <div className="scholarship-grid">
        {adapters.map((a) => (
          <div className="panel" key={a.key}>
            <StatusPill status={a.mode} />
            <h3 style={{ marginTop: 10 }}>{a.name}</h3>
            <p className="muted" style={{ marginTop: 6 }}>{a.message}</p>
            <button className="btn btn-outline btn-small" style={{ marginTop: 14 }} onClick={() => test(a.key)}>
              <ShieldCheck size={14} /> Test sandbox payload
            </button>
          </div>
        ))}
      </div>
      {result && (
        <div className="panel" style={{ marginTop: 18 }}>
          <h3>Sandbox payload for <code>{activeKey}</code></h3>
          <pre className="code-sample">{JSON.stringify(result, null, 2)}</pre>
        </div>
      )}
    </WorkspaceShell>
  )
}

export function IntegrationGuidePage() {
  return (
    <WorkspaceShell type="developer" eyebrow="ARCHITECTURE" title="Integration Guide" subtitle="How ScholarOne separates live internal APIs, sandbox adapters, and future authorized government integrations.">
      <div className="panel stack-list">
        <div>
          <h3>1. Working Internal APIs</h3>
          <p className="muted">All auth, student profile, scholarship catalog, rule-based eligibility, private vault, application tracking, notification, calendar, and admin endpoints are backed by SQLite + SQLAlchemy.</p>
        </div>
        <div>
          <h3>2. Modular Adapter Layer (<code>backend/services/integrations.py</code>)</h3>
          <p className="muted">External portals implement <code>BasePortalAdapter</code>. Today, <code>NSPSandboxAdapter</code> and <code>MahaDBTSandboxAdapter</code> return mock responses with <code>is_sandbox: true</code>. No unauthorized scraping or fake submissions are ever performed.</p>
        </div>
        <div>
          <h3>3. Enabling Authorized Government Integrations Later</h3>
          <p className="muted">When official partner credentials are granted, add a new concrete adapter subclass, store secrets strictly in backend environment variables, register it in <code>ADAPTER_REGISTRY</code>, and update <code>official_verified_at</code> only when the external API confirms status.</p>
        </div>
      </div>
    </WorkspaceShell>
  )
}
