import { openPackDialog } from '../pack-dialog.js'

// name, handle, typing stats and packs come from the server, the rest is hardcoded until its endpoints exist
const profile = {
	email: 'gui@student.uc.pt',
	streakDays: 5,
	keyboardLayout: 'QWERTY',
	preferences: [
		{ id: 'clack', label: 'Typewriter clack sounds', on: true },
		{ id: 'bell', label: 'Bell at the end of a line', on: true },
		{ id: 'hints', label: 'Finger hints above the keys', on: true }
	]
}

const MISSED_SHOWN = 3
const KEY_NAMES = { ' ': '␣' }
const PACKS_PER_PAGE = 6
const LAYOUTS = ['QWERTY', 'AZERTY', 'QWERTZ', 'Dvorak']

export async function setup(container, navigate) {
	const $ = selector => container.querySelector(selector)

	$('.streak span').textContent = `${profile.streakDays}-day streak`
	$('.email').textContent = profile.email

	$('.logout').addEventListener('click', () => logout(navigate))

	renderLayout($('.layout'))
	renderPreferences($('.toggles'))

	const [me, summary, keyStats] = await Promise.all([api.getMe(), api.getSummary(), api.getKeyStats(MISSED_SHOWN)])

	if ([me, summary, keyStats].some(({ status }) => status === 401)) {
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

	if (keyStats.status === 200) {
		renderMissedKeys($('.missed-keys'), keyStats.data.keys)
	}

	$('.new-pack').addEventListener('click', () => {
		openPackDialog({ navigate, onSaved: () => showPacks(container, navigate, me.data._id) })
	})

	await showPacks(container, navigate, me.data._id)
}

async function showPacks(container, navigate, userId) {
	const countElement = container.querySelector('.pack-count')
	const { status, data } = await api.listPacks()

	if (status === 401) {
		localStorage.removeItem('token')
		return navigate('/login')
	}

	if (status !== 200) {
		countElement.textContent = data.error
		return
	}

	const packs = data.filter(pack => pack.ownerId === userId)
	countElement.textContent = packs.length === 1 ? '1 pack' : `${packs.length} packs`

	const editPack = id => openPackDialog({ id, navigate, onSaved: () => showPacks(container, navigate, userId) })
	renderPacks(container, navigate, packs, 1, editPack)
}

// a MongoDB id starts with its creation time in seconds, as 8 hex digits
function memberSince(id) {
	const created = new Date(parseInt(id.slice(0, 8), 16) * 1000)

	return created.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })
}

function renderSummary($, { tests, avgWpm, bestWpm, accuracy, durationMs, stars, maxStars }) {
	$('.avg-wpm').textContent = tests > 0 ? avgWpm : '–'
	$('.best-wpm').textContent = tests > 0 ? bestWpm : '–'
	$('.accuracy').textContent = tests > 0 ? `${accuracy}%` : '–'

	const totalMinutes = Math.floor(durationMs / 60000)
	const minutes = String(totalMinutes % 60).padStart(2, '0')
	$('.time-at-desk').textContent = `${Math.floor(totalMinutes / 60)}h ${minutes}`
	$('.stars').textContent = `${stars} / ${maxStars} ★`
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

function renderMissedKeys(list, keys) {
	if (keys.length === 0) {
		const item = document.createElement('li')
		item.className = 'caps'
		item.textContent = 'Not enough tests yet'
		list.replaceChildren(item)
		return
	}

	list.replaceChildren(...keys.map(({ key, rate }) => {
		const item = document.createElement('li')
		const keyCap = document.createElement('span')
		const percent = document.createElement('span')

		keyCap.className = 'key mini'
		keyCap.textContent = KEY_NAMES[key] ?? key.toUpperCase()
		percent.className = 'caps'
		percent.textContent = `${Math.round(rate * 100)}%`

		item.append(keyCap, percent)
		return item
	}))
}

function renderPacks(container, navigate, packs, page, editPack) {
	if (packs.length === 0) return

	const pageCount = Math.ceil(packs.length / PACKS_PER_PAGE)
	const start = (page - 1) * PACKS_PER_PAGE
	const visible = packs.slice(start, start + PACKS_PER_PAGE)

	const items = visible.map(pack => createEnvelope(pack, navigate, editPack))
	container.querySelector('.pack-grid').replaceChildren(...items)

	const end = Math.min(start + PACKS_PER_PAGE, packs.length)
	container.querySelector('.page-info').textContent = `${start + 1}–${end} of ${packs.length}`

	const goTo = target => renderPacks(container, navigate, packs, target, editPack)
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

function createEnvelope(pack, navigate, editPack) {
	const item = document.createElement('li')
	item.className = 'pack'
	item.innerHTML = `
		<img class="flap" src="/assets/profile/envelope-flap.svg" width="203" height="39" alt="">
		<span class="seal" aria-hidden="true">✓</span>
		<h3></h3>
		<footer>
			<span class="phrases"></span>
			<button type="button" class="edit">Edit</button>
			<button type="button" class="play">Play</button>
		</footer>
	`
	item.querySelector('h3').textContent = pack.name
	item.querySelector('.phrases').textContent = pack.textCount === 1 ? '1 text' : `${pack.textCount} texts`
	item.querySelector('.edit').addEventListener('click', () => editPack(pack._id))
	item.querySelector('.play').addEventListener('click', () => navigate(`/exercise?${new URLSearchParams({ pack: pack._id })}`))
	return item
}

async function logout(navigate) {
	await api.logout()
	localStorage.removeItem('token')
	navigate('/login')
}
