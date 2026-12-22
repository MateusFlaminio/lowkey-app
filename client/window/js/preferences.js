const STORAGE_KEY = 'preferences'
const GENRE_KEY = 'musicGenre'

export const MUSIC_GENRES = ['all', 'blues', 'jazz']

export const PREFERENCES = [
	{ id: 'clack', label: 'Typewriter clack sounds', on: true },
	{ id: 'bell', label: 'Bell at the end of a line', on: true },
	{ id: 'hints', label: 'Finger hints above the keys', on: true },
	{ id: 'music', label: 'Background music', on: true }
]

export function getPreferences() {
	const stored = readStored()

	return Object.fromEntries(PREFERENCES.map(({ id, on }) => [id, typeof stored[id] === 'boolean' ? stored[id] : on]))
}

export function setPreference(id, on) {
	localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...getPreferences(), [id]: on }))
}

export function getMusicGenre() {
	const stored = localStorage.getItem(GENRE_KEY)

	return MUSIC_GENRES.includes(stored) ? stored : MUSIC_GENRES[0]
}

export function setMusicGenre(genre) {
	localStorage.setItem(GENRE_KEY, genre)
}

function readStored() {
	try {
		return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}
	}
	catch {
		return {}
	}
}
