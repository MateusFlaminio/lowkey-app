import { createKeyboard, describeFinger } from '../keyboard.js'
import { replay } from '../animations.js'
import { formatTime, NUMERALS } from '../format.js'
import { showReport } from '../report.js'
import { getPreferences } from '../preferences.js'
import { playClack, playBell } from '../sounds.js'
import { createRun, recordKeystroke, getWpm, toResult } from '../typing.js'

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

const KEY_NAMES = { ' ': 'space' }

export function setup(container, navigate) {
	const textElement = container.querySelector('.typing-text')
	const hintElement = container.querySelector('.typing-hint')
	const wpmElement = container.querySelector('.wpm')
	const accuracyElement = container.querySelector('.accuracy')
	const timeElement = container.querySelector('.time')
	const restartButton = container.querySelector('.restart')
	const pauseButton = container.querySelector('.pause')
	const goalsElement = container.querySelector('.star-goals')
	const typosElement = container.querySelector('.typos-note')
	const tagElement = container.querySelector('.key-tag')
	const inputElement = container.querySelector('.typing-input')
	const reportDialog = container.querySelector('.report')
	const sheetElement = container.querySelector('.sheet')
	const dingElement = container.querySelector('.ding')
	const preferences = getPreferences()
	const keyboard = createKeyboard(container.querySelector('.keyboard'))

	const source = getSource()
	const languagePicker = container.querySelector('.drill-language')
	const languageSelect = languagePicker.querySelector('select')
	let state
	let timer = null
	let goals = []
	let pausedAt = null

	async function reset() {
		clearInterval(timer)
		timer = null
		state = null
		goals = []
		pausedAt = null
		setPauseButton()
		pauseButton.disabled = true
		tagElement.hidden = true
		typosElement.textContent = ''
		goalsElement.replaceChildren()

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

		state = createRun(data.content, data.timeLimit ? data.timeLimit * 1000 : null)

		textElement.replaceChildren(...[...state.text].map(char => {
			const span = document.createElement('span')
			span.textContent = char
			return span
		}))
		textElement.classList.toggle('timed', state.timeLimitMs !== null)
		textElement.scrollTop = 0
		showTitle(data.name)
		showGoals(data.goals ?? [])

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

	function showTitle(name) {
		const title = container.querySelector('.run-title h1')

		if (source.drill) {
			title.textContent = 'Drill'
		}
		else if (source.pack) {
			title.textContent = source.mode === 'words' ? 'Random words' : 'Practice'
		}
		else {
			const chapter = `Chapter ${NUMERALS[source.level - 1] ?? source.level}`
			title.textContent = name ? `${chapter} · ${name}` : chapter
		}
	}

	// the n-th goal is worth a star, drawn as n of them
	function showGoals(levelGoals) {
		goals = levelGoals
		goalsElement.replaceChildren(...goals.map(({ stat, min }, index) => {
			const item = document.createElement('li')

			for (let star = 0; star <= index; star++) {
				const image = document.createElement('img')
				image.width = 13
				image.height = 13
				image.alt = ''
				item.append(image)
			}

			item.append(stat === 'accuracy' ? `${min}% accuracy` : `${min} wpm`)
			return item
		}))
	}

	function updateGoals(values) {
		goals.forEach(({ stat, min }, index) => {
			const item = goalsElement.children[index]
			const met = state.startTime !== null && values[stat] >= min

			item.classList.toggle('met', met)
			for (const image of item.querySelectorAll('img')) {
				image.src = `/assets/chapters/star-${met ? 'earned' : 'empty'}-small.svg`
			}
		})
	}

	function updateTag() {
		const char = state.text[state.typed.length]

		tagElement.hidden = !preferences.hints || char === undefined
		if (tagElement.hidden) return

		const finger = describeFinger(char)
		const name = KEY_NAMES[char] ?? char
		tagElement.querySelector('span').textContent = finger ? `Next: ${name} — ${finger}` : `Next: ${name}`
	}

	// pausing moves the clock forward, so the time away does not count
	function togglePause() {
		if (pausedAt) {
			const awayMs = Date.now() - pausedAt
			state.startTime += awayMs
			state.lastKeyTime += awayMs
			pausedAt = null
			hintElement.textContent = ''
			startTimer()
			focusInput()
		}
		else {
			pausedAt = Date.now()
			clearInterval(timer)
			hintElement.textContent = 'Paused.'
		}

		setPauseButton()
	}

	function setPauseButton() {
		pauseButton.textContent = pausedAt ? '▶' : 'II'
		pauseButton.ariaLabel = pausedAt ? 'Resume' : 'Pause'
	}

	function startTimer() {
		timer = setInterval(() => {
			if (!textElement.isConnected) return clearInterval(timer)
			if (isTimeUp()) return finish()
			updateStats()
		}, 100)
	}

	function handleKeydown(event) {
		if (!textElement.isConnected) {
			document.removeEventListener('keydown', handleKeydown)
			clearInterval(timer)
			return
		}

		if (event.ctrlKey || event.metaKey || event.altKey || languagePicker.contains(event.target)) return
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
		if (!state || state.endTime || pausedAt) return

		if (state.startTime && isTimeUp()) return finish()

		if (!state.startTime) {
			state.startTime = Date.now()
			hintElement.textContent = ''
			pauseButton.disabled = false
			startTimer()
		}

		const correct = char === state.text[state.typed.length]
		keyboard.press(char, correct)
		if (!correct) replay(sheetElement, 'shake')
		if (preferences.clack) playClack()

		const lineTop = textElement.children[state.typed.length]?.offsetTop
		recordKeystroke(state, char)
		updateText()
		updateStats()

		const nextLineTop = textElement.children[state.typed.length]?.offsetTop
		if (preferences.bell && nextLineTop > lineTop) {
			playBell()
			replay(dingElement, 'ring')
		}

		if (state.typed.length === state.text.length) finish()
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
		pauseButton.disabled = true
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
			...(source.pack && { text: finished.text }),
			...toResult(finished)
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
			hintElement.textContent = data.stars > 0
				? `Level ${source.level} complete! Result saved.`
				: `Level ${source.level} failed. Earn a star to open the next one.`
			showReport(reportDialog, data, finished.missed, reset)
			return
		}

		const link = document.createElement('a')
		link.href = `/results/${data._id}`
		link.textContent = 'View result'
		hintElement.replaceChildren('Done! Result saved. Press Restart to try another text. ', link)

		if (data.raceable) {
			const raceLink = document.createElement('a')
			raceLink.href = `/race/${data._id}`
			raceLink.textContent = 'Race this run'
			hintElement.append(' · ', raceLink)
		}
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
		updateTag()
		typosElement.textContent = `typos: ${state.mistakes}`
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
			updateGoals()
			return
		}

		const elapsedMs = Math.min(
			(state.endTime ?? pausedAt ?? Date.now()) - state.startTime,
			state.timeLimitMs ?? Infinity
		)
		const wpm = getWpm(state, elapsedMs)
		const accuracy = state.keystrokes > 0
			? Math.round((state.keystrokes - state.mistakes) / state.keystrokes * 100)
			: 100

		wpmElement.textContent = wpm
		accuracyElement.textContent = `${accuracy}%`
		timeElement.textContent = state.timeLimitMs
			? formatTime(Math.ceil((state.timeLimitMs - elapsedMs) / 1000) * 1000)
			: formatTime(elapsedMs)
		timeElement.classList.toggle('running-out', state.timeLimitMs !== null && state.timeLimitMs - elapsedMs <= 10000)
		updateGoals({ wpm, accuracy })
	}

	function changeLanguage() {
		const language = languageSelect.value
		navigate(language ? `/exercise?drill&language=${language}` : '/exercise?drill')
	}

	if (source.pack) {
		const back = container.querySelector('.run-back')
		back.href = '/packs'
		back.textContent = '← Packs'
	}

	pauseButton.addEventListener('click', () => {
		pauseButton.blur()
		togglePause()
	})

	languagePicker.hidden = !source.drill
	languageSelect.value = source.language ?? ''
	languageSelect.addEventListener('change', changeLanguage)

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
