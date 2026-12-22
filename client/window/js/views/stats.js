import { createKeyboard, physicalKey } from '../keyboard.js'

const CHART_STEP = 20
const CHART_MIN_MAX = 60
const HEAT_MIN = 10
const HEAT_MAX = 93
const HOT_THRESHOLD = 50
const ERRORS_SHOWN = 5
const NOTE_KEYS = 4
const KEY_NAMES = { ' ': '␣' }

const RANGE_TEXT = {
	week: { period: 'Seven days', empty: 'No sittings in the last seven days.', previous: 'on last week' },
	all: { period: 'All time', empty: 'No sittings yet - finish a test to fill the ledger.', previous: 'since the first sittings' }
}

export function setup(container, navigate) {
	const $ = selector => container.querySelector(selector)
	const keyboardElement = $('.heat-keyboard')
	const tabs = container.querySelectorAll('.range button')
	const cache = new Map()
	let current

	createKeyboard(keyboardElement)

	async function show(range) {
		current = range

		for (const tab of tabs) {
			tab.ariaSelected = String(tab.dataset.range === range)
		}

		if (!cache.has(range)) {
			$('.stats-summary').textContent = 'Opening the ledger...'

			const { status, data } = await api.getStats(range)

			if (!keyboardElement.isConnected || current !== range) return

			if (status === 401) {
				localStorage.removeItem('token')
				return navigate('/login')
			}

			if (status !== 200) {
				$('.stats-summary').textContent = data.error
				return
			}

			cache.set(range, data)
		}

		render($, keyboardElement, cache.get(range))
	}

	for (const tab of tabs) {
		tab.addEventListener('click', () => show(tab.dataset.range))
	}

	show('week')
}

function render($, keyboardElement, stats) {
	const text = RANGE_TEXT[stats.range]
	const rates = rateKeys(stats.keys, stats.minAttempts)

	$('.stats-summary').textContent = stats.sittings > 0
		? `${text.period} at the desk - ${plural(stats.sittings, 'sitting')}, ${plural(stats.keystrokes, 'keystroke')}.`
		: text.empty

	$('.kpis').replaceChildren(...describeKpis(stats, text).map(createKpi))
	$('.best-speed').textContent = `best: ${stats.bestWpm} wpm`
	renderSpeed($, stats)
	renderErrors($('.error-list'), rates)
	renderHeatmap(keyboardElement, rates)
	renderSlips($('.slip-list'), stats.slips)
	$('.sticky-text').textContent = describeTypos(stats.keys)
}

function describeKpis(stats, text) {
	const { sittings, avgWpm, accuracy, durationMs, comparison, stars, maxStars, starsGained, firstSitting } = stats
	const time = splitDuration(durationMs)

	const speedDelta = comparison && avgWpm - comparison.avgWpm
	const accuracyDelta = comparison && Math.round((accuracy - comparison.accuracy) * 10) / 10

	return [
		{
			label: 'Average speed',
			value: avgWpm,
			unit: 'wpm',
			note: sittings === 0 ? 'nothing struck yet' : comparison ? `${signed(speedDelta)} ${text.previous}` : 'nothing earlier to compare',
			up: speedDelta > 0
		},
		{
			label: 'Accuracy',
			value: accuracy.toFixed(1),
			unit: '%',
			note: sittings === 0 ? 'nothing struck yet' : comparison ? `${signed(accuracyDelta)} points` : 'nothing earlier to compare',
			up: accuracyDelta > 0
		},
		{
			label: 'Time at the desk',
			value: time.value,
			unit: time.unit,
			note: sittings > 0 ? `${(durationMs / sittings / 60000).toFixed(1)} min a sitting` : 'no sittings yet'
		},
		{
			label: 'Stars stamped',
			value: stars,
			unit: `of ${maxStars}`,
			note: starsGained !== null
				? starsGained > 0 ? `+${starsGained} this week` : 'none new this week'
				: firstSitting ? `since ${formatDay(firstSitting)}` : 'none yet',
			up: starsGained > 0
		}
	]
}

function createKpi({ label, value, unit, note, up }) {
	const item = document.createElement('div')
	item.innerHTML = `
		<dt class="caps"></dt>
		<dd class="kpi-value"><strong></strong> <span></span></dd>
		<dd class="kpi-note"></dd>
	`
	item.querySelector('dt').textContent = label
	item.querySelector('strong').textContent = value
	item.querySelector('.kpi-value span').textContent = unit

	const noteElement = item.querySelector('.kpi-note')
	noteElement.textContent = note
	noteElement.classList.toggle('up', Boolean(up))

	return item
}

function renderSpeed($, { bars, bestWpm }) {
	const top = Math.max(CHART_MIN_MAX, Math.ceil(bestWpm / CHART_STEP) * CHART_STEP)
	const gridLabels = [...$('.speed-grid').querySelectorAll('.caps')]

	gridLabels.forEach((label, index) => {
		label.textContent = Math.round(top * (gridLabels.length - 1 - index) / (gridLabels.length - 1))
	})

	$('.speed-bars').replaceChildren(...bars.map(({ date, wpm }, index) => {
		const bar = document.createElement('li')
		bar.style.height = `${(wpm ?? 0) / top * 100}%`
		bar.title = wpm === null ? `${formatDay(date)}: no sittings` : `${formatDay(date)}: ${wpm} wpm`

		if (index === bars.length - 1 && wpm !== null) {
			bar.className = 'latest'
			bar.dataset.value = wpm
		}

		return bar
	}))

	const labels = bars.length > 0
		? [formatDay(bars[0].date), formatDay(bars[Math.floor((bars.length - 1) / 2)].date), 'today']
		: []

	$('.speed-labels').replaceChildren(...labels.map(text => {
		const label = document.createElement('span')
		label.textContent = text
		return label
	}))
}

