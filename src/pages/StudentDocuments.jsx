import React, { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  CloudUpload, Download, Eye, FileText, RefreshCw, Trash2, Upload,
} from 'lucide-react'
import { WorkspaceShell } from '../components/Layout'
import {
  ConfirmModal, EmptyState, ErrorState, LoadingState, StatusPill, formatBytes, formatDate,
} from '../components/UI'
import { apiRequest, downloadProtectedFile, fetchProtectedBlobUrl } from '../api/client'
import { useToast } from '../context/ToastContext'
import { t } from '../i18n'

export function DocumentsVaultPage() {
  const { notify } = useToast()
  const [docs, setDocs] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [replaceTarget, setReplaceTarget] = useState(null)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await apiRequest('/api/documents')
      setDocs(res.items || [])
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const handleDelete = async () => {
    try {
      await apiRequest(`/api/documents/${deleteTarget.id}`, { method: 'DELETE' })
      notify(t('Document deleted from your vault.'))
      setDeleteTarget(null)
      load()
    } catch (e) {
      notify(e.message, 'error')
    }
  }

  const handleReplace = async (e) => {
    const file = e.target.files?.[0]
    if (!file || !replaceTarget) return
    const fd = new FormData()
    fd.append('file', file)
    try {
      await apiRequest(`/api/documents/${replaceTarget.id}/replace`, { method: 'PUT', body: fd, isFormData: true })
      notify(t('Replaced "{title}" with new version.', { title: replaceTarget.title }))
      setReplaceTarget(null)
      load()
    } catch (err) {
      notify(err.message, 'error')
    }
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('PRIVATE DOCUMENT VAULT')}
      title={t('My Documents')}
      subtitle={t('Upload, preview, download, replace, or delete your scholarship documents securely. Private files are never publicly exposed.')}
      actions={<Link className="btn btn-primary btn-small" to="/student/upload"><Upload size={15} />{t(' Upload document')}</Link>}
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} onRetry={load} /> : docs.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon={CloudUpload}
            title={t('Your document vault is empty')}
            text={t('Upload only the certificates needed for scholarships you plan to apply for (PDF, JPG, PNG, or WEBP up to 5 MB).')}
            actionLabel={t('Upload your first document')}
            actionTo="/student/upload"
          />
        </div>
      ) : (
        <div className="panel">
          <div className="panel-heading">
            <div><h3>{t('Stored documents (')}{docs.length})</h3><p>{t('Only accessible by your authenticated account')}</p></div>
          </div>
          {docs.map((doc) => (
            <div className="document-row" key={doc.id}>
              <span className="doc-icon-box"><FileText size={19} /></span>
              <div>
                <b>{doc.title}</b>
                <small>
                  {t(doc.category.replace(/_/g, ' '))} · {doc.original_filename} · {formatBytes(doc.size_bytes)}{t(' · v')}{doc.version}
                  {doc.expiry_date ? ` · ${t('Expires {date}', { date: formatDate(doc.expiry_date) })}` : ''}
                </small>
              </div>
              <StatusPill status={doc.status.replace(/_/g, ' ')} />
              <div className="row-actions">
                <Link className="icon-button" to={`/student/document-preview/${doc.id}`} title={t('Preview')}><Eye size={15} /></Link>
                <button
                  className="icon-button"
                  title={t('Download')}
                  onClick={() => downloadProtectedFile(`/api/documents/${doc.id}/file?download=true`, doc.original_filename).catch((e) => notify(e.message, 'error'))}
                >
                  <Download size={15} />
                </button>
                <label className="icon-button" title={t('Replace file')} onClick={() => setReplaceTarget(doc)}>
                  <RefreshCw size={15} />
                  <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={handleReplace} />
                </label>
                <button className="icon-button danger-icon" title={t('Delete')} onClick={() => setDeleteTarget(doc)}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={t('Delete document?')}
        message={t('Are you sure you want to permanently delete "{title}"?', { title: deleteTarget?.title })}
        confirmLabel={t('Delete document')}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </WorkspaceShell>
  )
}

export function DocumentUploadPage() {
  const { notify } = useToast()
  const nav = useNavigate()
  const [searchParams] = useSearchParams()
  const scholarshipId = searchParams.get('scholarship')
  const requestedType = searchParams.get('type')
  const [categories, setCategories] = useState([])
  const [category, setCategory] = useState('')
  const [title, setTitle] = useState('')
  const [expiry, setExpiry] = useState('')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    // Arriving from a scholarship's missing documents, offer only what that scholarship needs
    const request = scholarshipId
      ? apiRequest(`/api/scholarships/${scholarshipId}`)
        .then((s) => (s.required_documents || []).map((d) => ({ key: d.document_type, label: d.label })))
      : apiRequest('/api/documents/categories').then((d) => d.categories || [])
    request
      .then((options) => {
        setCategories(options)
        const preferred = options.find((c) => c.key === requestedType) || options[0]
        setCategory(preferred?.key || '')
      })
      .catch((e) => setError(e.message))
  }, [scholarshipId, requestedType])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (!file) {
      setError(t('Please select a file to upload.'))
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      setError(t('File must be 5 MB or smaller.'))
      return
    }
    if (!category) {
      setError(t('Please choose a document category.'))
      return
    }
    const fd = new FormData()
    fd.append('file', file)
    fd.append('category', category)
    fd.append('title', title.trim() || file.name)
    if (expiry) fd.append('expiry_date', expiry)
    if (notes) fd.append('notes', notes)

    setUploading(true)
    try {
      await apiRequest('/api/documents/upload', { method: 'POST', body: fd, isFormData: true })
      notify(t('Document uploaded securely to your vault.'))
      nav(scholarshipId ? `/student/readiness/${scholarshipId}` : '/student/documents')
    } catch (err) {
      setError(err.message)
    } finally {
      setUploading(false)
    }
  }

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('DOCUMENT VAULT')}
      title={t('Upload Document')}
      subtitle={t('Supported formats: PDF, JPG, PNG, WEBP (max 5 MB). Files are validated on the server and kept private.')}
    >
      <form className="panel form-panel" onSubmit={handleSubmit}>
        {error && <div className="inline-alert alert-error">{error}</div>}
        <label>
          {t('Document category')}
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => <option key={c.key} value={c.key}>{t(c.label)}</option>)}
          </select>
        </label>
        <label>
          {t('Document title')}
          <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('e.g. Class 12 Board Marksheet')} />
        </label>
        <label>
          {t('Expiry date (optional — e.g. for income certificate)')}
          <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
        </label>
        <label>
          {t('Notes (optional)')}
          <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('Issuing authority or renewal note')} />
        </label>
        <label className="upload-dropzone">
          <CloudUpload size={28} />
          <span>{file ? `${file.name} (${formatBytes(file.size)})` : t('Click to choose PDF, JPG, PNG, or WEBP')}</span>
          <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setFile(e.target.files?.[0] || null)} />
        </label>
        <div className="btn-row">
          <Link className="btn btn-outline btn-small" to="/student/documents">{t('Cancel')}</Link>
          <button className="btn btn-primary btn-small" disabled={uploading}>
            <Upload size={15} /> {uploading ? t('Uploading & validating...') : t('Upload document')}
          </button>
        </div>
      </form>
    </WorkspaceShell>
  )
}

