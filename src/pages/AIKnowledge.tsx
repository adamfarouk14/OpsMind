import { useState, useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { getDocuments } from '../services/documents'
import { pickAiContextDocs, pickAiSources, type AiContextDoc } from '../lib/ai'
import type { DocumentWithOwner } from '../types/database'
import {
  Sparkles,
  Send,
  FileText,
  AlertCircle,
  Lightbulb,
  BookOpen,
  Search,
} from 'lucide-react'

interface Message {
  id: number
  type: 'user' | 'ai'
  content: string
  timestamp: string
  sources?: Array<{
    id: string
    title: string
    code: string
    type: string
  }>
}

interface AiSource {
  title: string
  code: string
  type: string
}

interface AiReply {
  answer: string
  sources: AiSource[]
}

// The published function retrieves nothing on its own: it answers from the
// documents handed to it, and every one of them is already visible to this user.
async function askGroq(
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  contextDocs: AiContextDoc[],
  citedDocs: AiContextDoc[],
): Promise<AiReply> {
  const { data: { session }, error: sessionError } = await supabase.auth.getSession()

  if (sessionError) {
    console.error('[askGroq] Session error:', sessionError.message)
    throw new Error('Authentication error. Please try logging in again.')
  }
  if (!session) {
    throw new Error('You must be logged in to use the AI Assistant.')
  }

  const { data, error } = await supabase.functions.invoke('ask-groq', {
    body: { question, history: history.slice(-8), contextDocs }
  })

  if (error) {
    console.error('[askGroq] Edge Function error:', error)
    throw new Error(error.message || 'AI service request failed')
  }

  if (!data || typeof data.answer !== 'string') {
    console.error('[askGroq] Invalid response format:', data)
    throw new Error('Invalid response from AI service')
  }

  const returned: AiSource[] = Array.isArray(data.sources) ? data.sources : []
  return {
    answer: data.answer,
    sources: returned.length > 0
      ? returned
      : citedDocs.map(doc => ({ title: doc.title, code: doc.code, type: doc.type })),
  }
}

export function AIKnowledge() {
  const [query, setQuery] = useState('')
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 1,
      type: 'ai',
      content: "Hello! I'm the OpsMind assistant, powered by Groq. Ask me about the system itself, which documents you can see, or anything stored in your SOPs, technical documents, operational cases and organizational information.",
      timestamp: 'Just now',
    },
  ])
  const [isProcessing, setIsProcessing] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const [docs, setDocs] = useState<DocumentWithOwner[]>([])

  // Read through the same list query the app uses everywhere, so the assistant
  // never sees a document the account could not open itself.
  useEffect(() => {
    getDocuments()
      .then(setDocs)
      .catch(err => console.error('Error loading documents for AI context:', err))
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSend = async () => {
    if (!query.trim() || isProcessing) return

    const userMessage: Message = {
      id: Date.now(),
      type: 'user',
      content: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    }

    setMessages(prev => [...prev, userMessage])
    const currentQuery = query
    setQuery('')
    setIsProcessing(true)

    try {
      const history = messages.slice(1).map(message => ({
        role: message.type === 'user' ? 'user' as const : 'assistant' as const,
        content: message.content,
      }))

      const reply = await askGroq(
        currentQuery,
        history,
        pickAiContextDocs(docs, currentQuery),
        pickAiSources(docs, currentQuery),
      )

      const aiMessage: Message = {
        id: Date.now() + 1,
        type: 'ai',
        content: reply.answer,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        sources: reply.sources.length > 0
          ? reply.sources.map(source => ({ id: source.code, ...source }))
          : undefined,
      }

      setMessages(prev => [...prev, aiMessage])
    } catch (err) {
      console.error('[AIKnowledge] Request failed:', err)

      // Extract useful error message without exposing sensitive data
      let errorMessage = 'Something went wrong while processing your request. Please try again.'

      const error = err as any
      if (error?.message) {
        // Show specific errors that help users understand the problem
        if (error.message.includes('Unauthorized') || error.message.includes('logged in')) {
          errorMessage = 'Please log in to use the AI Assistant.'
        } else if (error.message.includes('AI service') || error.message.includes('not available')) {
          errorMessage = 'AI service is temporarily unavailable. Please try again later.'
        } else if (error.message.includes('network') || error.message.includes('fetch')) {
          errorMessage = 'Network error. Please check your connection and try again.'
        } else {
          // Show the actual error for other cases (safe, non-sensitive)
          errorMessage = `Error: ${error.message}`
        }
      }
      const errMessage: Message = {
        id: Date.now() + 1,
        type: 'ai',
        content: errorMessage,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }
      setMessages(prev => [...prev, errMessage])
    } finally {
      setIsProcessing(false)
    }
  }

  const suggestedQuestions = [
    'What is OpsMind and what can you help me with?',
    'Which documents can I see right now?',
    "How do I troubleshoot a POS device that won't power on?",
    'What are the steps for receipt printer setup?',
    'How do I configure a barcode scanner?',
    'What is the SOP for device replacement?',
  ]

  return (
    <div className="space-y-5">
      {/* header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-slate-700" />
            AI Knowledge Assistant
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Ask questions and get AI-assisted answers from the knowledge base
          </p>
        </div>
      </div>

      {/* info banner */}
      <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 flex items-start gap-3">
        <Lightbulb className="w-5 h-5 text-blue-600 mt-0.5 flex-shrink-0" />
        <div>
          <p className="text-sm font-semibold text-blue-900 mb-1">How it works</p>
          <p className="text-xs text-blue-700 leading-relaxed">
            The assistant searches the documents your own account is allowed to read and answers from them with Groq. It can also explain how OpsMind works and list the knowledge visible to you. Anything your role cannot access stays invisible here too.
          </p>
        </div>
      </div>

      {/* chat */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="h-[500px] overflow-y-auto p-4 space-y-4">
          {messages.map(message => (
            <div
              key={message.id}
              className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div className={`max-w-[82%] ${message.type === 'user' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-900'} rounded-2xl p-4`}>
                <p className="text-sm leading-relaxed whitespace-pre-wrap">{message.content}</p>
                <p className={`text-[10px] mt-2 ${message.type === 'user' ? 'text-blue-200' : 'text-slate-400'}`}>
                  {message.timestamp}
                </p>

                {message.sources && message.sources.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-200">
                    <p className="text-[11px] font-semibold mb-2 text-slate-600 flex items-center gap-1">
                      <BookOpen className="w-3 h-3" />
                      Sources used:
                    </p>
                    <div className="space-y-1.5">
                      {message.sources.map((source, i) => (
                        <div key={i} className="flex items-center gap-2 text-xs text-slate-600">
                          <FileText className="w-3 h-3 text-slate-400 flex-shrink-0" />
                          <span className="font-medium truncate">{source.title}</span>
                          <span className="text-slate-400 flex-shrink-0">{source.code}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isProcessing && (
            <div className="flex justify-start">
              <div className="bg-slate-100 rounded-2xl p-4">
                <div className="flex items-center gap-2">
                  <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce" />
                  <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce [animation-delay:150ms]" />
                  <div className="w-2 h-2 bg-purple-400 rounded-full animate-bounce [animation-delay:300ms]" />
                  <span className="text-xs text-slate-500 ml-1">Searching & generating answer...</span>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* input */}
        <div className="p-4 border-t border-slate-200">
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
              <input
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && !e.shiftKey && handleSend()}
                placeholder="Ask about the system, a document, or how to fix something..."
                className="w-full pl-10 pr-4 py-3 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white placeholder:text-slate-400 transition-all"
              />
            </div>
            <button
              onClick={handleSend}
              disabled={!query.trim() || isProcessing}
              className="flex items-center gap-1.5 px-4 py-3 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-medium rounded-xl transition-colors"
            >
              <Send className="w-4 h-4" />
              Ask
            </button>
          </div>
        </div>
      </div>

      {/* suggested questions */}
      {messages.length <= 1 && (
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-400" />
            Suggested Questions
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {suggestedQuestions.map((question, i) => (
              <button
                key={i}
                onClick={() => setQuery(question)}
                className="flex items-start gap-2 p-3 rounded-lg border border-slate-100 hover:border-blue-200 hover:bg-blue-50/30 transition-all text-left group"
              >
                <div className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center flex-shrink-0 mt-0.5 group-hover:bg-blue-100 transition-colors">
                  <Search className="w-3 h-3 text-slate-400 group-hover:text-blue-600" />
                </div>
                <p className="text-xs text-slate-600 group-hover:text-slate-900 transition-colors">{question}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* disclaimer */}
      <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-100 rounded-lg">
        <AlertCircle className="w-4 h-4 text-amber-600 mt-0.5 flex-shrink-0" />
        <div>
          <p className="text-xs font-semibold text-amber-900 mb-1">AI Limitations</p>
          <p className="text-xs text-amber-700 leading-relaxed">
            AI answers are based solely on documents stored in OpsMind. Always verify critical information with official SOPs and consult supervisors for important decisions.
          </p>
        </div>
      </div>
    </div>
  )
}