function rateKeys(keys, minAttempts) {
	const totals = new Map()

	for (const { key, hits, misses } of keys) {
		const physical = physicalKey(key)
		const total = totals.get(physical) ?? { hits: 0, misses: 0 }
		total.hits += hits
		total.misses += misses
		totals.set(physical, total)
	}

	const rates = new Map()

	for (const [key, { hits, misses }] of totals) {
		if (hits + misses >= minAttempts) rates.set(key, { rate: misses / (hits + misses), misses })
	}

	return rates
}

function renderErrors(list, rates) {
	const top = [...rates]
		.filter(([, { misses }]) => misses > 0)
		.sort(([, a], [, b]) => b.rate - a.rate || b.misses - a.misses)
		.slice(0, ERRORS_SHOWN)

	if (top.length === 0) {
		list.replaceChildren(emptyItem('Not enough strikes yet'))
		return
	}

	const highest = top[0][1].rate

	list.replaceChildren(...top.map(([key, { rate }], index) => {
		const ratio = rate / highest
		const item = document.createElement('li')
		item.style.setProperty('--i', index)
		item.style.setProperty('--ratio', ratio)
		item.innerHTML = `
			<span class="key tiny"></span>
			<span class="track">
				<img src="/assets/stats/track-line.svg" width="152" height="1" alt="">
				<span class="fill"></span>
			</span>
			<span class="rate"></span>
		`
		item.querySelector('.key').textContent = keyName(key)
		item.querySelector('.rate').textContent = `${(rate * 100).toFixed(1)}%`

		const fill = item.querySelector('.fill')
		fill.style.width = `${ratio * 78.5}%`
		fill.style.opacity = 0.38 + 0.62 * ratio

		return item
	}))
}

function renderHeatmap(keyboardElement, rates) {
	const keys = [...keyboardElement.querySelectorAll('.key:not(.small)')]
		.filter(keyElement => keyElement.textContent)

	const values = keys.map(keyElement => rates.get(keyElement.textContent.toLowerCase())?.rate ?? 0)
	const lowest = Math.min(...values)
	const range = Math.max(...values) - lowest || 1

	keys.forEach((keyElement, index) => {
		const known = rates.has(keyElement.textContent.toLowerCase())
		const heat = HEAT_MIN + (HEAT_MAX - HEAT_MIN) * (values[index] - lowest) / range

		keyElement.style.setProperty('--heat', `${heat}%`)
		keyElement.classList.add('heat')
		keyElement.classList.toggle('hot', heat > HOT_THRESHOLD)
		keyElement.title = known ? `${(values[index] * 100).toFixed(1)}% in error` : 'Not enough strikes yet'
	})
}

function renderSlips(list, slips) {
	if (slips.length === 0) {
		list.replaceChildren(emptyItem('No slips yet'))
		return
	}

	list.replaceChildren(...slips.map(({ key, struck, count }) => {
		const item = document.createElement('li')
		item.innerHTML = `
			<span>meant <span class="meant"></span>, struck <strong></strong></span>
			<img class="leader" src="/assets/stats/leader-line.svg" width="80" height="1" alt="">
			<span class="count"></span>
		`
		item.querySelector('.meant').textContent = KEY_NAMES[key] ?? key
		item.querySelector('strong').textContent = KEY_NAMES[struck] ?? struck
		item.querySelector('.count').textContent = `${count}×`

		return item
	}))
}

function describeTypos(keys) {
	const misses = new Map()

	for (const { key, misses: count } of keys) {
		const physical = physicalKey(key)
		misses.set(physical, (misses.get(physical) ?? 0) + count)
	}

	const total = [...misses.values()].reduce((sum, count) => sum + count, 0)

	if (total === 0) return 'No typos yet - keep the ribbon clean.'

	const worst = [...misses]
		.filter(([, count]) => count > 0)
		.sort(([, a], [, b]) => b - a)
		.slice(0, NOTE_KEYS)

	const share = Math.round(worst.reduce((sum, [, count]) => sum + count, 0) / total * 100)

	return `${share}% of typos land on ${worst.map(([key]) => keyName(key)).join(' ')}.`
}

function emptyItem(text) {
	const item = document.createElement('li')
	item.className = 'caps'
	item.textContent = text
	return item
}

function keyName(key) {
	return KEY_NAMES[key] ?? key.toUpperCase()
}

function splitDuration(ms) {
	const minutes = Math.round(ms / 60000)

	if (minutes < 60) return { value: minutes, unit: 'min' }

	return { value: `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}`, unit: 'min' }
}

function formatDay(date) {
	const [year, month, day] = date.slice(0, 10).split('-').map(Number)

	return new Date(year, month - 1, day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

function signed(number) {
	return number > 0 ? `+${number}` : String(number)
}

function plural(count, word) {
	return `${count.toLocaleString('en-GB')} ${word}${count === 1 ? '' : 's'}`
}