export function DocumentPreviewPage() {
  const { id } = useParams()
  const { notify } = useToast()
  const [meta, setMeta] = useState(null)
  const [blobUrl, setBlobUrl] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let created = ''
    Promise.all([
      apiRequest(`/api/documents/${id}`),
      fetchProtectedBlobUrl(`/api/documents/${id}/file`),
    ])
      .then(([m, b]) => {
        setMeta(m)
        created = b.url
        setBlobUrl(b.url)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
    return () => { if (created) URL.revokeObjectURL(created) }
  }, [id])

  return (
    <WorkspaceShell
      type="student"
      eyebrow={t('PRIVATE PREVIEW')}
      title={meta?.title || t('Document Preview')}
      subtitle={meta ? `${meta.original_filename} · ${formatBytes(meta.size_bytes)} · v${meta.version}` : ''}
      actions={
        <div className="btn-row">
          <Link className="btn btn-outline btn-small" to="/student/documents">{t('← Back to vault')}</Link>
          {meta && (
            <button
              className="btn btn-primary btn-small"
              onClick={() => downloadProtectedFile(`/api/documents/${meta.id}/file?download=true`, meta.original_filename).catch((e) => notify(e.message, 'error'))}
            >
              <Download size={15} />{t(' Download')}
            </button>
          )}
        </div>
      }
    >
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : meta && (
        <div className="panel preview-frame-wrap">
          {meta.mime_type === 'application/pdf' ? (
            <iframe title={meta.title} src={blobUrl} className="doc-preview-iframe" />
          ) : (
            <img src={blobUrl} alt={meta.title} className="doc-preview-img" />
          )}
        </div>
      )}
    </WorkspaceShell>
  )
}
