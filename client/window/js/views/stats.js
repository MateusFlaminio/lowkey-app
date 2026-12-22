import { createKeyboard } from '../keyboard.js'

const CHART_MAX = 60
const HEAT_MIN = 10
const HEAT_MAX = 93
const HOT_THRESHOLD = 50

const stats = {
	week: {
		summary: 'Seven days at the desk - 12 sittings, 5,210 keystrokes.',
		kpis: [
			{ label: 'Average speed', value: '47', unit: 'wpm', note: '+3 on last week', up: true },
			{ label: 'Accuracy', value: '96.1', unit: '%', note: '+0.8 points', up: true },
			{ label: 'Time at the desk', value: '52', unit: 'min', note: '4.3 min a sitting' },
			{ label: 'Stars stamped', value: '5', unit: 'of 45', note: '+3 this week', up: true }
		],
		speed: {
			best: 52,
			bars: [44, 46, 45, 49, 47, 50, 48],
			labels: ['16 Dec', '19 Dec', 'today']
		},
		errors: {
			';': 13.6, "'": 12.1, p: 8.4, '[': 7.9, b: 6.2, q: 5.8, z: 4.9, y: 4.4, r: 4.1, '-': 3.9,
			'/': 3.7, ']': 3.5, '0': 3.2, o: 3.0, '=': 2.9, x: 2.8, e: 2.7, l: 2.6, '1': 2.4, '9': 2.3,
			'\\': 2.2, '6': 2.1, i: 2.0, ',': 2.0, '5': 1.8, w: 1.8, v: 1.7, '2': 1.6, '7': 1.5, '.': 1.5,
			m: 1.4, '`': 1.4, '3': 1.3, '4': 1.3, '8': 1.3, t: 1.2, g: 1.2, c: 1.2, u: 1.1, d: 1.1,
			n: 1.0, h: 1.0, s: 0.9, k: 0.9, a: 0.8, f: 0.7, j: 0.7
		},
		slips: [
			{ meant: ';', struck: 'l', count: 9 },
			{ meant: 'e', struck: 'r', count: 7 },
			{ meant: "'", struck: ';', count: 6 },
			{ meant: 'p', struck: 'o', count: 4 }
		],
		note: "46% of typos land on ; ' p [."
	},
	all: {
		summary: 'All time at the desk - 186 sittings, 82,415 keystrokes.',
		kpis: [
			{ label: 'Average speed', value: '42', unit: 'wpm', note: 'up from 28 at the start', up: true },
			{ label: 'Accuracy', value: '94.3', unit: '%', note: '+6.1 since the first sitting', up: true },
			{ label: 'Time at the desk', value: '14h 08', unit: 'min', note: '4.6 min a sitting' },
			{ label: 'Stars stamped', value: '31', unit: 'of 45', note: 'since 1 Sep' }
		],
		speed: {
			best: 58,
			bars: [28, 30, 31, 33, 32, 35, 37, 36, 39, 41, 40, 43, 44, 46, 45, 48],
			labels: ['1 Sep', '27 Oct', 'today']
		},
		errors: {
			';': 14.2, "'": 11.8, p: 9.1, b: 7.4, q: 6.9, '[': 6.3, z: 4.7, y: 4.9, '-': 4.5, ']': 4.5,
			'/': 4.5, '0': 4.2, r: 4.2, '=': 4.0, o: 3.8, x: 3.8, e: 3.5, l: 3.5, '1': 3.3, '9': 3.3,
			'\\': 3.3, '6': 3.1, i: 3.1, ',': 3.1, '5': 2.6, w: 2.6, v: 2.6, '2': 2.4, '7': 2.4, '.': 2.4,
			m: 2.4, '`': 2.2, '3': 2.2, '4': 2.2, '8': 2.2, t: 2.2, g: 2.2, c: 2.2, u: 2.1, d: 2.0,
			n: 2.0, h: 1.9, s: 1.7, k: 1.7, a: 1.6, f: 1.5, j: 1.5
		},
		slips: [
			{ meant: 'e', struck: 'r', count: 26 },
			{ meant: ';', struck: 'l', count: 19 },
			{ meant: "'", struck: ';', count: 14 },
			{ meant: 'i', struck: 'o', count: 11 }
		],
		note: "41% of typos land on ; ' p [."
	}
}

