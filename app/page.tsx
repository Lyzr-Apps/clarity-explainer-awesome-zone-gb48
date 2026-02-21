'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { FiSearch, FiMic, FiMicOff, FiCopy, FiShare2, FiStar, FiVolume2, FiVolumeX, FiChevronDown, FiChevronUp, FiMenu, FiX, FiTrash2, FiClock, FiBookmark, FiSettings, FiArrowLeft, FiThumbsUp, FiThumbsDown, FiLoader } from 'react-icons/fi'

// ─── Constants ───────────────────────────────────────────────────────────────

const AGENT_ID = '69996e248cfc4d116987bcfc'
const AGENT_NAME = 'Clarity Engine Agent'

const POPULAR_TOPICS = [
  'Gravity', 'Inflation', 'DNA', 'Blockchain',
  'Photosynthesis', 'Climate Change', 'Artificial Intelligence', 'Black Holes'
]

const STORAGE_KEYS = {
  history: 'concepts_history',
  bookmarks: 'concepts_bookmarks',
  settings: 'concepts_settings',
}

// ─── Types ───────────────────────────────────────────────────────────────────

interface ClarityResponse {
  explanation: string
  why_it_matters: string
  example: string
  misconceptions: string[]
  tips: string[]
  related_topics: string[]
  mode: 'concise' | 'expanded'
}

interface HistoryItem {
  query: string
  response: ClarityResponse
  timestamp: number
}

interface BookmarkItem {
  query: string
  response: ClarityResponse
  timestamp: number
}

interface AppSettings {
  readingLevel: 'simple' | 'standard' | 'advanced'
  answerLength: 'short' | 'medium' | 'long'
}

// ─── Helper: Parse Agent Response ────────────────────────────────────────────

function parseAgentResponse(result: any): ClarityResponse | null {
  try {
    const r = result?.response?.result
    if (r && typeof r === 'object' && r.explanation) return r as ClarityResponse
    if (r && typeof r === 'string') {
      try {
        const parsed = JSON.parse(r)
        if (parsed.explanation) return parsed as ClarityResponse
      } catch { /* continue */ }
    }
    const msg = result?.response?.message
    if (msg && typeof msg === 'string') {
      try {
        const parsed = JSON.parse(msg)
        if (parsed.explanation) return parsed as ClarityResponse
      } catch { /* continue */ }
    }
    if (result?.raw_response && typeof result.raw_response === 'string') {
      try {
        const parsed = JSON.parse(result.raw_response)
        if (parsed.explanation) return parsed as ClarityResponse
      } catch { /* continue */ }
    }
    return null
  } catch {
    return null
  }
}

// ─── Helper: Markdown Renderer ───────────────────────────────────────────────

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">{part}</strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ─── Helper: Local Storage ───────────────────────────────────────────────────

function loadFromStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function saveToStorage<T>(key: string, data: T): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify(data))
  } catch { /* storage full or unavailable */ }
}

// ─── Helper: Date Grouping ──────────────────────────────────────────────────

function getDateLabel(timestamp: number): string {
  const now = new Date()
  const date = new Date(timestamp)
  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24))
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return 'Older'
}

function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// ─── Sample Data ─────────────────────────────────────────────────────────────

const SAMPLE_RESPONSE: ClarityResponse = {
  explanation: 'Gravity is a fundamental force of nature that causes objects with mass to attract one another. Every particle in the universe exerts a gravitational pull on every other particle, proportional to their masses and inversely proportional to the square of the distance between them.',
  why_it_matters: 'Without gravity, planets would not orbit stars, oceans would float away, and life as we know it could not exist. Understanding gravity helps us launch satellites, predict tides, and comprehend the large-scale structure of the universe.',
  example: 'When you drop a ball, gravity accelerates it toward Earth at roughly 9.8 meters per second squared. The same force keeps the Moon in orbit around Earth and Earth in orbit around the Sun.',
  misconceptions: [],
  tips: [],
  related_topics: ['Newton\'s Laws of Motion', 'General Relativity', 'Orbital Mechanics'],
  mode: 'concise',
}

