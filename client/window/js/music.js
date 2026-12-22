import { getPreferences, getMusicGenre } from './preferences.js'

const SONGS = {
	blues: ['blues-song1', 'blues-song2'],
	jazz: ['jazz-song1', 'jazz-song2', 'jazz-song3']
}

const VOLUME = 0.3

const player = new Audio()
player.volume = VOLUME
player.addEventListener('ended', () => playNext())

let playingGenre = null

export function updateMusic() {
	const { music } = getPreferences()
	const genre = getMusicGenre()

	if (!music) {
		player.pause()
		return
	}

	if (genre !== playingGenre || !player.src) {
		playNext()
	}
	else if (player.paused) {
		play()
	}
}

function playNext() {
	const genre = getMusicGenre()
	const songs = genre === 'all' ? Object.values(SONGS).flat() : SONGS[genre]
	const current = player.src.split('/').pop()?.replace('.mp3', '')
	const options = songs.length > 1 ? songs.filter(song => song !== current) : songs
	const next = options[Math.floor(Math.random() * options.length)]

	playingGenre = genre
	player.src = `/assets/songs/${next}.mp3`
	play()
}

function play() {
	player.play().catch(error => {
		if (error.name !== 'NotAllowedError') {
			console.error('Music failed to play:', player.src, error)
			return
		}

		const resume = () => {
			if (getPreferences().music) player.play().catch(() => {})
		}
		document.addEventListener('pointerdown', resume, { once: true })
		document.addEventListener('keydown', resume, { once: true })
	})
}
