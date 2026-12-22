import { formatTime } from '../format.js'

export async function setup(container, navigate) {
	const packForm = container.querySelector('.pack-form')

	packForm.addEventListener('submit', event => {
		event.preventDefault()

		const pack = packForm.elements.pack.value.trim()
		if (!pack) return

		navigate(`/exercise?${new URLSearchParams({ pack })}`)
	})

	await showLevels(container, navigate)
}

async function showLevels(container, navigate) {
	const statusElement = container.querySelector('.levels-status')
	const listElement = container.querySelector('.level-list')
	const template = container.querySelector('.level-template')

	const { status, data } = await api.listLevels()

	if (status === 401) {
		localStorage.removeItem('token')
		return navigate('/login')
	}

	if (status !== 200) {
		statusElement.textContent = data.error
		return
	}

	statusElement.textContent = data.length === 0 ? 'No levels yet.' : ''
	listElement.replaceChildren(...data.map(level => createLevelItem(template, level)))
}

function createLevelItem(template, { level, goals = [], timeLimit, completed, bestWpm, bestAccuracy, bestStars = 0, raceable }) {
	const item = template.content.cloneNode(true)
	const link = item.querySelector('.level-number')

	link.textContent = level
	link.href = `/exercise?${new URLSearchParams({ level })}`
	item.querySelector('.level').classList.toggle('completed', completed)

	const timed = item.querySelector('.level-timed')
	if (timeLimit) {
		timed.textContent = `⏱ ${formatTime(timeLimit * 1000)}`
	}
	else {
		timed.remove()
	}

	const best = item.querySelector('.level-best')
	if (completed) {
		const stars = '★'.repeat(bestStars) + '☆'.repeat(Math.max(goals.length - bestStars, 0))
		best.textContent = `${stars} ${bestWpm} wpm · ${bestAccuracy}%`.trim()
		link.ariaLabel = `Level ${level}, completed`
	}
	else {
		best.remove()
	}

	const race = item.querySelector('.level-race')
	if (raceable) {
		race.href = `/race?${new URLSearchParams({ level })}`
	}
	else {
		race.remove()
	}

	return item
}
