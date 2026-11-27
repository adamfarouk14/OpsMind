import type { DocumentWithOwner } from '../types/database'

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'your', 'with', 'that', 'this',
  'have', 'has', 'was', 'were', 'what', 'when', 'where', 'which', 'who', 'how',
  'why', 'can', 'could', 'should', 'would', 'does', 'did', 'about', 'from', 'into',
  'tell', 'please', 'there', 'their', 'them', 'they', 'then', 'than', 'some', 'any',
  'all', 'just', 'know', 'document', 'documents', 'system',
])

// The published Edge Function caps the body at 32 KB and takes 5 documents, and
// it does not trim descriptions itself — so the payload is cut before it leaves.
export const AI_MAX_CONTEXT_DOCS = 5
export const AI_MAX_CONTENT_CHARS = 1000
export const AI_MAX_DESCRIPTION_CHARS = 300

export interface AiContextDoc {
  title: string
  code: string
  type: string
  description: string
  content: string
}

type AiCandidate = Pick<DocumentWithOwner, 'title' | 'code' | 'type' | 'updated_at'> &
  Partial<Pick<DocumentWithOwner, 'description' | 'content' | 'status'>>

export function extractAiKeywords(question: string): string[] {
  const words = question
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !STOP_WORDS.has(word))

  return [...new Set(words)].slice(0, 5)
}

// A word buried inside another one (see -> "site see") is not a topic, so only
// whole words count. \b is ASCII-only, so Arabic titles need letter boundaries.
function mentions(text: string, word: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}])${word}s?(?![\\p{L}\\p{N}])`, 'u').test(text)
}

function relevance(doc: AiCandidate, keywords: string[]): number {
  const title = doc.title.toLowerCase()
  const code = doc.code.toLowerCase()
  const description = (doc.description || '').toLowerCase()
  const content = (doc.content || '').toLowerCase()

  let score = 0
  for (const word of keywords) {
    if (mentions(title, word)) score += 3
    if (mentions(code, word)) score += 3
    if (mentions(description, word)) score += 2
    if (mentions(content, word)) score += 1
  }
  return score
}

function toContextDoc(doc: AiCandidate): AiContextDoc {
  return {
    title: doc.title,
    code: doc.code,
    type: doc.type,
    description: (doc.description || '').slice(0, AI_MAX_DESCRIPTION_CHARS),
    content: (doc.content || '').slice(0, AI_MAX_CONTENT_CHARS),
  }
}

function byRecency(a: AiCandidate, b: AiCandidate): number {
  return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
}

// Nothing matched still needs an answer: the recent documents give the model a
// real catalogue, so greetings and "what can you do" stop being treated as misses.
function rankDocs(docs: AiCandidate[], question: string) {
  const keywords = extractAiKeywords(question)
  return docs
    .map(doc => {
      // Only a word from the question counts as a match; the status only breaks ties.
      const score = keywords.length === 0 ? 0 : relevance(doc, keywords)
      return { doc, relevance: score, rank: score + (score > 0 && doc.status === 'Approved' ? 1 : 0) }
    })
    .sort((a, b) => b.rank - a.rank || byRecency(a.doc, b.doc))
}

export function pickAiContextDocs(docs: AiCandidate[], question: string): AiContextDoc[] {
  const ranked = rankDocs(docs, question)
  const matched = ranked.filter(entry => entry.relevance > 0)
  const chosen = matched.length > 0 ? matched : ranked

  return chosen.slice(0, AI_MAX_CONTEXT_DOCS).map(entry => toContextDoc(entry.doc))
}

// Only documents the wording actually points at may be shown as sources; the
// recent ones are handed over so the model can answer, not to be cited.
export function pickAiSources(docs: AiCandidate[], question: string): AiContextDoc[] {
  return rankDocs(docs, question)
    .filter(entry => entry.relevance > 0)
    .slice(0, AI_MAX_CONTEXT_DOCS)
    .map(entry => toContextDoc(entry.doc))
}
