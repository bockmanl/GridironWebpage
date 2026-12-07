import { useEffect, useState } from 'react'
import { apiRequest } from '../api'
import './AnalyticsDashboard.css'

/*
 * AI-assisted scaffolding: the dashboard chart and KPI layout was reviewed
 * against the 14-day API contract and responsive UI requirements.
 */
interface DailyTrend {
  date: string
  label: string
  readinessScore: number | null
  sleepQuality: number | null
  fatigueLevel: number | null
  sorenessLevel: number | null
  workoutMinutes: number
  workoutCount: number
}

interface TrendsResponse {
  dailyTrends: DailyTrend[]
  summary: {
    avgReadiness7d: number | null
    totalWorkouts14d: number
    totalMinutes14d: number
    topSoreArea: string
  }
}

const lineSeries = [
  { key: 'readinessScore', label: 'Readiness', color: '#6743b7' },
  { key: 'sleepQuality', label: 'Sleep quality', color: '#248a72' },
  { key: 'fatigueLevel', label: 'Fatigue', color: '#d48724' },
  { key: 'sorenessLevel', label: 'Soreness', color: '#c75562' },
] as const

function makeLinePath(data: DailyTrend[], key: (typeof lineSeries)[number]['key']) {
  const width = 720
  const left = 38
  const right = 12
  const top = 14
  const plotWidth = width - left - right
  const plotHeight = 180
  let active = false

  return data
    .map((day, index) => {
      const value = day[key]
      if (value === null) {
        active = false
        return ''
      }
      const x = left + (data.length < 2 ? 0 : (index / (data.length - 1)) * plotWidth)
      const y = top + plotHeight - (Math.min(10, Math.max(0, value)) / 10) * plotHeight
      const command = `${active ? 'L' : 'M'} ${x.toFixed(1)} ${y.toFixed(1)}`
      active = true
      return command
    })
    .filter(Boolean)
    .join(' ')
}

