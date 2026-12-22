const STORAGE_KEY = 'preferences'

export const PREFERENCES = [
	{ id: 'clack', label: 'Typewriter clack sounds', on: true },
	{ id: 'bell', label: 'Bell at the end of a line', on: true },
	{ id: 'hints', label: 'Finger hints above the keys', on: true }
]

export function getPreferences() {
	const stored = readStored()

	return Object.fromEntries(PREFERENCES.map(({ id, on }) => [id, typeof stored[id] === 'boolean' ? stored[id] : on]))
}

export function setPreference(id, on) {
	localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...getPreferences(), [id]: on }))
}

function readStored() {
	try {
		return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
	}
	catch {
		return {}
	}
}
