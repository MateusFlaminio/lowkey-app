import { createKeyboard } from '../keyboard.js'
import { formatTime } from '../format.js'
import { showReport } from '../report.js'
import { getPreferences } from '../preferences.js'
import { playClack, playBell } from '../sounds.js'

// /exercise?drill[&language=<en|pt>] drills the user's weakest keys,
// /exercise?pack=<id>&mode=<text|words> uses a pack, /exercise?level=<n> a level (level 1 by default)
function getSource() {
	const params = new URLSearchParams(location.search)
	const pack = params.get('pack')

	if (params.has('drill')) {
		return { drill: true, language: params.get('language') }
	}

	if (pack) {
		return { pack, mode: params.get('mode') ?? 'text' }
	}

	return { level: Number(params.get('level') ?? '1') }
}

function fetchText(source) {
	if (source.drill) {
		return api.getDrill(source.language)
	}

	return source.pack
		? api.getText(source.pack, source.mode)
		: api.getLevelText(source.level)
}

function toKey(char) {
	const lower = char.toLowerCase()
	return [...lower].length === 1 ? lower : char
}

function isLetter(char) {
	return /\p{L}/u.test(char)
}

export function setup(container, navigate) {
	const textElement = container.querySelector('.typing-text')
	const hintElement = container.querySelector('.typing-hint')
	const wpmElement = container.querySelector('.wpm')
	const accuracyElement = container.querySelector('.accuracy')
	const timeElement = container.querySelector('.time')
	const restartButton = container.querySelector('.restart')
	const inputElement = container.querySelector('.typing-input')
	const reportDialog = container.querySelector('.report')
	const preferences = getPreferences()
	const keyboard = createKeyboard(container.querySelector('.keyboard'), { hints: preferences.hints })

	const source = getSource()
	let state
	let timer = null

	async function reset() {
		clearInterval(timer)
		timer = null
		state = null

		textElement.replaceChildren()
		hintElement.textContent = 'Loading text...'

		const { status, data } = await fetchText(source)

		if (status === 401) {
			localStorage.removeItem('token')
			return navigate('/login')
		}

		if (!textElement.isConnected) return

		if (status !== 200) {
			hintElement.textContent = data.error
			return
		}

		state = {
			text: data.content,
			timeLimitMs: data.timeLimit ? data.timeLimit * 1000 : null,
			typed: '',
			keystrokes: 0,
			mistakes: 0,
			missed: new Map(),
			keyStats: { keys: new Map(), pairs: new Map(), slips: new Map() },
			lastKeyTime: null,
			startTime: null,
			endTime: null
		}

		textElement.replaceChildren(...[...state.text].map(char => {
			const span = document.createElement('span')
			span.textContent = char
			return span
		}))
		textElement.classList.toggle('timed', state.timeLimitMs !== null)
		textElement.scrollTop = 0

		hintElement.textContent = data.targets
			? `Drilling ${data.targets.join(', ')}. Start typing to begin.`
			: state.timeLimitMs
			? `Timed test: type as much as you can in ${formatTime(state.timeLimitMs)}. Start typing to begin.`
			: 'Start typing to begin.'
		updateText()
		updateStats()
		inputElement.value = ''
		focusInput()
	}

	function handleKeydown(event) {
		if (!textElement.isConnected) {
			document.removeEventListener('keydown', handleKeydown)
			clearInterval(timer)
			return
		}

		if (event.ctrlKey || event.metaKey || event.altKey) return
		if (reportDialog.open) return

		// brings typing back to the field after a click somewhere else took the focus
		if (event.key.length === 1 || event.key === 'Dead') focusInput()
	}

	function focusInput() {
		inputElement.focus({ preventScroll: true })
	}

	function handleInput(event) {
		// an accent still waiting for its letter is not typed yet
		if (event.isComposing) return

		for (const char of inputElement.value) typeChar(char)
		inputElement.value = ''
	}

	function typeChar(char) {
		if (!state || state.endTime) return

		if (state.startTime && isTimeUp()) return finish()

		if (!state.startTime) {
			state.startTime = Date.now()
			hintElement.textContent = ''
			timer = setInterval(() => {
				if (!textElement.isConnected) return clearInterval(timer)
				if (isTimeUp()) return finish()
				updateStats()
			}, 100)
		}

		const expected = state.text[state.typed.length]
		state.keystrokes++
		if (char !== expected) {
			state.mistakes++
			state.missed.set(expected, (state.missed.get(expected) ?? 0) + 1)
		}
		recordKeystroke(expected, char)
		keyboard.press(char, char === expected)
		if (preferences.clack) playClack()

		const lineTop = textElement.children[state.typed.length]?.offsetTop
		state.typed += char
		updateText()

		const nextLineTop = textElement.children[state.typed.length]?.offsetTop
		if (preferences.bell && nextLineTop > lineTop) playBell()

		if (state.typed.length === state.text.length) finish()
	}

	function recordKeystroke(expected, char) {
		const now = Date.now()
		const elapsedMs = now - (state.lastKeyTime ?? state.startTime)
		const hit = char === expected
		const previous = state.text[state.typed.length - 1]
		const { keys, pairs, slips } = state.keyStats

		state.lastKeyTime = now
		score(keys, toKey(expected), hit, elapsedMs)

		if (previous && isLetter(previous) && isLetter(expected)) {
			score(pairs, toKey(previous) + toKey(expected), hit, elapsedMs)
		}

		if (!hit) {
			const slip = JSON.stringify([expected, char])
			slips.set(slip, (slips.get(slip) ?? 0) + 1)
		}
	}

	function score(stats, key, hit, elapsedMs) {
		const entry = stats.get(key) ?? { key, hits: 0, misses: 0, totalMs: 0 }

		if (hit) {
			entry.hits++
			entry.totalMs += elapsedMs
		}
		else {
			entry.misses++
		}

		stats.set(key, entry)
	}

	function isTimeUp() {
		return state.timeLimitMs !== null && Date.now() - state.startTime >= state.timeLimitMs
	}

	async function finish() {
		if (state.endTime) return

		state.endTime = state.timeLimitMs
			? Math.min(Date.now(), state.startTime + state.timeLimitMs)
			: Date.now()
		clearInterval(timer)
		timer = null
		updateStats()
		hintElement.textContent = isTimeUp() ? 'Time is up! Saving result...' : 'Saving result...'

		const finished = state

		// drills are practice only, the server has no source to save them under
		if (source.drill) {
			hintElement.textContent = 'Drill complete! Press Restart for a new one.'
			return
		}

		const { status, data } = await api.saveResult({
			...source,
			durationMs: finished.endTime - finished.startTime,
			keystrokes: finished.keystrokes,
			mistakes: finished.mistakes,
			correctChars: countCorrect(),
			keyStats: {
				keys: [...finished.keyStats.keys.values()],
				pairs: [...finished.keyStats.pairs.values()],
				slips: [...finished.keyStats.slips].map(([slip, count]) => {
					const [key, struck] = JSON.parse(slip)
					return { key, struck, count }
				})
			}
		})

		// the user may have restarted or left while the result was saving
		if (state !== finished || !textElement.isConnected) return

		if (status === 401) {
			localStorage.removeItem('token')
			return navigate('/login')
		}

		if (status !== 201) {
			hintElement.textContent = `Could not save result: ${data.error}`
			return
		}

		if (source.level) {
			hintElement.textContent = `Level ${source.level} complete! Result saved.`
			showReport(reportDialog, data, finished.missed, reset)
			return
		}

		const link = document.createElement('a')
		link.href = `/results/${data._id}`
		link.textContent = 'View result'
		hintElement.replaceChildren('Done! Result saved. Press Restart to try another text. ', link)
	}

	function countCorrect() {
		let correctChars = 0
		for (let i = 0; i < state.typed.length; i++) {
			if (state.typed[i] === state.text[i]) correctChars++
		}
		return correctChars
	}

	function updateText() {
		const spans = textElement.children

		for (let i = 0; i < spans.length; i++) {
			const span = spans[i]
			const typedChar = state.typed[i]

			span.classList.toggle('correct', typedChar !== undefined && typedChar === state.text[i])
			span.classList.toggle('incorrect', typedChar !== undefined && typedChar !== state.text[i])
			span.classList.toggle('current', i === state.typed.length)
		}

		keyboard.setNext(state.text[state.typed.length])
		if (state.timeLimitMs) scrollToCurrent()
	}

	function scrollToCurrent() {
		const current = textElement.children[state.typed.length] ?? textElement.lastElementChild
		if (!current) return

		const lineHeight = parseFloat(getComputedStyle(textElement).lineHeight)
		textElement.scrollTop = Math.max(0, current.offsetTop - lineHeight)
	}

	function updateStats() {
		if (!state.startTime) {
			wpmElement.textContent = '0'
			accuracyElement.textContent = '100%'
			timeElement.textContent = formatTime(state.timeLimitMs ?? 0)
			return
		}

		const elapsedMs = Math.min(
			(state.endTime ?? Date.now()) - state.startTime,
			state.timeLimitMs ?? Infinity
		)
		const minutes = elapsedMs / 60000

		// standard WPM: a "word" is 5 characters, only correct characters count
		const correctChars = countCorrect()
		const wpm = minutes > 0 ? Math.round(correctChars / 5 / minutes) : 0
		const accuracy = state.keystrokes > 0
			? Math.round((state.keystrokes - state.mistakes) / state.keystrokes * 100)
			: 100

		wpmElement.textContent = wpm
		accuracyElement.textContent = `${accuracy}%`
		timeElement.textContent = state.timeLimitMs
			? formatTime(Math.ceil((state.timeLimitMs - elapsedMs) / 1000) * 1000)
			: formatTime(elapsedMs)
		timeElement.classList.toggle('running-out', state.timeLimitMs !== null && state.timeLimitMs - elapsedMs <= 10000)
	}

	restartButton.addEventListener('click', () => {
		restartButton.blur()
		reset()
	})

	inputElement.addEventListener('input', handleInput)
	inputElement.addEventListener('compositionend', handleInput)
	inputElement.addEventListener('paste', event => event.preventDefault())
	document.addEventListener('keydown', handleKeydown)
	reset()
}
