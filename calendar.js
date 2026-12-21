export const defaultCalendar = {
  epochName: '',
  eras: [],
  weekdays: [],
  months: [],
  moons: [],
}

export function normalizeCalendar(raw) {
  if (!raw || typeof raw !== 'object') return { ...defaultCalendar }
  return {
    epochName: String(raw.epochName ?? '').trim(),
    eras: Array.isArray(raw.eras)
      ? raw.eras
        .map(era => ({
          id: era.id || crypto.randomUUID(),
          name: String(era.name ?? '').trim(),
          span: String(era.span ?? '').trim(),
          summary: String(era.summary ?? '').trim(),
        }))
        .filter(era => era.name)
      : [],
    weekdays: Array.isArray(raw.weekdays)
      ? raw.weekdays.map(day => String(day ?? '').trim()).filter(Boolean)
      : [],
    months: Array.isArray(raw.months)
      ? raw.months
        .map(month => ({
          id: month.id || crypto.randomUUID(),
          name: String(month.name ?? '').trim(),
          days: Math.max(1, Math.min(999, Math.round(Number(month.days) || 30))),
          season: String(month.season ?? '').trim(),
        }))
        .filter(month => month.name)
      : [],
    moons: Array.isArray(raw.moons)
      ? raw.moons
        .map(moon => ({
          id: moon.id || crypto.randomUUID(),
          name: String(moon.name ?? '').trim(),
          cycle: Math.max(1, Math.min(999, Math.round(Number(moon.cycle) || 28))),
          offset: Math.round(Number(moon.offset) || 0),
        }))
        .filter(moon => moon.name)
      : [],
  }
}

export function daysInYear(calendar) {
  const months = calendar?.months ?? []
  return months.reduce((total, month) => total + (Number(month.days) || 0), 0)
}

export function dayOfYear(calendar, monthIndex, day) {
  const months = calendar?.months ?? []
  if (!months.length || monthIndex < 0 || monthIndex >= months.length) return 0
  let sum = 0
  for (let i = 0; i < monthIndex; i++) {
    sum += Number(months[i].days) || 0
  }
  return sum + Math.max(1, Math.min(Number(months[monthIndex].days) || 1, Number(day) || 1))
}

export function absoluteDay(calendar, year, monthIndex, day) {
  const yearLength = daysInYear(calendar)
  if (!yearLength) return 0
  return (Number(year) || 0) * yearLength + (dayOfYear(calendar, monthIndex, day) - 1)
}

const phaseLabels = [
  'New',
  'Waxing crescent',
  'First quarter',
  'Waxing gibbous',
  'Full',
  'Waning gibbous',
  'Last quarter',
  'Waning crescent',
]

export function moonPhaseForDay(moon, totalDay) {
  const cycle = Math.max(1, Number(moon.cycle) || 28)
  const shifted = ((totalDay + (Number(moon.offset) || 0)) % cycle + cycle) % cycle
  const fraction = shifted / cycle
  const index = Math.floor(((fraction + 1 / 16) % 1) * 8)
  return {
    name: moon.name,
    phase: phaseLabels[index] ?? 'New',
    dayInCycle: shifted + 1,
    cycle,
  }
}

export function weekdayForDay(calendar, totalDay) {
  const weekdays = calendar?.weekdays ?? []
  if (!weekdays.length) return ''
  const index = ((totalDay % weekdays.length) + weekdays.length) % weekdays.length
  return weekdays[index]
}

export function sampleFantasyCalendar() {
  return normalizeCalendar({
    epochName: 'After the Glass-Tide (AGT)',
    eras: [
      { id: 'era-1', name: 'Age of Salt & Sail', span: 'Years 1 – 214 AGT', summary: 'Founding of the coastal charts and the first lighthouse compacts.' },
      { id: 'era-2', name: 'The Lantern Schism', span: 'Years 215 – 289 AGT', summary: 'Rival guilds contested sea-lanes and glassmaking monopolies.' },
      { id: 'era-3', name: 'The Quiet Concord', span: 'Years 290 – Present', summary: 'An uneasy peace kept by treaties, archivists, and tidal tolls.' },
    ],
    weekdays: ['Tideday', 'Keelday', 'Glassday', 'Wickday', 'Saltday', 'Restday'],
    months: [
      { id: 'm-1', name: 'Firstfrost', days: 30, season: 'Winter' },
      { id: 'm-2', name: 'Deepfog', days: 30, season: 'Winter' },
      { id: 'm-3', name: 'Thawbreak', days: 30, season: 'Spring' },
      { id: 'm-4', name: 'Sailrise', days: 30, season: 'Spring' },
      { id: 'm-5', name: 'Highsun', days: 32, season: 'Summer' },
      { id: 'm-6', name: 'Ambercalm', days: 32, season: 'Summer' },
      { id: 'm-7', name: 'Reapwind', days: 30, season: 'Autumn' },
      { id: 'm-8', name: 'Ashfall', days: 30, season: 'Autumn' },
      { id: 'm-9', name: 'Lanternwatch', days: 30, season: 'Winter' },
      { id: 'm-10', name: 'Longnight', days: 26, season: 'Winter' },
    ],
    moons: [
      { id: 'moon-1', name: 'Marrow', cycle: 28, offset: 3 },
      { id: 'moon-2', name: 'Cinder', cycle: 73, offset: 19 },
    ],
  })
}
