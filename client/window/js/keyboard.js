import { replay } from './animations.js'

const rows = [
	[['`', '`'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6'], ['7', '7'], ['8', '8'], ['9', '9'], ['0', '0'], ['-', '-'], ['=', '='], ['delete', 'backspace', 108]],
	[['tab', 'tab', 79], ['Q', 'q'], ['W', 'w'], ['E', 'e'], ['R', 'r'], ['T', 't'], ['Y', 'y'], ['U', 'u'], ['I', 'i'], ['O', 'o'], ['P', 'p'], ['[', '['], [']', ']'], ['\\', '\\', 79]],
	[['lock', 'capslock', 93.5], ['A', 'a'], ['S', 's'], ['D', 'd'], ['F', 'f'], ['G', 'g'], ['H', 'h'], ['J', 'j'], ['K', 'k'], ['L', 'l'], [';', ';'], ["'", "'"], ['return', 'enter', 122.5]],
	[['shift', 'shift', 122.5], ['Z', 'z'], ['X', 'x'], ['C', 'c'], ['V', 'v'], ['B', 'b'], ['N', 'n'], ['M', 'm'], [',', ','], ['.', '.'], ['/', '/'], ['shift', 'shift', 151.5]],
	[['fn', 'fn'], ['ctrl', 'control', 64.5], ['opt', 'alt', 64.5], ['cmd', 'meta', 79], ['', ' ', 311], ['cmd', 'meta', 79], ['opt', 'alt', 64.5], ['ctrl', 'control', 93.5]]
]

const homeKeys = ['f', 'j']

const shifted = {
	'~': '`', '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0',
	'_': '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/'
}

const deadKeys = {
	'\u0301': { key: "'", shift: false },
	'\u0300': { key: '`', shift: false }, 
	'\u0303': { key: '`', shift: true },
	'\u0302': { key: '6', shift: true },
	'\u0327': { key: "'", shift: false }
}

const fingerKeys = {
	'L pinky': ['`', '1', 'q', 'a', 'z', 'tab', 'capslock'],
	'L ring': ['2', 'w', 's', 'x'],
	'L middle': ['3', 'e', 'd', 'c'],
	'L index': ['4', '5', 'r', 't', 'f', 'g', 'v', 'b'],
	'R index': ['6', '7', 'y', 'u', 'h', 'j', 'n', 'm'],
	'R middle': ['8', 'i', 'k', ','],
	'R ring': ['9', 'o', 'l', '.'],
	'R pinky': ['0', '-', '=', 'p', '[', ']', '\\', ';', "'", '/', 'backspace', 'enter'],
	'thumb': [' ']
}

const fingers = new Map(Object.entries(fingerKeys).flatMap(([finger, keys]) => keys.map(key => [key, finger])))

const PRESS_DURATION = 180
const MISS_DURATION = 300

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

export function physicalKey(char) {
	return resolve(char).keys.at(-1)
}

export function describeFinger(char) {
	const { keys, shift } = resolve(char)
	const finger = fingers.get(keys.at(-1))

	if (!finger || finger === 'thumb') return finger

	const hand = finger.startsWith('L') ? 'left' : 'right'
	const name = `${hand} ${finger.slice(2)} finger`

	if (!shift) return name

	return `${name} + ${hand === 'left' ? 'right' : 'left'} shift`
}

export function createKeyboard(element, { hints = false } = {}) {
	const keys = new Map()
	const pressTimers = new Map()

	element.classList.toggle('hints', hints)
	element.replaceChildren(...rows.map(row => {
		const rowElement = document.createElement('div')
		rowElement.className = 'keyboard-row'

		for (const [index, [label, key, width]] of row.entries()) {
			const keyElement = document.createElement('div')
			keyElement.className = 'key'
			keyElement.textContent = label

			if (label.length > 1) keyElement.classList.add('small')
			if (width) keyElement.style.width = `${width}px`
			if (homeKeys.includes(key)) keyElement.classList.add('home')

			const finger = key === 'shift'
				? `${index === 0 ? 'L' : 'R'} pinky`
				: fingers.get(key)
			if (finger) keyElement.dataset.finger = finger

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
			keyElement.classList.remove('next', 'hint')
		}

		if (char === undefined) return

		const { keys, shift } = resolve(char)

		for (const key of keys) {
			for (const keyElement of getKeys(key)) keyElement.classList.add('next', 'hint')
		}

		if (!shift) return

		const hand = fingers.get(keys.at(-1))?.[0]
		const shiftFinger = hand === 'L' ? 'R pinky' : 'L pinky'

		for (const keyElement of getKeys('shift')) {
			keyElement.classList.add('next')
			keyElement.classList.toggle('hint', keyElement.dataset.finger === shiftFinger)
		}
	}

	function press(char, correct) {
		const { keys } = resolve(char)

		for (const key of keys) {
			for (const keyElement of getKeys(key)) {
				clearTimeout(pressTimers.get(keyElement))
				keyElement.classList.remove('pressed', 'missed')
				replay(keyElement, correct ? 'pressed' : 'missed')

				pressTimers.set(keyElement, setTimeout(() => {
					keyElement.classList.remove('pressed', 'missed')
				}, correct ? PRESS_DURATION : MISS_DURATION))
			}
		}
	}

	return { setNext, press }
}
