import { createKeyboard } from '../keyboard.js'

// /exercise?pack=<id>&mode=<text|words> uses a pack, /exercise?level=<n> a level (level 1 by default)
async function fetchText() {
	const params = new URLSearchParams(location.search)
	const pack = params.get('pack')

	if (pack) {
		return api.getText(pack, params.get('mode') ?? 'text')
	}

	return api.getLevelText(params.get('level') ?? '1')
}

export function setup(container, navigate) {
	const textElement = container.querySelector('.typing-text')
	const hintElement = container.querySelector('.typing-hint')
	const wpmElement = container.querySelector('.wpm')
	const accuracyElement = container.querySelector('.accuracy')
	const timeElement = container.querySelector('.time')
	const restartButton = container.querySelector('.restart')
	const keyboard = createKeyboard(container.querySelector('.keyboard'))

	let state
	let timer = null

	async function reset() {
		clearInterval(timer)
		timer = null
		state = null

		textElement.replaceChildren()
		hintElement.textContent = 'Loading text...'

		const { status, data } = await fetchText()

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
			typed: '',
			keystrokes: 0,
			mistakes: 0,
			startTime: null,
			endTime: null
		}

		textElement.replaceChildren(...[...state.text].map(char => {
			const span = document.createElement('span')
			span.textContent = char
			return span
		}))

		hintElement.textContent = 'Start typing to begin.'
		updateText()
		updateStats()
	}

	function handleKeydown(event) {
		if (!textElement.isConnected) {
			document.removeEventListener('keydown', handleKeydown)
			clearInterval(timer)
			return
		}

		if (event.ctrlKey || event.metaKey || event.altKey) return
		if (!state || state.endTime) return

		if (event.key.length !== 1) return
		event.preventDefault()

		if (!state.startTime) {
			state.startTime = Date.now()
			hintElement.textContent = ''
			timer = setInterval(() => {
				if (!textElement.isConnected) return clearInterval(timer)
				updateStats()
			}, 250)
		}

		const expected = state.text[state.typed.length]
		state.keystrokes++
		if (event.key !== expected) state.mistakes++
		keyboard.press(event.key, event.key === expected)

		state.typed += event.key
		updateText()

		if (state.typed.length === state.text.length) finish()
	}

	function finish() {
		state.endTime = Date.now()
		clearInterval(timer)
		timer = null
		updateStats()
		hintElement.textContent = 'Done! Press Restart to try another text.'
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
	}

	function updateStats() {
		if (!state.startTime) {
			wpmElement.textContent = '0'
			accuracyElement.textContent = '100%'
			timeElement.textContent = '0s'
			return
		}

		const elapsedMs = (state.endTime ?? Date.now()) - state.startTime
		const minutes = elapsedMs / 60000

		// standard WPM: a "word" is 5 characters, only correct characters count
		let correctChars = 0
		for (let i = 0; i < state.typed.length; i++) {
			if (state.typed[i] === state.text[i]) correctChars++
		}

		const wpm = minutes > 0 ? Math.round(correctChars / 5 / minutes) : 0
		const accuracy = state.keystrokes > 0
			? Math.round((state.keystrokes - state.mistakes) / state.keystrokes * 100)
			: 100

		wpmElement.textContent = wpm
		accuracyElement.textContent = `${accuracy}%`
		timeElement.textContent = `${Math.floor(elapsedMs / 1000)}s`
	}

	restartButton.addEventListener('click', () => {
		restartButton.blur()
		reset()
	})

	document.addEventListener('keydown', handleKeydown)
	reset()
}
