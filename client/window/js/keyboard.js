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

const PRESS_DURATION = 150

function resolve(char) {
	if (shifted[char]) return { key: shifted[char], shift: true }
	if (char !== char.toLowerCase()) return { key: char.toLowerCase(), shift: true }
	return { key: char, shift: false }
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

		const { key, shift } = resolve(char)
		for (const keyElement of getKeys(key)) keyElement.classList.add('next')
		if (shift) {
			for (const keyElement of getKeys('shift')) keyElement.classList.add('next')
		}
	}

	function press(char, correct) {
		const { key } = resolve(char)

		for (const keyElement of getKeys(key)) {
			clearTimeout(pressTimers.get(keyElement))
			keyElement.classList.toggle('pressed', correct)
			keyElement.classList.toggle('missed', !correct)

			pressTimers.set(keyElement, setTimeout(() => {
				keyElement.classList.remove('pressed', 'missed')
			}, PRESS_DURATION))
		}
	}

	return { setNext, press }
}
