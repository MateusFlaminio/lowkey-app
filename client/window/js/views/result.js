import { formatTime } from '../format.js'

export async function setup(container, navigate) {
	const statusElement = container.querySelector('.result-status')
	const id = location.pathname.split('/').at(-1)

	const { status, data } = await api.getResult(id)

	if (!statusElement.isConnected) return

	if (status === 401) {
		localStorage.removeItem('token')
		return navigate('/login')
	}

	if (status !== 200) {
		statusElement.textContent = data.error
		return
	}

	statusElement.remove()
	showResult(container.querySelector('.result'), data)
}

function showResult(element, result) {
	const $ = selector => element.querySelector(selector)
	const date = new Date(result.createdAt).toLocaleString('en-GB', { dateStyle: 'long', timeStyle: 'short' })

	$('.result-source').textContent = `${describeSource(result)} · ${date}`
	$('.result-wpm').textContent = result.wpm
	$('.result-accuracy').textContent = `${result.accuracy}%`
	$('.result-time').textContent = formatTime(result.durationMs)
	$('.result-details').textContent = `${result.keystrokes} keys struck, ${result.mistakes} in error`

	const query = result.source === 'level'
		? { level: result.level }
		: { pack: result.packId, mode: result.mode }
	$('.result-again').href = `/exercise?${new URLSearchParams(query)}`

	if (result.raceable) {
		$('.result-race').href = `/race/${result._id}`
		$('.result-race').hidden = false
	}

	element.hidden = false
}

function describeSource({ source, level, name }) {
	if (source === 'level') return name ? `Level ${level} · ${name}` : `Level ${level}`

	return name ?? 'A pack that is no longer available'
}
