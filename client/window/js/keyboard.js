const rows = [
	[['`', '`'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6'], ['7', '7'], ['8', '8'], ['9', '9'], ['0', '0'], ['-', '-'], ['=', '='], ['delete', 'backspace', 108]],
	[['tab', 'tab', 79], ['Q', 'q'], ['W', 'w'], ['E', 'e'], ['R', 'r'], ['T', 't'], ['Y', 'y'], ['U', 'u'], ['I', 'i'], ['O', 'o'], ['P', 'p'], ['[', '['], [']', ']'], ['\\', '\\', 79]],
	[['lock', 'capslock', 93.5], ['A', 'a'], ['S', 's'], ['D', 'd'], ['F', 'f'], ['G', 'g'], ['H', 'h'], ['J', 'j'], ['K', 'k'], ['L', 'l'], [';', ';'], ["'", "'"], ['return', 'enter', 122.5]],
	[['shift', 'shift', 122.5], ['Z', 'z'], ['X', 'x'], ['C', 'c'], ['V', 'v'], ['B', 'b'], ['N', 'n'], ['M', 'm'], [',', ','], ['.', '.'], ['/', '/'], ['shift', 'shift', 151.5]],
	[['fn', 'fn'], ['ctrl', 'control', 64.5], ['opt', 'alt', 64.5], ['cmd', 'meta', 79], ['', ' ', 311], ['cmd', 'meta', 79], ['opt', 'alt', 64.5], ['ctrl', 'control', 93.5]]
]

// _ under, like real keyboard
const homeKeys = ['f', 'j']

// characters typed with shift, mapped to the key that types them
const shifted = {
	'~': '`', '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0',
	'_': '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/'
}

// accented letters are typed with a dead key first (US international layout), then the letter
const deadKeys = {
	'\u0301': { key: "'", shift: false }, // acute: á é í ó ú
	'\u0300': { key: '`', shift: false }, // grave: à
	'\u0303': { key: '`', shift: true }, // tilde: ã õ
	'\u0302': { key: '6', shift: true }, // circumflex: â ê ô
	'\u0327': { key: "'", shift: false } // cedilla: ç
}

const PRESS_DURATION = 150

// the keys needed to type a character, in order, and whether shift is held
function resolve(char) {
	if (shifted[char]) return { keys: [shifted[char]], shift: true }

	const [letter, accent] = char.normalize('NFD')
	const keys = [letter.toLowerCase()]
	let shift = letter !== letter.toLowerCase()

	if (deadKeys[accent]) {
		keys.unshift(deadKeys[accent].key)
		shift ||= deadKeys[accent].shift
	}

	return { keys, shift }
}

export function createKeyboard(element) {
	const keys = new Map()
	const pressTimers = new Map()

	element.replaceChildren(...rows.map(row => {
		const rowElement = document.createElement('div')
		rowElement.className = 'keyboard-row'

		for (const [label, key, width] of row) {
			const keyElement = document.createElement('div')
			keyElement.className = 'key'
			keyElement.textContent = label

			if (label.length > 1) keyElement.classList.add('small')
			if (width) keyElement.style.width = `${width}px`
			if (homeKeys.includes(key)) keyElement.classList.add('home')

			if (!keys.has(key)) keys.set(key, [])
			keys.get(key).push(keyElement)
			rowElement.append(keyElement)
		}

		return rowElement
	}))

	function getKeys(key) {
		return keys.get(key) ?? []
	}

	function setNext(char) {
		for (const keyElement of element.querySelectorAll('.key.next')) {
			keyElement.classList.remove('next')
		}

		if (char === undefined) return

		const { keys, shift } = resolve(char)
		if (shift) keys.push('shift')

		for (const key of keys) {
			for (const keyElement of getKeys(key)) keyElement.classList.add('next')
		}
	}

	function press(char, correct) {
		const { keys } = resolve(char)

		for (const key of keys) {
			for (const keyElement of getKeys(key)) {
				clearTimeout(pressTimers.get(keyElement))
				keyElement.classList.toggle('pressed', correct)
				keyElement.classList.toggle('missed', !correct)

				pressTimers.set(keyElement, setTimeout(() => {
					keyElement.classList.remove('pressed', 'missed')
				}, PRESS_DURATION))
			}
		}
	}

	return { setNext, press }
}