const SAMPLE_EXPANDED: ClarityResponse = {
  explanation: 'Gravity is one of the four fundamental forces of nature. In Newtonian physics, it is described as an attractive force between any two objects with mass. Einstein\'s General Theory of Relativity reimagines gravity not as a force, but as a curvature of spacetime caused by mass and energy. The more massive an object, the more it warps the fabric of spacetime around it.',
  why_it_matters: 'Gravity governs the motion of planets, the formation of stars and galaxies, the behavior of black holes, and the expansion of the universe itself. On a practical level, GPS satellites must account for gravitational time dilation to maintain accuracy.',
  example: 'Astronauts on the International Space Station experience microgravity because they are in constant freefall around Earth. They are not truly weightless; Earth\'s gravity at that altitude is still about 90% as strong as on the surface.',
  misconceptions: [
    'There is no gravity in space -- gravity extends throughout the universe; astronauts float because they are in freefall.',
    'Heavier objects fall faster -- in a vacuum, all objects fall at the same rate regardless of mass.',
    'Gravity only pulls things down -- gravity pulls objects toward each other in all directions.'
  ],
  tips: [
    'Think of spacetime as a stretched rubber sheet; massive objects create dips that smaller objects roll toward.',
    'Remember: gravitational force weakens with the square of the distance, not linearly.',
    'To escape Earth\'s gravity, you need to reach escape velocity of about 11.2 km/s.'
  ],
  related_topics: ['Newton\'s Laws of Motion', 'General Relativity', 'Orbital Mechanics', 'Dark Matter', 'Gravitational Waves'],
  mode: 'expanded',
}

const SAMPLE_HISTORY: HistoryItem[] = [
  { query: 'What is gravity?', response: SAMPLE_RESPONSE, timestamp: Date.now() - 3600000 },
  { query: 'How does photosynthesis work?', response: { ...SAMPLE_RESPONSE, explanation: 'Photosynthesis is the process by which plants convert sunlight, water, and carbon dioxide into glucose and oxygen.', related_topics: ['Cellular Respiration', 'Chlorophyll', 'Carbon Cycle'] }, timestamp: Date.now() - 86400000 },
  { query: 'What is blockchain?', response: { ...SAMPLE_RESPONSE, explanation: 'A blockchain is a decentralized, distributed ledger that records transactions across many computers.', related_topics: ['Cryptocurrency', 'Smart Contracts', 'Decentralization'] }, timestamp: Date.now() - 172800000 },
]

// ─── Component: Skeleton Loader ──────────────────────────────────────────────

function SkeletonLoader() {
  return (
    <div className="bg-card border border-border p-6 md:p-8 space-y-6">
      <div className="space-y-3">
        <div className="h-3 w-20 bg-muted animate-pulse" />
        <div className="h-4 w-full bg-muted animate-pulse" />
        <div className="h-4 w-5/6 bg-muted animate-pulse" />
        <div className="h-4 w-4/6 bg-muted animate-pulse" />
      </div>
      <div className="border-t border-border" />
      <div className="space-y-3">
        <div className="h-3 w-24 bg-muted animate-pulse" />
        <div className="h-4 w-full bg-muted animate-pulse" />
        <div className="h-4 w-3/4 bg-muted animate-pulse" />
      </div>
      <div className="border-t border-border" />
      <div className="space-y-3">
        <div className="h-3 w-20 bg-muted animate-pulse" />
        <div className="h-4 w-full bg-muted animate-pulse" />
        <div className="h-4 w-2/3 bg-muted animate-pulse" />
      </div>
    </div>
  )
}

// ─── Component: Answer Card ──────────────────────────────────────────────────

