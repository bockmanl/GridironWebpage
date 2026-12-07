import { useState } from 'react'
import { apiRequest } from '../api'

/*
 * AI-assisted scaffolding: the recovery-plan presentation was reviewed for
 * the structured API response, retry states, and mobile layout.
 */
interface MobilityDrill {
  name: string
  duration: string
  targetArea: string
  instructions: string
}

interface RecoveryPlan {
  summary: string
  readinessStatus: string
  mobilityDrills: MobilityDrill[]
  recoveryProtocol: string[]
  workloadGuidance: string
}

function statusClass(status: string) {
  switch (status) {
    case 'Ready':
      return 'coach-status-ready'
    case 'Monitor Load':
      return 'coach-status-monitor'
    case 'Recovery Focus':
      return 'coach-status-recovery'
    default:
      return 'coach-status-needed'
  }
}

export default function RecoveryCoach() {
  const [plan, setPlan] = useState<RecoveryPlan | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function generatePlan() {
    setLoading(true)
    setError('')
    try {
      const result = await apiRequest<RecoveryPlan>('/api/ai/recovery-coach', {
        method: 'POST',
        body: JSON.stringify({}),
      })
      setPlan(result)
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Could not generate a recovery plan.',
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="coach-card" aria-labelledby="recovery-coach-title" aria-busy={loading}>
      <div className="coach-heading">
        <div>
          <p className="coach-eyebrow">PERSONALIZED RECOVERY</p>
          <h2 id="recovery-coach-title">AI Mobility &amp; Recovery Coach</h2>
          <p className="coach-intro">
            Get football-focused mobility and workload guidance from your latest check-in.
          </p>
        </div>
        <span className="coach-heading-mark" aria-hidden="true">+</span>
      </div>

      <button
        className="coach-generate-button"
        type="button"
        onClick={() => void generatePlan()}
        disabled={loading}
      >
        {loading ? 'Generating recovery plan…' : plan ? 'Generate New Plan' : 'Generate Recovery Plan'}
      </button>

      {error && (
        <div className="coach-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => void generatePlan()} disabled={loading}>
            Retry
          </button>
        </div>
      )}

      {!plan && !loading && !error && (
        <p className="coach-empty">
          Your plan will use the latest readiness check-in and the last 7 days of training.
        </p>
      )}

      {plan && (
        <div className="coach-plan" aria-live="polite">
          <div className="coach-summary">
            <div className="coach-summary-heading">
              <h3>Today&apos;s readiness</h3>
              <span className={`coach-status ${statusClass(plan.readinessStatus)}`}>
                {plan.readinessStatus}
              </span>
            </div>
            <p>{plan.summary}</p>
          </div>

          <div className="coach-section">
            <h3>Targeted mobility drills</h3>
            <div className="coach-drill-grid">
              {plan.mobilityDrills.map((drill, index) => (
                <article className="coach-drill" key={`${drill.name}-${index}`}>
                  <div className="coach-drill-heading">
                    <h4>{drill.name}</h4>
                    <span>{drill.duration}</span>
                  </div>
                  <p className="coach-target">Target: {drill.targetArea}</p>
                  <p>{drill.instructions}</p>
                </article>
              ))}
            </div>
          </div>

          <div className="coach-plan-bottom">
            <div className="coach-section">
              <h3>Post-practice recovery checklist</h3>
              <ul className="coach-checklist">
                {plan.recoveryProtocol.map((step, index) => (
                  <li key={`${step}-${index}`}>
                    <span aria-hidden="true">✓</span>
                    {step}
                  </li>
                ))}
              </ul>
            </div>
            <aside className="coach-workload">
              <h3>Next-session workload</h3>
              <p>{plan.workloadGuidance}</p>
            </aside>
          </div>
        </div>
      )}

      <p className="coach-disclaimer">
        General wellness guidance only. Stop movements that increase pain and consult an athletic trainer for persistent symptoms.
      </p>
    </section>
  )
}
