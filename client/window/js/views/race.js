import { createKeyboard } from '../keyboard.js'
import { replay } from '../animations.js'
import { getPreferences } from '../preferences.js'
import { playClack, playBell } from '../sounds.js'
import { createRun, recordKeystroke, getWpm, toResult } from '../typing.js'

const KEY_NAMES = { ' ': 'space' }

// /race/<id> races a recorded run, /race?level=<n> and /race?pack=<id> pick one first
export async function setup(container, navigate) {
	const race = createRace(container, navigate)
	const ghost = await loadGhost(race)

	if (!ghost) return

	race.ghost = ghost
	showGhost(race)
	addListeners(race)
	restart(race)
}

function createRace(container, navigate) {
	const $ = selector => container.querySelector(selector)
	const preferences = getPreferences()

	return {
		navigate,
		preferences,
		keyboard: createKeyboard($('.keyboard'), { hints: preferences.hints }),
		elements: {
			title: $('.race-title h1'),
			picker: $('.ghost-picker'),
			select: $('.ghost-picker select'),
			wpm: $('.race-wpm'),
			ghostWpm: $('.ghost-wpm'),
			gap: $('.race-gap'),
			pause: $('.race-pause'),
			input: $('.typing-input'),
			sheet: $('.sheet'),
			ding: $('.ding'),
			scale: $('.race-scale'),
			ghostLabel: $('.ghost-marker .marker-label'),
			youLabel: $('.you-marker .marker-label'),
			leadNote: $('.lead-note'),
			typos: $('.race-typos'),
			text: $('.race-text'),
			hint: $('.typing-hint'),
			actions: $('.race-actions'),
			again: $('.race-again'),
			result: $('.race-result'),
			tag: $('.race-tag')
		},
		ghost: null,
		run: null,
		pausedAt: null,
		frame: null
	}
}

async function loadGhost(race) {
	const { hint } = race.elements
	const query = new URLSearchParams(location.search)
	let id = location.pathname.split('/')[2]

	if (!id) {
		const found = await api.findRace(Object.fromEntries(query))

		if (!hint.isConnected || handleLogout(race, found.status)) return

		if (found.status !== 200) {
			showError(race, found.data.error, query)
			return
		}

		id = found.data._id
		history.replaceState(null, '', `/race/${id}`)
	}

	const { status, data } = await api.getRace(id)

	if (!hint.isConnected || handleLogout(race, status)) return

	if (status !== 200) {
		showError(race, data.error, query)
		return
	}

	return data
}

function handleLogout({ navigate }, status) {
	if (status !== 401) return false

	localStorage.removeItem('token')
	navigate('/login')
	return true
}

// with no run to race yet, offers to type the text once
function showError({ elements }, message, query) {
	elements.hint.textContent = message

	if (!query.has('level') && !query.has('pack')) return

	const link = document.createElement('a')
	link.href = `/exercise?${query}`
	link.textContent = 'Type it once first'
	elements.hint.append('. ', link)
}

function showGhost(race) {
	const { ghost, elements } = race
	const name = ghost.source === 'level' ? `Level ${ghost.level}` : ghost.name

	elements.title.textContent = `Ghost race · ${name}`
	elements.ghostWpm.textContent = ghost.wpm
	elements.ghostLabel.textContent = `ghost ${ghost.wpm}`

	elements.select.replaceChildren(...ghost.rivals.map(rival => {
		const selected = rival._id === ghost._id
		return new Option(describeRival(rival), rival._id, selected, selected)
	}))
	elements.picker.hidden = false

	elements.text.replaceChildren(...[...ghost.content].map(char => {
		const span = document.createElement('span')
		span.textContent = char
		return span
	}))
}