function AnswerCard({ data, visible }: { data: ClarityResponse; visible: boolean }) {
  return (
    <div className={`bg-card border border-border p-6 md:p-8 transition-all duration-500 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'}`}>
      <div className="space-y-6">
        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">What it is</p>
          <div className="text-base md:text-lg leading-relaxed text-foreground">
            {renderMarkdown(data?.explanation ?? '')}
          </div>
        </div>

        <div className="border-t border-border" />

        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Why it matters</p>
          <div className="text-base md:text-lg leading-relaxed text-foreground">
            {renderMarkdown(data?.why_it_matters ?? '')}
          </div>
        </div>

        <div className="border-t border-border" />

        <div>
          <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Real example</p>
          <div className="text-base md:text-lg leading-relaxed text-foreground">
            {renderMarkdown(data?.example ?? '')}
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Component: Expanded Section ─────────────────────────────────────────────

function ExpandedSection({ data, visible }: { data: ClarityResponse; visible: boolean }) {
  const misconceptions = Array.isArray(data?.misconceptions) ? data.misconceptions : []
  const tips = Array.isArray(data?.tips) ? data.tips : []
  const relatedTopics = Array.isArray(data?.related_topics) ? data.related_topics : []

  return (
    <div className={`overflow-hidden transition-all duration-500 ${visible ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'}`}>
      <div className="bg-secondary border border-border p-6 md:p-8 mt-4 space-y-6">
        <h3 className="font-serif text-xl font-bold tracking-tight text-secondary-foreground">Deeper Dive</h3>

        <div>
          <div className="text-base leading-relaxed text-secondary-foreground">
            {renderMarkdown(data?.explanation ?? '')}
          </div>
        </div>

        {misconceptions.length > 0 && (
          <div>
            <div className="border-t border-border pt-5" />
            <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Common Misconceptions</p>
            <ul className="space-y-2">
              {misconceptions.map((item, i) => (
                <li key={i} className="flex gap-3 text-sm text-secondary-foreground">
                  <span className="text-destructive font-bold mt-0.5 flex-shrink-0">/</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {tips.length > 0 && (
          <div>
            <div className="border-t border-border pt-5" />
            <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Quick Tips</p>
            <ul className="space-y-2">
              {tips.map((item, i) => (
                <li key={i} className="flex gap-3 text-sm text-secondary-foreground">
                  <span className="text-foreground font-bold mt-0.5 flex-shrink-0">&mdash;</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {relatedTopics.length > 0 && (
          <div>
            <div className="border-t border-border pt-5" />
            <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Related Topics</p>
            <div className="flex flex-wrap gap-2">
              {relatedTopics.map((topic, i) => (
                <span key={i} className="px-3 py-1 text-xs font-medium border border-border bg-card text-foreground cursor-default">
                  {topic}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Component: Drawer ───────────────────────────────────────────────────────

function Drawer({
  isOpen,
  onClose,
  history,
  bookmarks,
  settings,
  onLoadItem,
  onDeleteHistory,
  onDeleteBookmark,
  onClearHistory,
  onUpdateSettings,
  filterText,
  onFilterChange,
}: {
  isOpen: boolean
  onClose: () => void
  history: HistoryItem[]
  bookmarks: BookmarkItem[]
  settings: AppSettings
  onLoadItem: (item: HistoryItem | BookmarkItem) => void
  onDeleteHistory: (index: number) => void
  onDeleteBookmark: (index: number) => void
  onClearHistory: () => void
  onUpdateSettings: (s: AppSettings) => void
  filterText: string
  onFilterChange: (v: string) => void
}) {
  const [activeTab, setActiveTab] = useState<'history' | 'bookmarks' | 'settings'>('history')

  const filteredHistory = history.filter(h =>
    h.query.toLowerCase().includes(filterText.toLowerCase())
  )
  const filteredBookmarks = bookmarks.filter(b =>
    b.query.toLowerCase().includes(filterText.toLowerCase())
  )

  const grouped = { Today: [] as HistoryItem[], Yesterday: [] as HistoryItem[], Older: [] as HistoryItem[] }
  filteredHistory.forEach(item => {
    const label = getDateLabel(item.timestamp) as keyof typeof grouped
    if (grouped[label]) {
      grouped[label].push(item)
    }
  })

  return (
    <>
      {/* Overlay */}
      <div className={`fixed inset-0 bg-black/30 z-40 transition-opacity duration-300 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} onClick={onClose} />

      {/* Drawer panel */}
      <div className={`fixed inset-y-0 left-0 z-50 w-full max-w-sm bg-card border-r border-border transition-transform duration-300 ${isOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h2 className="font-serif text-lg font-bold tracking-tight">Menu</h2>
            <button onClick={onClose} className="w-11 h-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors">
              <FiX size={20} />
            </button>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-border">
            {(['history', 'bookmarks', 'settings'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`flex-1 px-4 py-3 text-xs font-medium tracking-widest uppercase transition-colors ${activeTab === tab ? 'text-foreground border-b-2 border-foreground' : 'text-muted-foreground hover:text-foreground'}`}
              >
                {tab === 'history' && <FiClock className="inline mr-1.5 mb-0.5" size={13} />}
                {tab === 'bookmarks' && <FiBookmark className="inline mr-1.5 mb-0.5" size={13} />}
                {tab === 'settings' && <FiSettings className="inline mr-1.5 mb-0.5" size={13} />}
                {tab}
              </button>
            ))}
          </div>

          {/* Filter (history & bookmarks) */}
          {activeTab !== 'settings' && (
            <div className="p-4 border-b border-border">
              <div className="relative">
                <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
                <input
                  type="text"
                  placeholder="Filter..."
                  value={filterText}
                  onChange={(e) => onFilterChange(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 text-sm bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                />
              </div>
            </div>
          )}

          {/* Content */}
          <div className="flex-1 overflow-y-auto">
            {activeTab === 'history' && (
              <div>
                {filteredHistory.length === 0 ? (
                  <div className="p-8 text-center">
                    <FiClock className="mx-auto mb-3 text-muted-foreground" size={28} />
                    <p className="text-sm text-muted-foreground">No search history yet.</p>
                    <p className="text-xs text-muted-foreground mt-1">Your queries will appear here.</p>
                  </div>
                ) : (
                  Object.entries(grouped).map(([label, items]) =>
                    items.length > 0 ? (
                      <div key={label}>
                        <div className="px-4 py-2 bg-secondary">
                          <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground">{label}</p>
                        </div>
                        {items.map((item, idx) => {
                          const originalIndex = history.indexOf(item)
                          return (
                            <div key={idx} className="flex items-center justify-between px-4 py-3 border-b border-border hover:bg-secondary/50 transition-colors group">
                              <button onClick={() => onLoadItem(item)} className="flex-1 text-left">
                                <p className="text-sm font-medium text-foreground truncate">{item.query}</p>
                                <p className="text-xs text-muted-foreground">{formatTime(item.timestamp)}</p>
                              </button>
                              <button onClick={() => onDeleteHistory(originalIndex)} className="w-9 h-9 flex items-center justify-center text-muted-foreground hover:text-destructive transition-colors opacity-0 group-hover:opacity-100">
                                <FiTrash2 size={14} />
                              </button>
                            </div>
                          )
                        })}
                      </div>
                    ) : null
                  )
                )}
              </div>
            )}

            {activeTab === 'bookmarks' && (
              <div>
                {filteredBookmarks.length === 0 ? (
                  <div className="p-8 text-center">
                    <FiStar className="mx-auto mb-3 text-muted-foreground" size={28} />
                    <p className="text-sm text-muted-foreground">No bookmarks saved.</p>
                    <p className="text-xs text-muted-foreground mt-1">Tap the star icon to save concepts.</p>
                  </div>
                ) : (
                  filteredBookmarks.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between px-4 py-3 border-b border-border hover:bg-secondary/50 transition-colors group">
                      <button onClick={() => onLoadItem(item)} className="flex-1 text-left">
                        <p className="text-sm font-medium text-foreground truncate">{item.query}</p>
                        <p className="text-xs text-muted-foreground">{new Date(item.timestamp).toLocaleDateString()}</p>
                      </button>
                      <button onClick={() => onDeleteBookmark(idx)} className="w-9 h-9 flex items-center justify-center text-muted-foreground hover:text-destructive transition-colors opacity-0 group-hover:opacity-100">
                        <FiTrash2 size={14} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'settings' && (
              <div className="p-4 space-y-6">
                {/* Reading Level */}
                <div>
                  <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Reading Level</p>
                  <div className="space-y-2">
                    {(['simple', 'standard', 'advanced'] as const).map(level => (
                      <button key={level} onClick={() => onUpdateSettings({ ...settings, readingLevel: level })} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-secondary transition-colors w-full text-left">
                        <div className={`w-4 h-4 border-2 flex items-center justify-center flex-shrink-0 ${settings.readingLevel === level ? 'border-foreground' : 'border-border'}`}>
                          {settings.readingLevel === level && <div className="w-2 h-2 bg-foreground" />}
                        </div>
                        <span className="text-sm capitalize text-foreground">{level}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Answer Length */}
                <div>
                  <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Answer Length</p>
                  <div className="space-y-2">
                    {(['short', 'medium', 'long'] as const).map(length => (
                      <button key={length} onClick={() => onUpdateSettings({ ...settings, answerLength: length })} className="flex items-center gap-3 px-3 py-2 cursor-pointer hover:bg-secondary transition-colors w-full text-left">
                        <div className={`w-4 h-4 border-2 flex items-center justify-center flex-shrink-0 ${settings.answerLength === length ? 'border-foreground' : 'border-border'}`}>
                          {settings.answerLength === length && <div className="w-2 h-2 bg-foreground" />}
                        </div>
                        <span className="text-sm capitalize text-foreground">{length}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Clear History */}
                <div className="border-t border-border pt-6">
                  <button
                    onClick={onClearHistory}
                    className="w-full px-4 py-3 text-sm font-medium border border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors"
                  >
                    Clear All History
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}

// ─── ErrorBoundary ───────────────────────────────────────────────────────────

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button onClick={() => this.setState({ hasError: false, error: '' })} className="px-4 py-2 bg-primary text-primary-foreground text-sm">
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Page() {
  // ── State ──────────────────────────────────────────────────────────────────
  const [screen, setScreen] = useState<'home' | 'answer'>('home')
  const [query, setQuery] = useState('')
  const [currentQuery, setCurrentQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [response, setResponse] = useState<ClarityResponse | null>(null)
  const [expandedData, setExpandedData] = useState<ClarityResponse | null>(null)
  const [isExpanded, setIsExpanded] = useState(false)
  const [expandLoading, setExpandLoading] = useState(false)
  const [cardVisible, setCardVisible] = useState(false)
  const [expandVisible, setExpandVisible] = useState(false)

  // Drawer
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerFilter, setDrawerFilter] = useState('')

  // History & Bookmarks
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([])

  // Settings
  const [settings, setSettings] = useState<AppSettings>({ readingLevel: 'standard', answerLength: 'medium' })

  // Voice
  const [isListening, setIsListening] = useState(false)
  const [voiceSupported, setVoiceSupported] = useState(false)
  const recognitionRef = useRef<any>(null)

  // TTS
  const [isSpeaking, setIsSpeaking] = useState(false)

  // Copy feedback
  const [copyFeedback, setCopyFeedback] = useState(false)

  // Feedback
  const [feedbackGiven, setFeedbackGiven] = useState<'up' | 'down' | null>(null)

  // Sample data toggle
  const [showSample, setShowSample] = useState(false)

  // Active agent
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Input ref
  const inputRef = useRef<HTMLInputElement>(null)

  // ── Load from storage ──────────────────────────────────────────────────────
  useEffect(() => {
    setHistory(loadFromStorage<HistoryItem[]>(STORAGE_KEYS.history, []))
    setBookmarks(loadFromStorage<BookmarkItem[]>(STORAGE_KEYS.bookmarks, []))
    setSettings(loadFromStorage<AppSettings>(STORAGE_KEYS.settings, { readingLevel: 'standard', answerLength: 'medium' }))

    // Check voice support
    if (typeof window !== 'undefined') {
      const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      if (SR) {
        setVoiceSupported(true)
      }
    }
  }, [])

  // Save to storage when changed
  useEffect(() => {
    if (history.length > 0) saveToStorage(STORAGE_KEYS.history, history)
  }, [history])

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.bookmarks, bookmarks)
  }, [bookmarks])

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.settings, settings)
  }, [settings])

  // ── Handle sample data toggle ──────────────────────────────────────────────
  useEffect(() => {
    if (showSample) {
      setScreen('answer')
      setCurrentQuery('What is gravity?')
      setResponse(SAMPLE_RESPONSE)
      setExpandedData(SAMPLE_EXPANDED)
      setCardVisible(true)
    } else {
      if (response === SAMPLE_RESPONSE) {
        setScreen('home')
        setCurrentQuery('')
        setResponse(null)
        setExpandedData(null)
        setIsExpanded(false)
        setCardVisible(false)
        setExpandVisible(false)
      }
    }
  }, [showSample])

  // ── Query Agent ────────────────────────────────────────────────────────────
  const handleSearch = useCallback(async (searchQuery?: string) => {
    const q = (searchQuery ?? query).trim()
    if (!q) return

    setShowSample(false)
    setLoading(true)
    setError('')
    setResponse(null)
    setExpandedData(null)
    setIsExpanded(false)
    setExpandVisible(false)
    setCardVisible(false)
    setFeedbackGiven(null)
    setCurrentQuery(q)
    setScreen('answer')
    setActiveAgentId(AGENT_ID)

    const prefix = `[LEVEL:${settings.readingLevel}] [LENGTH:${settings.answerLength}] `
    try {
      const result = await callAIAgent(prefix + q, AGENT_ID)
      setActiveAgentId(null)

      if (result?.success) {
        const parsed = parseAgentResponse(result)
        if (parsed) {
          setResponse(parsed)
          setTimeout(() => setCardVisible(true), 50)
          // Save to history
          const newItem: HistoryItem = { query: q, response: parsed, timestamp: Date.now() }
          setHistory(prev => [newItem, ...prev.slice(0, 49)])
        } else {
          setError('Could not parse the response. Please try again.')
        }
      } else {
        setError(result?.error ?? 'Something went wrong. Try rephrasing your question.')
      }
    } catch (e) {
      setActiveAgentId(null)
      setError('Network error. Please check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }, [query, settings])

  // ── Expand Topic ───────────────────────────────────────────────────────────
  const handleExpand = useCallback(async () => {
    if (isExpanded) {
      setExpandVisible(false)
      setTimeout(() => setIsExpanded(false), 500)
      return
    }

    // If sample data, just show
    if (showSample && expandedData) {
      setIsExpanded(true)
      setTimeout(() => setExpandVisible(true), 50)
      return
    }

    setExpandLoading(true)
    setActiveAgentId(AGENT_ID)

    const prefix = `[LEVEL:${settings.readingLevel}] [LENGTH:${settings.answerLength}] `
    try {
      const result = await callAIAgent(prefix + '[EXPAND] ' + currentQuery, AGENT_ID)
      setActiveAgentId(null)

      if (result?.success) {
        const parsed = parseAgentResponse(result)
        if (parsed) {
          setExpandedData(parsed)
          setIsExpanded(true)
          setTimeout(() => setExpandVisible(true), 50)
        }
      }
    } catch {
      setActiveAgentId(null)
    } finally {
      setExpandLoading(false)
    }
  }, [isExpanded, showSample, expandedData, currentQuery, settings])

  // ── Voice Input ────────────────────────────────────────────────────────────
  const toggleVoice = useCallback(() => {
    if (!voiceSupported) return

    if (isListening) {
      recognitionRef.current?.stop()
      setIsListening(false)
      return
    }

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    const recognition = new SR()
    recognition.continuous = false
    recognition.interimResults = false
    recognition.lang = 'en-US'

    recognition.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript ?? ''
      if (transcript) {
        setQuery(transcript)
        setIsListening(false)
        // Auto-submit after brief delay
        setTimeout(() => handleSearch(transcript), 300)
      }
    }

    recognition.onerror = () => {
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognitionRef.current = recognition
    recognition.start()
    setIsListening(true)
  }, [isListening, voiceSupported, handleSearch])

  // ── TTS ────────────────────────────────────────────────────────────────────
  const toggleTTS = useCallback(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return

    if (isSpeaking) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
      return
    }

    if (!response) return

    const text = [
      response.explanation ?? '',
      response.why_it_matters ?? '',
      response.example ?? '',
    ].filter(Boolean).join('. ')

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.rate = 0.9
    utterance.onend = () => setIsSpeaking(false)
    utterance.onerror = () => setIsSpeaking(false)
    window.speechSynthesis.speak(utterance)
    setIsSpeaking(true)
  }, [isSpeaking, response])

  // ── Copy ───────────────────────────────────────────────────────────────────
  const handleCopy = useCallback(async () => {
    if (!response) return
    const text = `${currentQuery}\n\nWhat it is: ${response.explanation ?? ''}\n\nWhy it matters: ${response.why_it_matters ?? ''}\n\nReal example: ${response.example ?? ''}`
    try {
      await navigator.clipboard.writeText(text)
      setCopyFeedback(true)
      setTimeout(() => setCopyFeedback(false), 2000)
    } catch { /* clipboard not available */ }
  }, [response, currentQuery])

  // ── Share ──────────────────────────────────────────────────────────────────
  const handleShare = useCallback(async () => {
    if (!response) return
    const text = `${currentQuery}\n\n${response.explanation ?? ''}`
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: currentQuery, text })
      } catch { /* user cancelled */ }
    } else {
      try {
        await navigator.clipboard.writeText(text)
        setCopyFeedback(true)
        setTimeout(() => setCopyFeedback(false), 2000)
      } catch { /* fallback failed */ }
    }
  }, [response, currentQuery])

  // ── Bookmark ───────────────────────────────────────────────────────────────
  const isBookmarked = bookmarks.some(b => b.query === currentQuery)

  const toggleBookmark = useCallback(() => {
    if (!response) return
    if (isBookmarked) {
      setBookmarks(prev => prev.filter(b => b.query !== currentQuery))
    } else {
      setBookmarks(prev => [{ query: currentQuery, response, timestamp: Date.now() }, ...prev])
    }
  }, [response, currentQuery, isBookmarked])

  // ── Load from history/bookmarks ────────────────────────────────────────────
  const loadItem = useCallback((item: HistoryItem | BookmarkItem) => {
    setShowSample(false)
    setCurrentQuery(item.query)
    setResponse(item.response)
    setExpandedData(null)
    setIsExpanded(false)
    setExpandVisible(false)
    setFeedbackGiven(null)
    setScreen('answer')
    setDrawerOpen(false)
    setError('')
    setLoading(false)
    setTimeout(() => setCardVisible(true), 50)
  }, [])

  // ── Back to home ───────────────────────────────────────────────────────────
  const goHome = useCallback(() => {
    setScreen('home')
    setQuery('')
    setCurrentQuery('')
    setResponse(null)
    setExpandedData(null)
    setIsExpanded(false)
    setExpandVisible(false)
    setCardVisible(false)
    setError('')
    setFeedbackGiven(null)
    setShowSample(false)
    if (isSpeaking && typeof window !== 'undefined') {
      window.speechSynthesis?.cancel()
      setIsSpeaking(false)
    }
  }, [isSpeaking])

  // Related topics
  const relatedTopics = Array.isArray(response?.related_topics) ? response.related_topics : []

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground">
        {/* ─── Header ─────────────────────────────────────────────────── */}
        <header className="border-b border-border bg-card">
          <div className="max-w-[680px] mx-auto px-4 h-14 flex items-center justify-between">
            <button onClick={goHome} className="flex items-baseline gap-2">
              <span className="font-serif text-lg font-bold tracking-tight text-foreground">Daily Concepts</span>
            </button>
            <div className="flex items-center gap-3">
              {/* Sample Data Toggle */}
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <span className="text-xs text-muted-foreground">Sample</span>
                <div className="relative">
                  <input type="checkbox" checked={showSample} onChange={(e) => setShowSample(e.target.checked)} className="sr-only peer" />
                  <div className="w-9 h-5 bg-muted peer-checked:bg-foreground transition-colors" />
                  <div className="absolute left-0.5 top-0.5 w-4 h-4 bg-card transition-transform peer-checked:translate-x-4" />
                </div>
              </label>
              <button onClick={() => setDrawerOpen(true)} className="w-11 h-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors">
                <FiMenu size={20} />
              </button>
            </div>
          </div>
        </header>

        {/* ─── Drawer ─────────────────────────────────────────────────── */}
        <Drawer
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          history={showSample ? SAMPLE_HISTORY : history}
          bookmarks={bookmarks}
          settings={settings}
          onLoadItem={loadItem}
          onDeleteHistory={(idx) => setHistory(prev => prev.filter((_, i) => i !== idx))}
          onDeleteBookmark={(idx) => setBookmarks(prev => prev.filter((_, i) => i !== idx))}
          onClearHistory={() => {
            setHistory([])
            if (typeof window !== 'undefined') {
              localStorage.removeItem(STORAGE_KEYS.history)
            }
          }}
          onUpdateSettings={setSettings}
          filterText={drawerFilter}
          onFilterChange={setDrawerFilter}
        />

        {/* ─── Main Content ───────────────────────────────────────────── */}
        <main className="max-w-[680px] mx-auto px-4 pb-24">
          {/* ─── Home Screen ────────────────────────────────────────── */}
          {screen === 'home' && (
            <div className="pt-16 md:pt-24">
              {/* Hero */}
              <div className="text-center mb-10">
                <h1 className="font-serif text-4xl md:text-5xl font-bold tracking-tight text-foreground mb-3">Daily Concepts</h1>
                <p className="text-base text-muted-foreground">Explained Simply</p>
              </div>

              {/* Search Bar */}
              <div className="relative mb-8">
                <div className="relative flex items-center border border-border bg-card">
                  <FiSearch className="absolute left-4 text-muted-foreground" size={18} />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleSearch() }}
                    placeholder="Ask me anything: 'What is gravity?' or 'How does WiFi work?'"
                    className="w-full h-14 pl-11 pr-24 text-base bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  <div className="absolute right-2 flex items-center gap-1">
                    {voiceSupported && (
                      <button
                        onClick={toggleVoice}
                        className={`w-10 h-10 flex items-center justify-center transition-colors ${isListening ? 'text-destructive' : 'text-muted-foreground hover:text-foreground'}`}
                        aria-label={isListening ? 'Stop listening' : 'Voice search'}
                      >
                        {isListening ? (
                          <div className="relative">
                            <FiMic size={18} />
                            <span className="absolute -inset-1 border-2 border-destructive animate-ping opacity-30" />
                          </div>
                        ) : (
                          <FiMic size={18} />
                        )}
                      </button>
                    )}
                    <button
                      onClick={() => handleSearch()}
                      disabled={!query.trim()}
                      className="w-10 h-10 flex items-center justify-center bg-primary text-primary-foreground disabled:opacity-30 transition-opacity"
                      aria-label="Search"
                    >
                      <FiSearch size={16} />
                    </button>
                  </div>
                </div>
                {isListening && (
                  <p className="mt-2 text-xs text-destructive text-center">Listening... speak now</p>
                )}
              </div>

              {/* Popular Topics */}
              <div>
                <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Popular Topics</p>
                <div className="flex flex-wrap gap-2">
                  {POPULAR_TOPICS.map(topic => (
                    <button
                      key={topic}
                      onClick={() => {
                        setQuery(topic)
                        handleSearch(topic)
                      }}
                      className="px-4 py-2 text-sm font-medium border border-border bg-card text-foreground hover:bg-secondary transition-colors"
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              </div>

              {/* How it works */}
              <div className="mt-12 border-t border-border pt-8">
                <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-4">How it works</p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="border border-border p-4">
                    <p className="font-serif text-2xl font-bold text-foreground mb-1">1</p>
                    <p className="text-sm text-muted-foreground">Ask any concept or question you want to understand</p>
                  </div>
                  <div className="border border-border p-4">
                    <p className="font-serif text-2xl font-bold text-foreground mb-1">2</p>
                    <p className="text-sm text-muted-foreground">Get a clear, structured explanation in seconds</p>
                  </div>
                  <div className="border border-border p-4">
                    <p className="font-serif text-2xl font-bold text-foreground mb-1">3</p>
                    <p className="text-sm text-muted-foreground">Expand for deeper insights, misconceptions, and tips</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ─── Answer Screen ──────────────────────────────────────── */}
          {screen === 'answer' && (
            <div className="pt-6">
              {/* Back */}
              <button onClick={goHome} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-6">
                <FiArrowLeft size={16} />
                <span>Back to Search</span>
              </button>

              {/* Question */}
              <h2 className="font-serif text-2xl md:text-3xl font-bold tracking-tight text-foreground mb-6">{currentQuery}</h2>

              {/* Loading */}
              {loading && <SkeletonLoader />}

              {/* Error */}
              {error && !loading && (
                <div className="border border-destructive p-6">
                  <p className="text-sm text-destructive mb-3">{error}</p>
                  <button onClick={() => handleSearch(currentQuery)} className="px-4 py-2 text-sm font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity">
                    Try Again
                  </button>
                </div>
              )}

              {/* Answer Card */}
              {response && !loading && (
                <div>
                  <AnswerCard data={response} visible={cardVisible} />

                  {/* Action Icons */}
                  <div className="flex items-center justify-between mt-4 py-3 border-b border-border">
                    <div className="flex items-center gap-1">
                      <button onClick={toggleTTS} className="w-11 h-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors" aria-label={isSpeaking ? 'Stop reading' : 'Read aloud'}>
                        {isSpeaking ? <FiVolumeX size={18} /> : <FiVolume2 size={18} />}
                      </button>
                      <button onClick={handleCopy} className="w-11 h-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors relative" aria-label="Copy">
                        <FiCopy size={18} />
                        {copyFeedback && (
                          <span className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs bg-foreground text-background px-2 py-0.5 whitespace-nowrap">Copied!</span>
                        )}
                      </button>
                      <button onClick={handleShare} className="w-11 h-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors" aria-label="Share">
                        <FiShare2 size={18} />
                      </button>
                      <button onClick={toggleBookmark} className={`w-11 h-11 flex items-center justify-center transition-colors ${isBookmarked ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`} aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark'}>
                        <FiStar size={18} fill={isBookmarked ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => setFeedbackGiven('up')} className={`w-11 h-11 flex items-center justify-center transition-colors ${feedbackGiven === 'up' ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'}`} aria-label="Helpful">
                        <FiThumbsUp size={16} />
                      </button>
                      <button onClick={() => setFeedbackGiven('down')} className={`w-11 h-11 flex items-center justify-center transition-colors ${feedbackGiven === 'down' ? 'text-destructive' : 'text-muted-foreground hover:text-foreground'}`} aria-label="Not helpful">
                        <FiThumbsDown size={16} />
                      </button>
                    </div>
                  </div>
                  {feedbackGiven && (
                    <p className="text-xs text-muted-foreground mt-2">{feedbackGiven === 'up' ? 'Thanks for the feedback!' : 'We will try to improve.'}</p>
                  )}

                  {/* Expand / Collapse */}
                  <div className="mt-6">
                    <button
                      onClick={handleExpand}
                      disabled={expandLoading}
                      className="w-full h-12 flex items-center justify-center gap-2 text-sm font-medium bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      {expandLoading ? (
                        <>
                          <FiLoader className="animate-spin" size={16} />
                          <span>Loading deeper dive...</span>
                        </>
                      ) : isExpanded ? (
                        <>
                          <FiChevronUp size={16} />
                          <span>Collapse</span>
                        </>
                      ) : (
                        <>
                          <FiChevronDown size={16} />
                          <span>Expand Topic</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Expanded Section */}
                  {isExpanded && expandedData && (
                    <ExpandedSection data={expandedData} visible={expandVisible} />
                  )}

                  {/* Related Topics */}
                  {relatedTopics.length > 0 && (
                    <div className="mt-8">
                      <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Related Topics</p>
                      <div className="flex flex-wrap gap-2">
                        {relatedTopics.map((topic, i) => (
                          <button
                            key={i}
                            onClick={() => {
                              setQuery(topic)
                              handleSearch(topic)
                            }}
                            className="px-4 py-2 text-sm font-medium border border-border bg-card text-foreground hover:bg-secondary transition-colors"
                          >
                            {topic}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Mode indicator */}
                  {response?.mode && (
                    <div className="mt-6 text-xs text-muted-foreground">
                      Mode: <span className="capitalize">{response.mode}</span>
                    </div>
                  )}

                  {/* New Search */}
                  <div className="mt-8 border-t border-border pt-6">
                    <p className="text-xs font-medium tracking-widest uppercase text-muted-foreground mb-3">Ask Another Question</p>
                    <div className="relative flex items-center border border-border bg-card">
                      <FiSearch className="absolute left-4 text-muted-foreground" size={16} />
                      <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') handleSearch() }}
                        placeholder="Ask something else..."
                        className="w-full h-12 pl-10 pr-14 text-sm bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                      />
                      <button
                        onClick={() => handleSearch()}
                        disabled={!query.trim()}
                        className="absolute right-2 w-9 h-9 flex items-center justify-center bg-primary text-primary-foreground disabled:opacity-30 transition-opacity"
                        aria-label="Search"
                      >
                        <FiSearch size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </main>

        {/* ─── Agent Info Footer ───────────────────────────────────────── */}
        <footer className="fixed bottom-0 left-0 right-0 bg-card border-t border-border z-30">
          <div className="max-w-[680px] mx-auto px-4 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 ${activeAgentId ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/40'}`} />
              <span className="text-xs text-muted-foreground">{AGENT_NAME}</span>
            </div>
            {activeAgentId && (
              <span className="text-xs text-muted-foreground">Processing...</span>
            )}
          </div>
        </footer>
      </div>
    </ErrorBoundary>
  )
}
