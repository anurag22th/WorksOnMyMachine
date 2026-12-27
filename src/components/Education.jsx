import React from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { t } from '../i18n'

const LEVELS = ['Class 10', 'Class 12', 'Diploma', 'Undergraduate', 'Postgraduate', 'PhD', 'Other']
const MAX_ENTRIES = 10

const toNumber = (v) => (v === '' || v === null || v === undefined ? null : Number(v))

// Drops untouched cards and converts form strings for the API
export const educationPayload = (entries = []) => entries
  .filter((e) => Object.entries(e).some(([key, v]) => key !== 'key' && v !== '' && v !== null))
  .map((e) => ({
    level: e.level,
    institution: e.institution || null,
    board: e.board || null,
    course: e.course || null,
    passing_year: toNumber(e.passing_year),
    marks_percentage: toNumber(e.marks_percentage),
    cgpa: toNumber(e.cgpa),
  }))

export function EducationEditor({ entries = [], onChange }) {
  const set = (index, field, value) => onChange(entries.map((e, i) => (i === index ? { ...e, [field]: value } : e)))
  const add = () => onChange([...entries, {
    key: `${Date.now()}`, level: '', institution: '', board: '', course: '', passing_year: '', marks_percentage: '', cgpa: '',
  }])
  const input = (entry, index, field, label, props = {}) => (
    <label>{label}<input value={entry[field] ?? ''} onChange={(e) => set(index, field, e.target.value)} {...props} /></label>
  )

  return (
    <div className="education-editor">
      <h4>{t('Previous education')}</h4>
      <p className="muted">{t('Add each qualification you have completed, such as Class 10 and Class 12.')}</p>
      {entries.map((entry, i) => (
        <div className="education-card form-grid" key={entry.key ?? i}>
          <label>{t('Level')}
            <select value={entry.level} onChange={(e) => set(i, 'level', e.target.value)}>
              <option value="">{t('Select level')}</option>
              {LEVELS.map((level) => <option key={level} value={level}>{t(level)}</option>)}
            </select>
          </label>
          {input(entry, i, 'board', t('Board / University'))}
          {input(entry, i, 'institution', t('Institution name'))}
          {input(entry, i, 'course', t('Course / Stream'))}
          {input(entry, i, 'passing_year', t('Year of passing'), { type: 'number', min: 1950, max: 2100 })}
          {input(entry, i, 'marks_percentage', t('Marks / Percentage (0–100)'), { type: 'number', min: 0, max: 100, step: 0.01 })}
          {input(entry, i, 'cgpa', t('CGPA (0–10, optional)'), { type: 'number', min: 0, max: 10, step: 0.01 })}
          <button type="button" className="btn btn-outline btn-small education-remove" onClick={() => onChange(entries.filter((_, n) => n !== i))}>
            <Trash2 size={14} /> {t('Remove')}
          </button>
        </div>
      ))}
      {entries.length < MAX_ENTRIES && (
        <button type="button" className="btn btn-outline btn-small" onClick={add}><Plus size={14} /> {t('Add education')}</button>
      )}
    </div>
  )
}

export function EducationList({ entries = [] }) {
  return entries.map((e, i) => (
    <p key={e.key ?? i}>
      <b>{e.level ? t(e.level) : '—'}:</b>{' '}
      {[e.institution, e.board, e.course, e.passing_year, e.marks_percentage != null && e.marks_percentage !== '' && `${e.marks_percentage}%`, e.cgpa && `${e.cgpa} CGPA`]
        .filter(Boolean).join(' · ') || '—'}
    </p>
  ))
}
