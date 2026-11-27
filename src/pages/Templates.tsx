import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  getSystemTemplates,
  isTemplatesSchemaMissing,
} from '../services/templates'
import { useAuth } from '../contexts/AuthContext'
import { PERMISSIONS } from '../lib/permissions'
import {
  DOC_TYPES,
  DOC_TYPE_LABELS,
  SYSTEM_TEMPLATES_NOT_SEEDED_MESSAGE,
  TEMPLATES_UNAVAILABLE_MESSAGE,
} from '../lib/templates'
import { isFieldRetired, splitCoreAndCustom } from '../lib/systemTemplates'
import type { DocType, TemplateWithFields } from '../types/database'
import {
  Search,
  Filter,
  Layers,
  Loader2,
  Lock,
  Pencil,
  FilePlus2,
  SlidersHorizontal,
} from 'lucide-react'

export function Templates() {
  const navigate = useNavigate()
  const { can } = useAuth()
  const [templates, setTemplates] = useState<TemplateWithFields[]>([])
  const [loading, setLoading] = useState(true)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [activeType, setActiveType] = useState<DocType | 'All'>('All')

  const canManage = can(PERMISSIONS.MANAGE_TEMPLATES)

  async function load() {
    try {
      const rows = await getSystemTemplates()
      setTemplates(rows)
      setError(null)
    } catch (err) {
      console.error('Error loading templates:', err)
      if (isTemplatesSchemaMissing(err)) setUnavailable(true)
      else setError('Failed to load templates: ' + (err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  // A knowledge type with no seeded row still asks its core questions, so the
  // list stays useful while the catalogue is unconfigured.
  const notSeeded = !loading && !unavailable && !error && templates.length < DOC_TYPES.length

  const filtered = templates.filter(template => {
    if (activeType !== 'All' && template.knowledge_type !== activeType) return false
    const needle = search.toLowerCase()
    return (
      template.name.toLowerCase().includes(needle) ||
      (template.description || '').toLowerCase().includes(needle) ||
      template.fields.some(field => field.label.toLowerCase().includes(needle))
    )
  })

  return (
    <div className="space-y-5">
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          <span className="ml-3 text-sm text-slate-500">Loading templates...</span>
        </div>
      )}

      {!loading && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900">Knowledge Templates</h1>
            {!unavailable && (
              <p className="text-[13px] text-slate-500 mt-0.5">
                One system template per knowledge type. Its core questions are protected;
                {canManage
                  ? ' you add, edit and archive the custom ones.'
                  : ' an Admin keeps the custom questions up to date.'}
              </p>
            )}
          </div>
        </div>
      )}

      {unavailable && (
        <div className="flex flex-col items-center justify-center bg-amber-50 border border-amber-200 rounded-xl py-14 px-6 text-center">
          <Layers className="w-10 h-10 text-amber-300 mb-3" />
          <p className="text-[13px] font-semibold text-amber-900">{TEMPLATES_UNAVAILABLE_MESSAGE}</p>
          <p className="text-[12px] text-amber-700 mt-1 max-w-md">
            Document creation and every other part of the workspace keep working normally without templates.
          </p>
        </div>
      )}

      {notSeeded && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <p className="text-[12px] font-semibold text-amber-900">{SYSTEM_TEMPLATES_NOT_SEEDED_MESSAGE}</p>
          <p className="text-[12px] text-amber-700 mt-1">
            {templates.length} of {DOC_TYPES.length} system templates are present. Authoring forms fall back to
            the built-in core questions until the rest are seeded.
          </p>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4">
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {!loading && !error && !unavailable && (
        <>
          <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-3">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-3.5 h-3.5" />
              <input
                type="text"
                placeholder="Search templates and fields…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-[13px] bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white placeholder:text-slate-400 transition-colors"
              />
            </div>

            <div className="w-px h-5 bg-slate-200 hidden sm:block" />

            <div className="flex items-center gap-2">
              <Filter className="w-3.5 h-3.5 text-slate-400" />
              <select
                value={activeType}
                onChange={e => setActiveType(e.target.value as DocType | 'All')}
                className="text-[12px] bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-500 text-slate-600"
              >
                <option value="All">All Types</option>
                {DOC_TYPES.map(type => (
                  <option key={type} value={type}>{DOC_TYPE_LABELS[type]}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {filtered.length === 0 ? (
              <div className="py-16 text-center">
                <Layers className="w-10 h-10 text-slate-200 mx-auto mb-3" />
                <p className="text-[13px] font-medium text-slate-400">No templates found</p>
                <p className="text-[12px] text-slate-300 mt-1">Try adjusting your search or filter.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px]">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/60">
                      <th className="text-left py-3 px-5 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Template</th>
                      <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Knowledge type</th>
                      <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">System fields</th>
                      <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide">Custom fields</th>
                      <th className="text-left py-3 px-3 text-[11px] font-semibold text-slate-400 uppercase tracking-wide hidden lg:table-cell">Updated</th>
                      <th className="py-3 px-3 w-24" />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(template => {
                      const { core, custom } = splitCoreAndCustom(template.fields)
                      const retired = custom.filter(isFieldRetired).length
                      return (
                        <tr
                          key={template.id}
                          onClick={() => navigate(`/templates/${template.id}`)}
                          className="border-b border-slate-50 hover:bg-slate-50/70 transition-colors group cursor-pointer"
                        >
                          <td className="py-3.5 px-5">
                            <p className="text-[13px] font-semibold text-slate-800 group-hover:text-blue-600 transition-colors leading-tight">
                              {template.name}
                            </p>
                            {template.description && (
                              <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-1">{template.description}</p>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-[12px] text-slate-600">
                            {DOC_TYPE_LABELS[template.knowledge_type]}
                          </td>
                          <td className="py-3.5 px-3">
                            <span className="inline-flex items-center gap-1.5 text-[12px] text-slate-600">
                              <Lock className="w-3 h-3 text-slate-400" />
                              {core.length} protected
                            </span>
                          </td>
                          <td className="py-3.5 px-3">
                            <span className="inline-flex items-center gap-1.5 text-[12px] text-slate-600">
                              <SlidersHorizontal className="w-3 h-3 text-slate-400" />
                              {custom.length - retired} active
                              {retired > 0 && <span className="text-slate-400">· {retired} archived</span>}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-[12px] text-slate-400 hidden lg:table-cell">
                            {new Date(template.updated_at).toLocaleDateString()}
                          </td>
                          <td className="py-3.5 px-3">
                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                              {can(PERMISSIONS.CREATE_DOCUMENTS) && (
                                <button
                                  onClick={e => {
                                    e.stopPropagation()
                                    navigate(`/documents/create?type=${encodeURIComponent(template.knowledge_type)}`)
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                  title="Create a document of this type"
                                >
                                  <FilePlus2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {canManage && (
                                <button
                                  onClick={e => { e.stopPropagation(); navigate(`/templates/${template.id}`) }}
                                  className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                                  title="Manage custom fields"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="px-5 py-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                Showing {filtered.length} of {templates.length} system templates
              </span>
              <span className="text-[11px] text-slate-400">
                Locked = system core fields · Configurable = custom fields
              </span>
            </div>
          </div>
        </>
      )}

    </div>
  )
}
