// @vitest-environment happy-dom
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { finishWorkoutNow } from './sheets.jsx'

const clone = v => JSON.parse(JSON.stringify(v))
const S = () => useStore.getState().S
const mounted = []
let host

function renderTopSheet() {
  const sheet = useUI.getState().sheets.at(-1)
  host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
}
const settle = () => act(async () => {})
const button = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)

function install({ postWorkoutCheckIn = true } = {}) {
  const st = clone(DEF)
  st.postWorkoutCheckIn = postWorkoutCheckIn
  st.routines = [{ id: 'r1', name: 'Push A', ex: [{ id: '0025', sets: 1, reps: 5, weight: 60, inc: 2.5 }] }]
  st.active = {
    id: 'fin', d: '2026-10-05', start: Date.now() - 20 * 60000,
    routineIds: ['r1'], routineId: 'r1', name: 'Push A', bw: null, cur: 0,
    entries: [{ id: '0025', rid: 'r1', target: { sets: 1, reps: 5, weight: 60, inc: 2.5 }, sets: [{ w: 60, r: 5, done: true }] }],
  }
  useStore.setState({ S: st, user: null })
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useUI.setState({ sheets: [], timer: null, work: null })
})
afterEach(() => {
  mounted.splice(0).forEach(r => act(() => r.unmount()))
  document.body.innerHTML = ''
})

describe('finish summary: post-workout check-in', () => {
  it('asks how you felt, updates Next time live, and schedules/reverts rest days', async () => {
    install()
    act(() => finishWorkoutNow())
    renderTopSheet()
    await settle()

    expect(host.querySelector('[data-post-workout-checkin]')).toBeTruthy()
    expect(host.textContent).toContain('How did you feel?')
    // Default progression after hitting 60 × 5 is +2.5 → 62.5 kg
    expect(host.textContent).toContain('62.5 kg')

    // Tap Strong → extra push (+5 → 65 kg)
    act(() => button('Strong').click())
    await settle()
    expect(S().workouts.at(-1).feeling).toBe('strong')
    expect(S().workouts.at(-1).postAction).toBe('increase')
    expect(host.textContent).toContain('65 kg')

    // Tap Tired → holds 60 kg + schedules 2026-10-06 as rest
    act(() => button('Tired').click())
    await settle()
    expect(S().workouts.at(-1).feeling).toBe('tired')
    expect(S().workouts.at(-1).postAction).toBe('rest1')
    expect(S().dayPlan['2026-10-06']).toBe('rest')
    expect(host.textContent).toContain('60 kg × 5 · same again')

    // Override to Rest 2 days
    act(() => button('Rest 2 days').click())
    await settle()
    expect(S().dayPlan['2026-10-06']).toBe('rest')
    expect(S().dayPlan['2026-10-07']).toBe('rest')

    // Tap Good → reverts auto-rest days and returns to 62.5 kg
    act(() => button('Good').click())
    await settle()
    expect(S().dayPlan['2026-10-06']).toBeUndefined()
    expect(S().dayPlan['2026-10-07']).toBeUndefined()
    expect(host.textContent).toContain('62.5 kg')
  })

  it('hides the prompt when postWorkoutCheckIn is turned off', async () => {
    install({ postWorkoutCheckIn: false })
    act(() => finishWorkoutNow())
    renderTopSheet()
    await settle()

    expect(host.querySelector('[data-post-workout-checkin]')).toBeNull()
  })
})
