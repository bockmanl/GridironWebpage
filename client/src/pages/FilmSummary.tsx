import { useState } from 'react'
import { apiRequest } from '../api'

/*
 * AI-assisted scaffolding: the film-summary panel was reviewed for structured
 * scouting output, loading/error states, and retry behavior.
 */
interface FilmSummaryResult {
  executiveSummary: string
  opponentTendencies: string[]
  keyTimestamps: Array<{ time: string; takeaway: string }>
  practiceFocusAreas: string[]
}

interface FilmSummaryProps {
  entryId: string
}

export default function FilmSummary({ entryId }: FilmSummaryProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [summary, setSummary] = useState<FilmSummaryResult | null>(null)

  async function generateSummary() {
    setIsOpen(true)
    setIsLoading(true)
    setError('')
    setSummary(null)
    try {
      const result = await apiRequest<FilmSummaryResult>('/api/ai/film-summary', {
        method: 'POST',
        body: JSON.stringify({ entryId }),
      })
      setSummary(result)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not summarize this film session.',
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="film-ai-summary">
      <button
        className="film-ai-summary-button"
        type="button"
        onClick={() => void generateSummary()}
        disabled={isLoading}
      >
        {isLoading ? 'Analyzing film…' : 'Summarize Film Session'}
      </button>

      {isOpen && (
        <section
          className="film-ai-panel"
          aria-label="AI Scouting Breakdown"
          aria-busy={isLoading}
          aria-live="polite"
        >
          <div className="film-ai-panel-heading">
            <div>
              <p className="film-ai-eyebrow">AI SCOUTING BREAKDOWN</p>
              <h4>Session insights</h4>
            </div>
            <button
              className="film-ai-collapse"
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Collapse scouting breakdown"
            >
              Hide
            </button>
          </div>

          {isLoading ? (
            <p className="film-ai-loading" role="status">Analyzing notes and timestamped plays…</p>
          ) : error ? (
            <div className="film-ai-error" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => void generateSummary()}>
                Retry
              </button>
            </div>
          ) : summary ? (
            <div className="film-ai-content">
              <section className="film-ai-section">
                <h5>Executive summary</h5>
                <p>{summary.executiveSummary}</p>
              </section>

              <section className="film-ai-section">
                <h5>Opponent tendencies</h5>
                <ul>
                  {summary.opponentTendencies.map((tendency, index) => (
                    <li key={`${index}-${tendency}`}>{tendency}</li>
                  ))}
                </ul>
              </section>

              <section className="film-ai-section">
                <h5>Key timestamps</h5>
                {summary.keyTimestamps.length ? (
                  <ol className="film-ai-timestamps">
                    {summary.keyTimestamps.map((item, index) => (
                      <li key={`${index}-${item.time}`}>
                        <time>{item.time}</time>
                        <span>{item.takeaway}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p>No timestamped plays were provided.</p>
                )}
              </section>

              <section className="film-ai-section">
                <h5>Practice focus areas</h5>
                <ul>
                  {summary.practiceFocusAreas.map((focus, index) => (
                    <li key={`${index}-${focus}`}>{focus}</li>
                  ))}
                </ul>
              </section>
            </div>
          ) : null}
        </section>
      )}
    </div>
  )
}
