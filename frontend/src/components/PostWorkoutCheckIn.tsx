import { useStore } from '../store/useStore.js'
import { fmtDate } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { sameWorkout } from '../lib/workout-date.js'
import {
  POST_WORKOUT_FEELINGS,
  POST_WORKOUT_ACTIONS,
  applyPostWorkoutFeedback,
  defaultActionForFeeling,
} from '../lib/post-workout.js'
import Icon from './Icon.jsx'

// Post-workout "How did you feel?" check-in (lib/post-workout.ts).
// Shown inside FinishSummary (with applyRest = true) so picking a feeling immediately adjusts
// next-session targets in LastAndNext and optionally schedules 1–2 rest days in S.dayPlan; also
// embedded in WorkoutDetail (applyRest = false) so historical feelings stay editable without
// touching future calendar days.
export default function PostWorkoutCheckIn({ w, applyRest = true }: { w: any; applyRest?: boolean }) {
  const st = useStore(s => s.S)
  const update = useStore(s => s.update)
  const rec = (st.workouts || []).find(x => x && sameWorkout(x, w)) || w
  const feeling = rec?.feeling || null
  const action = rec?.postAction || null
  const restDates: string[] = Array.isArray(rec?.restDates) ? rec.restDates : []

  const pickFeeling = (id: (typeof POST_WORKOUT_FEELINGS)[number]['id']) => {
    update(s => {
      applyPostWorkoutFeedback(
        s,
        rec,
        feeling === id ? { feeling: null, applyRest } : { feeling: id, action: defaultActionForFeeling(id), applyRest },
      )
    })
    useStore.getState().autoBackupNow()
  }

  const pickAction = (id: (typeof POST_WORKOUT_ACTIONS)[number]['id']) => {
    update(s => {
      applyPostWorkoutFeedback(s, rec, { feeling: feeling || 'good', action: id, applyRest })
    })
    useStore.getState().autoBackupNow()
  }

  return (
    <div className="pw-checkin" data-post-workout-checkin>
      <h4 className="sec">{t('How did you feel?')}</h4>
      <div className="pw-feelings" role="group" aria-label={t('How did you feel?')}>
        {POST_WORKOUT_FEELINGS.map(f => {
          const on = feeling === f.id
          return (
            <button
              key={f.id}
              type="button"
              className={'chip ichip pw-feel' + (on ? ' on' : '')}
              aria-pressed={on}
              onClick={() => pickFeeling(f.id)}
            >
              <Icon name={f.icon} style={on ? undefined : { color: f.color }} />
              <span>{t(f.label)}</span>
            </button>
          )
        })}
      </div>
      {feeling && (
        <div className="pw-follow">
          <div className="pw-actions" role="group" aria-label={t('Next few days')}>
            {POST_WORKOUT_ACTIONS.map(a => {
              const on = action === a.id
              return (
                <button
                  key={a.id}
                  type="button"
                  className={'chip nocap pw-act' + (on ? ' on' : '')}
                  aria-pressed={on}
                  onClick={() => pickAction(a.id)}
                >
                  {t(a.label)}
                </button>
              )
            })}
          </div>
          {action === 'increase' && (
            <div className="small dim pw-note">{t('Next session will aim a step higher when targets were hit.')}</div>
          )}
          {(action === 'rest1' || action === 'rest2') && (
            <div className="small dim pw-note">
              {applyRest && restDates.length > 0
                ? t('Rest scheduled for {0}. Next session holds current targets.', restDates.map(d => fmtDate(d, true)).join(' · '))
                : t('Next session holds current targets.')}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
