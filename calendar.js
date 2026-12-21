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
    epochName: 'Years of the Soundings',
    eras: [
      { id: 'era-1', name: 'The Orchard Years', span: 'Before the first sounding', summary: 'The ferry ran between two rows of pear trees. At low water their roots still catch the oars.' },
      { id: 'era-2', name: 'The Soundings', span: 'Years 1–58', summary: 'The pilots marked a channel past the seven stairs of Wrenmouth. Their last two records are the Long Ebb and the Bread Accord.' },
      { id: 'era-3', name: 'The Clear-Glass Tide', span: 'Year 59 to the present', summary: 'The bakers weigh each river penny twice. Few of the new shards are green enough to glaze a loaf tin.' },
    ],
    weekdays: ['Tideday', 'Keelday', 'Glassday', 'Wickday', 'Saltday', 'Restday'],
    months: [
      { id: 'm-1', name: 'Brinefrost', days: 30, season: 'Winter' },
      { id: 'm-2', name: 'First Thaw', days: 30, season: 'Spring' },
      { id: 'm-3', name: 'Reedrise', days: 30, season: 'Spring' },
      { id: 'm-4', name: 'Sailrise', days: 30, season: 'Spring' },
      { id: 'm-5', name: 'Highwater', days: 32, season: 'Summer' },
      { id: 'm-6', name: 'Glasscalm', days: 32, season: 'Summer' },
      { id: 'm-7', name: 'Eelrun', days: 30, season: 'Autumn' },
      { id: 'm-8', name: 'Pearfall', days: 30, season: 'Autumn' },
      { id: 'm-9', name: 'Lanternwatch', days: 30, season: 'Winter' },
      { id: 'm-10', name: 'Longnight', days: 26, season: 'Winter' },
    ],
    moons: [
      { id: 'moon-1', name: 'Marrow', cycle: 28, offset: 3 },
      { id: 'moon-2', name: 'Cinder', cycle: 73, offset: 19 },
    ],
  })
}