export function setup(container) {
	const $ = selector => container.querySelector(selector)
	const keyboardElement = $('.heat-keyboard')
	createKeyboard(keyboardElement)

	const tabs = container.querySelectorAll('.range button')

	function show(range) {
		const data = stats[range]

		for (const tab of tabs) {
			tab.ariaSelected = String(tab.dataset.range === range)
		}

		$('.stats-summary').textContent = data.summary
		$('.kpis').replaceChildren(...data.kpis.map(createKpi))
		$('.best-speed').textContent = `best: ${data.speed.best} wpm`
		renderSpeed($('.speed-bars'), $('.speed-labels'), data.speed)
		renderErrors($('.error-list'), data.errors)
		renderHeatmap(keyboardElement, data.errors)
		$('.slip-list').replaceChildren(...data.slips.map(createSlip))
		$('.sticky-text').textContent = data.note
	}

	for (const tab of tabs) {
		tab.addEventListener('click', () => show(tab.dataset.range))
	}

	show('week')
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

function renderSpeed(barsElement, labelsElement, { bars, labels }) {
	barsElement.replaceChildren(...bars.map((wpm, index) => {
		const bar = document.createElement('li')
		bar.style.height = `${Math.min(wpm / CHART_MAX, 1) * 100}%`
		bar.title = `${wpm} wpm`

		if (index === bars.length - 1) {
			bar.className = 'latest'
			bar.dataset.value = wpm
		}

		return bar
	}))

	labelsElement.replaceChildren(...labels.map(text => {
		const label = document.createElement('span')
		label.textContent = text
		return label
	}))
}

function renderErrors(list, errors) {
	const top = Object.entries(errors)
		.sort(([, a], [, b]) => b - a)
		.slice(0, 5)
	const highest = top[0]?.[1] ?? 1

	list.replaceChildren(...top.map(([key, rate]) => {
		const ratio = rate / highest
		const item = document.createElement('li')
		item.innerHTML = `
			<span class="key tiny"></span>
			<span class="track">
				<img src="/assets/stats/track-line.svg" width="152" height="1" alt="">
				<span class="fill"></span>
			</span>
			<span class="rate"></span>
		`
		item.querySelector('.key').textContent = key.toUpperCase()
		item.querySelector('.rate').textContent = `${rate.toFixed(1)}%`

		const fill = item.querySelector('.fill')
		fill.style.width = `${ratio * 78.5}%`
		fill.style.opacity = 0.38 + 0.62 * ratio

		return item
	}))
}

function renderHeatmap(keyboardElement, errors) {
	const keys = [...keyboardElement.querySelectorAll('.key:not(.small)')]
		.filter(keyElement => keyElement.textContent)

	const rates = keys.map(keyElement => errors[keyElement.textContent.toLowerCase()] ?? 0)
	const lowest = Math.min(...rates)
	const range = Math.max(...rates) - lowest || 1

	keys.forEach((keyElement, index) => {
		const share = (rates[index] - lowest) / range
		const heat = HEAT_MIN + (HEAT_MAX - HEAT_MIN) * share

		keyElement.style.setProperty('--heat', `${heat}%`)
		keyElement.classList.add('heat')
		keyElement.classList.toggle('hot', heat > HOT_THRESHOLD)
		keyElement.title = `${rates[index].toFixed(1)}% in error`
	})
}

function createSlip({ meant, struck, count }) {
	const item = document.createElement('li')
	item.innerHTML = `
		<span>meant <span class="meant"></span>, struck <strong></strong></span>
		<img class="leader" src="/assets/stats/leader-line.svg" width="80" height="1" alt="">
		<span class="count"></span>
	`
	item.querySelector('.meant').textContent = meant
	item.querySelector('strong').textContent = struck
	item.querySelector('.count').textContent = `${count}×`

	return item
}