function describeRival({ writer, you, best, wpm, createdAt }) {
	const date = new Date(createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
	const whose = you ? (best ? 'your best run' : 'your run') : writer

	return `${whose} · ${wpm} wpm · ${date}`
}

function addListeners(race) {
	const { input, pause, again, select, text } = race.elements

	input.addEventListener('input', event => handleInput(race, event))
	input.addEventListener('compositionend', event => handleInput(race, event))
	input.addEventListener('paste', event => event.preventDefault())

	pause.addEventListener('click', () => togglePause(race))
	again.addEventListener('click', () => restart(race))
	select.addEventListener('change', () => race.navigate(`/race/${select.value}`))

	const handleKeydown = event => {
		if (!text.isConnected) return document.removeEventListener('keydown', handleKeydown)
		if (event.ctrlKey || event.metaKey || event.altKey || event.target === select) return

		// brings typing back to the field after a click somewhere else took the focus
		if (event.key.length === 1 || event.key === 'Dead') input.focus({ preventScroll: true })
	}

	document.addEventListener('keydown', handleKeydown)
}

function restart(race) {
	const { elements, ghost } = race

	cancelAnimationFrame(race.frame)
	race.run = createRun(ghost.content)
	race.pausedAt = null

	elements.hint.textContent = 'The ghost starts on your first key.'
	elements.actions.hidden = true
	elements.scale.classList.remove('running')
	setPauseButton(race, false)
	elements.pause.disabled = true
	update(race)

	elements.input.value = ''
	elements.input.focus({ preventScroll: true })
}

function handleInput(race, event) {
	const { input } = race.elements

	// an accent still waiting for its letter is not typed yet
	if (event.isComposing) return

	for (const char of input.value) typeChar(race, char)
	input.value = ''
}

function typeChar(race, char) {
	const { run, elements, keyboard, preferences } = race

	if (run.endTime || race.pausedAt) return

	if (!run.startTime) {
		run.startTime = Date.now()
		elements.hint.textContent = ''
		elements.pause.disabled = false
		elements.scale.classList.add('running')
		race.frame = requestAnimationFrame(() => tick(race))
	}

	const correct = char === run.text[run.typed.length]
	keyboard.press(char, correct)
	if (!correct) replay(elements.sheet, 'shake')
	if (preferences.clack) playClack()

	const lineTop = elements.text.children[run.typed.length]?.offsetTop
	recordKeystroke(run, char)
	update(race)

	const nextLineTop = elements.text.children[run.typed.length]?.offsetTop
	if (preferences.bell && nextLineTop > lineTop) {
		playBell()
		replay(elements.ding, 'ring')
	}

	if (run.typed.length === run.text.length) finish(race)
}

// keeps the ghost moving between keystrokes
function tick(race) {
	if (!race.elements.text.isConnected) return

	update(race)
	race.frame = requestAnimationFrame(() => tick(race))
}

function update(race) {
	const { run, ghost, elements, keyboard } = race
	const elapsedMs = run.startTime ? (run.endTime ?? race.pausedAt ?? Date.now()) - run.startTime : 0
	const ghostTyped = run.startTime ? countReached(ghost.replay, elapsedMs) : 0
	const you = run.typed.length
	const length = run.text.length

	elements.wpm.textContent = getWpm(run, elapsedMs)
	elements.youLabel.textContent = `you ${elements.wpm.textContent}`
	updateGap(race, elapsedMs)

	elements.scale.style.setProperty('--you', you / length)
	elements.scale.style.setProperty('--ghost', run.startTime ? ghostProgress(ghost.replay, elapsedMs) / length : 0)
	elements.leadNote.textContent = run.endTime ? '' : describeLead(ghostTyped - you)

	const typos = [...run.typed].filter((char, index) => char !== run.text[index]).length
	const ghostTypos = ghost.replay.slice(0, ghostTyped).filter(({ key }, index) => key !== run.text[index]).length
	elements.typos.textContent = `typos: ${typos}  ·  ghost: ${ghostTypos}`

	const spans = elements.text.children

	for (let i = 0; i < spans.length; i++) {
		const span = spans[i]

		span.classList.toggle('correct', i < you && run.typed[i] === run.text[i])
		span.classList.toggle('incorrect', i < you && run.typed[i] !== run.text[i])
		span.classList.toggle('current', i === you)
		span.classList.toggle('ghost', i > you && i < ghostTyped)
	}

	keyboard.setNext(run.text[you])
	scrollToCurrent(race)
	updateTag(race, ghostTyped > you)
}

function scrollToCurrent({ run, elements }) {
	const current = elements.text.children[run.typed.length] ?? elements.text.lastElementChild
	const lineHeight = parseFloat(getComputedStyle(elements.text).lineHeight)

	elements.text.scrollTop = Math.max(0, current.offsetTop - lineHeight)
}

// how many of the ghost's keys had been struck by then
function countReached(replay, elapsedMs) {
	const next = replay.findIndex(({ ms }) => ms > elapsedMs)

	return next === -1 ? replay.length : next
}

// like countReached, but moving smoothly from one key to the next
function ghostProgress(replay, elapsedMs) {
	const reached = countReached(replay, elapsedMs)

	if (reached === replay.length) return reached

	const from = replay[reached - 1]?.ms ?? 0

	return reached + (elapsedMs - from) / (replay[reached].ms - from)
}

// seconds ahead (+) or behind (-) the ghost at the letter you are on
function updateGap({ run, ghost, elements }, elapsedMs) {
	const last = run.typed.length - 1
	let gapMs = 0

	if (last >= 0) {
		gapMs = ghost.replay[last].ms - run.replay[last].ms

		// the gap keeps growing while the ghost is past a letter you have not struck
		const next = ghost.replay[last + 1]
		if (next && !run.endTime) gapMs = Math.min(gapMs, next.ms - elapsedMs)
	}

	const seconds = (Math.abs(gapMs) / 1000).toFixed(1)
	const sign = seconds === '0.0' ? '' : gapMs > 0 ? '+' : '−'

	elements.gap.textContent = `${sign}${seconds}s`
	elements.gap.classList.toggle('behind', sign === '−')
	elements.gap.classList.toggle('ahead', sign === '+')
}

function describeLead(letters) {
	if (letters === 0) return 'neck and neck'

	const count = `${Math.abs(letters)} ${Math.abs(letters) === 1 ? 'letter' : 'letters'}`

	return letters > 0 ? `ghost leads by ${count}` : `you lead by ${count}`
}

function updateTag({ run, elements }, behind) {
	const char = run.text[run.typed.length]

	elements.tag.hidden = char === undefined

	if (char === undefined) return

	const goal = run.text.endsWith('.') ? 'the full stop' : 'the end'
	const advice = behind ? `catch the ghost by ${goal}` : `stay ahead to ${goal}`

	elements.tag.querySelector('span').textContent = `Next: ${KEY_NAMES[char] ?? char} — ${advice}`
}

// pausing moves both clocks forward, so the time away does not count
function togglePause(race) {
	const { run, elements } = race

	if (race.pausedAt) {
		const awayMs = Date.now() - race.pausedAt
		run.startTime += awayMs
		run.lastKeyTime += awayMs
		race.pausedAt = null
		elements.hint.textContent = ''
		race.frame = requestAnimationFrame(() => tick(race))
		elements.input.focus({ preventScroll: true })
	}
	else {
		race.pausedAt = Date.now()
		cancelAnimationFrame(race.frame)
		elements.hint.textContent = 'Paused. Both of you are waiting.'
	}

	elements.scale.classList.toggle('running', !race.pausedAt)
	setPauseButton(race, race.pausedAt !== null)
}

function setPauseButton({ elements }, paused) {
	elements.pause.textContent = paused ? '▶' : 'II'
	elements.pause.ariaLabel = paused ? 'Resume' : 'Pause'
}

async function finish(race) {
	const { run, ghost, elements } = race

	run.endTime = Date.now()
	cancelAnimationFrame(race.frame)
	elements.scale.classList.remove('running')
	elements.pause.disabled = true
	update(race)
	elements.hint.textContent = 'Saving the race...'

	const source = ghost.source === 'level'
		? { level: ghost.level }
		: { pack: ghost.packId, mode: ghost.mode, text: run.text }

	const { status, data } = await api.saveResult({ ...source, ...toResult(run), ghostId: ghost._id })

	// the writer may have restarted or left while the race was saving
	if (race.run !== run || !elements.text.isConnected || handleLogout(race, status)) return

	elements.actions.hidden = false
	elements.result.hidden = status !== 201

	if (status !== 201) {
		elements.hint.textContent = `Could not save the race: ${data.error}`
		return
	}

	const { won, ghostWpm } = data.race

	elements.result.href = `/results/${data._id}`
	elements.hint.textContent = won
		? `You beat the ghost! ${data.wpm} wpm against ${ghostWpm}.`
		: `The ghost wins: ${ghostWpm} wpm against your ${data.wpm}.`
}
