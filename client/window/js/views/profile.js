// name, handle and typing stats come from the server, the rest is hardcoded until its endpoints exist
const profile = {
	email: 'gui@student.uc.pt',
	streakDays: 5,
	keyboardLayout: 'QWERTY',
	preferences: [
		{ id: 'clack', label: 'Typewriter clack sounds', on: true },
		{ id: 'bell', label: 'Bell at the end of a line', on: true },
		{ id: 'hints', label: 'Finger hints above the keys', on: true }
	],
	missedKeys: [
		{ key: ';', rate: 14 },
		{ key: "'", rate: 12 },
		{ key: 'P', rate: 9 }
	],
	stars: 17,
	maxStars: 45
}

const packs = [
	{ id: 1, name: 'The Classics', phrases: 120 },
	{ id: 2, name: 'Pangrams & Proverbs', phrases: 80 },
	{ id: 3, name: 'Code & Commands', phrases: 90 },
	{ id: 4, name: 'Português', phrases: 100 },
	{ id: 5, name: 'Headlines', phrases: 60 },
	{ id: 6, name: 'Numbers & Data', phrases: 70 },
	{ id: 7, name: 'Song Lyrics', phrases: 50 },
	{ id: 8, name: 'Famous Speeches', phrases: 40 },
	{ id: 9, name: 'Science Facts', phrases: 75 },
	{ id: 10, name: 'Movie Quotes', phrases: 65 },
	{ id: 11, name: 'Recipes', phrases: 45 },
	{ id: 12, name: 'Poetry', phrases: 55 },
	{ id: 13, name: 'Legal Fine Print', phrases: 30 },
	{ id: 14, name: 'Tongue Twisters', phrases: 35 }
]

const PACKS_PER_PAGE = 6
const LAYOUTS = ['QWERTY', 'AZERTY', 'QWERTZ', 'Dvorak']

export async function setup(container, navigate) {
	const $ = selector => container.querySelector(selector)

	$('.streak span').textContent = `${profile.streakDays}-day streak`
	$('.email').textContent = profile.email

	$('.logout').addEventListener('click', () => logout(navigate))

	renderLayout($('.layout'))
	renderPreferences($('.toggles'))
	renderMissedKeys($('.missed-keys'))

	$('.stars').textContent = `${profile.stars} / ${profile.maxStars} ★`

	$('.pack-count').textContent = `${packs.length} packs`
	renderPacks(container, navigate, 1)

	const [me, summary] = await Promise.all([api.getMe(), api.getSummary()])

	if (me.status === 401 || summary.status === 401) {
		localStorage.removeItem('token')
		return navigate('/login')
	}

	if (me.status !== 200) {
		$('.name').textContent = me.data.error
		return
	}

	$('.name').textContent = me.data.name
	$('.handle').textContent = `@${me.data.username} · since ${memberSince(me.data._id)}`

	if (summary.status === 200) {
		renderSummary($, summary.data)
	}
}

// a MongoDB id starts with its creation time in seconds, as 8 hex digits
function memberSince(id) {
	const created = new Date(parseInt(id.slice(0, 8), 16) * 1000)

	return created.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
}

function renderSummary($, { tests, avgWpm, bestWpm, accuracy, durationMs }) {
	$('.avg-wpm').textContent = tests > 0 ? avgWpm : '–'
	$('.best-wpm').textContent = tests > 0 ? bestWpm : '–'
	$('.accuracy').textContent = tests > 0 ? `${accuracy}%` : '–'

	const totalMinutes = Math.floor(durationMs / 60000)
	const minutes = String(totalMinutes % 60).padStart(2, '0')
	$('.time-at-desk').textContent = `${Math.floor(totalMinutes / 60)}h ${minutes}`
}

function renderLayout(button) {
	button.textContent = profile.keyboardLayout
	button.addEventListener('click', () => {
		const next = (LAYOUTS.indexOf(profile.keyboardLayout) + 1) % LAYOUTS.length
		profile.keyboardLayout = LAYOUTS[next]
		button.textContent = profile.keyboardLayout
	})
}

function renderPreferences(list) {
	list.replaceChildren(...profile.preferences.map(preference => {
		const item = document.createElement('li')
		const label = document.createElement('label')
		const checkbox = document.createElement('input')

		checkbox.type = 'checkbox'
		checkbox.checked = preference.on
		checkbox.addEventListener('change', () => {
			preference.on = checkbox.checked
		})

		label.append(checkbox, preference.label)
		item.append(label)
		return item
	}))
}

function renderMissedKeys(list) {
	list.replaceChildren(...profile.missedKeys.map(({ key, rate }) => {
		const item = document.createElement('li')
		const keyCap = document.createElement('span')
		const percent = document.createElement('span')

		keyCap.className = 'key mini'
		keyCap.textContent = key
		percent.className = 'caps'
		percent.textContent = `${rate}%`

		item.append(keyCap, percent)
		return item
	}))
}

function renderPacks(container, navigate, page) {
	const pageCount = Math.ceil(packs.length / PACKS_PER_PAGE)
	const start = (page - 1) * PACKS_PER_PAGE
	const visible = packs.slice(start, start + PACKS_PER_PAGE)

	container.querySelector('.pack-grid').replaceChildren(...visible.map(pack => {
		const item = document.createElement('li')
		item.className = 'pack'
		item.innerHTML = `
			<img class="flap" src="/assets/profile/envelope-flap.svg" width="203" height="39" alt="">
			<span class="seal" aria-hidden="true">✓</span>
			<h3></h3>
			<footer>
				<span class="phrases"></span>
				<button type="button" class="play">Play</button>
			</footer>
		`
		item.querySelector('h3').textContent = pack.name
		item.querySelector('.phrases').textContent = `${pack.phrases} phrases`
		item.querySelector('.play').addEventListener('click', () => navigate(`/exercise?pack=${pack.id}`))
		return item
	}))

	const end = Math.min(start + PACKS_PER_PAGE, packs.length)
	container.querySelector('.page-info').textContent = `${start + 1}–${end} of ${packs.length}`

	const goTo = target => renderPacks(container, navigate, target)
	const pageButton = (label, target, { current = false, ariaLabel } = {}) => {
		const button = document.createElement('button')
		button.type = 'button'
		button.textContent = label
		if (ariaLabel) button.ariaLabel = ariaLabel
		if (current) button.ariaCurrent = 'page'
		button.disabled = target < 1 || target > pageCount
		button.addEventListener('click', () => goTo(target))
		return button
	}

	const buttons = [pageButton('←', page - 1, { ariaLabel: 'Previous page' })]
	for (let number = 1; number <= pageCount; number++) {
		buttons.push(pageButton(number, number, { current: number === page }))
	}
	buttons.push(pageButton('→', page + 1, { ariaLabel: 'Next page' }))

	container.querySelector('.pages').replaceChildren(...buttons)
}

async function logout(navigate) {
	await api.logout()
	localStorage.removeItem('token')
	navigate('/login')
}