function TrendLineChart({ data }: { data: DailyTrend[] }) {
  return (
    <article className="analytics-card">
      <div className="analytics-card-heading">
        <div>
          <p className="analytics-eyebrow">DAILY RECOVERY</p>
          <h2>14-Day Recovery Trend</h2>
        </div>
        <span className="analytics-card-mark" aria-hidden="true">⌁</span>
      </div>
      <ul className="analytics-legend" aria-label="Recovery chart legend">
        {lineSeries.map((series) => (
          <li key={series.key}>
            <span style={{ backgroundColor: series.color }} />
            {series.label}
          </li>
        ))}
      </ul>
      <div className="analytics-chart-wrap">
        <svg
          className="analytics-line-chart"
          viewBox="0 0 720 230"
          role="img"
          aria-label="Readiness, sleep, fatigue, and soreness across the last 14 days"
        >
          {[0, 2, 4, 6, 8, 10].map((value) => {
            const y = 194 - (value / 10) * 180
            return (
              <g key={value}>
                <line x1="38" x2="708" y1={y} y2={y} className="analytics-grid-line" />
                <text x="24" y={y + 4} className="analytics-axis-label" textAnchor="end">
                  {value}
                </text>
              </g>
            )
          })}
          {lineSeries.map((series) => (
            <path
              key={series.key}
              d={makeLinePath(data, series.key)}
              fill="none"
              stroke={series.color}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {data.map((day, index) => {
            const x = 38 + (data.length < 2 ? 0 : (index / (data.length - 1)) * 670)
            return (
              <g key={day.date}>
                {lineSeries.map((series) => {
                  const value = day[series.key]
                  if (value === null) return null
                  const y = 194 - (Math.min(10, Math.max(0, value)) / 10) * 180
                  return (
                    <circle
                      key={series.key}
                      cx={x}
                      cy={y}
                      r="3.5"
                      fill={series.color}
                    >
                      <title>
                        {`${day.date}: ${series.label} ${value}`}
                      </title>
                    </circle>
                  )
                })}
                {index % 2 === 0 && (
                  <text x={x} y="222" className="analytics-axis-label" textAnchor="middle">
                    {day.label}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>
    </article>
  )
}

function TrainingLoadChart({ data }: { data: DailyTrend[] }) {
  const maxMinutes = Math.max(30, ...data.map((day) => day.workoutMinutes))
  const maxSessions = Math.max(1, ...data.map((day) => day.workoutCount))
  return (
    <article className="analytics-card">
      <div className="analytics-card-heading">
        <div>
          <p className="analytics-eyebrow">DAILY TRAINING LOAD</p>
          <h2>14-Day Training Volume</h2>
        </div>
        <span className="analytics-card-mark analytics-mark-green" aria-hidden="true">▥</span>
      </div>
      <div className="analytics-legend">
        <span><i className="analytics-volume-key" />Minutes</span>
        <span><i className="analytics-sessions-key" />Sessions</span>
      </div>
      <div
        className="analytics-bar-chart"
        role="img"
        aria-label="Daily workout minutes and session counts across the last 14 days"
      >
        {data.map((day, index) => (
          <div
            className="analytics-bar-column"
            key={day.date}
            title={`${day.date}: ${day.workoutMinutes} minutes, ${day.workoutCount} sessions`}
          >
            <div className="analytics-bar-area">
              <span
                className="analytics-minute-bar"
                style={{ height: `${(day.workoutMinutes / maxMinutes) * 100}%` }}
              />
              <span
                className="analytics-session-bar"
                style={{ height: `${(day.workoutCount / maxSessions) * 100}%` }}
              />
            </div>
            {index % 2 === 0 && <span className="analytics-bar-label">{day.label}</span>}
          </div>
        ))}
      </div>
    </article>
  )
}

function AnalyticsDashboard() {
  const [data, setData] = useState<TrendsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryToken, setRetryToken] = useState(0)

  function retry() {
    setError('')
    setLoading(true)
    setRetryToken((value) => value + 1)
  }

  useEffect(() => {
    const controller = new AbortController()
    void apiRequest<TrendsResponse>('/api/dashboard/trends', {
      signal: controller.signal,
    })
      .then(setData)
      .catch((requestError: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Could not load recovery trends.',
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [retryToken])

  const hasEntries = Boolean(
    data?.dailyTrends.some(
      (day) => day.readinessScore !== null || day.workoutCount > 0,
    ),
  )

  return (
    <div className="analytics-dashboard">
      <section className="analytics-hero">
        <div>
          <p className="analytics-hero-kicker">RECOVERY / TRAINING INSIGHTS</p>
          <h1>Small trends. Stronger seasons.</h1>
          <p>
            See how readiness, soreness, and training load are moving across the last two weeks.
          </p>
        </div>
        <span>LAST 14 DAYS</span>
      </section>

      {error && (
        <div className="analytics-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={retry}>
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <p className="analytics-empty" role="status">Loading your 14-day trends…</p>
      ) : data ? (
        <>
          <section className="analytics-kpis" aria-label="14-day summary">
            <article>
              <span className="analytics-kpi-icon">✦</span>
              <p>7-DAY AVG READINESS</p>
              <strong>{data.summary.avgReadiness7d ?? '—'}<small> / 10</small></strong>
              <span>Based on recent check-ins</span>
            </article>
            <article>
              <span className="analytics-kpi-icon">↗</span>
              <p>14-DAY WORKOUTS</p>
              <strong>{data.summary.totalWorkouts14d}</strong>
              <span>Sessions logged</span>
            </article>
            <article>
              <span className="analytics-kpi-icon">◷</span>
              <p>TRAINING VOLUME</p>
              <strong>{data.summary.totalMinutes14d}<small> min</small></strong>
              <span>Total training time</span>
            </article>
            <article>
              <span className="analytics-kpi-icon">◎</span>
              <p>PRIMARY SORENESS FOCUS</p>
              <strong className="analytics-sore-area">{data.summary.topSoreArea}</strong>
              <span>Most selected muscle group</span>
            </article>
          </section>

          {!hasEntries && (
            <div className="analytics-empty">
              <strong>Your trend line starts with a check-in.</strong>
              <span>
                Log readiness and workouts in Recovery &amp; Workouts to see recovery and training patterns here.
              </span>
            </div>
          )}

          <section className="analytics-charts" aria-label="Recovery and training charts">
            <TrendLineChart data={data.dailyTrends} />
            <TrainingLoadChart data={data.dailyTrends} />
          </section>
        </>
      ) : null}
    </div>
  )
}

export default AnalyticsDashboard
