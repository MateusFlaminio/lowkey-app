import { formatTime } from './format.js'

const MISSED_SHOWN = 3
const KEY_NAMES = { ' ': '␣' }

// result is what POST /api/results answers for a level, missed maps each expected key to its mistakes
export function showReport(dialog, result, missed, onRetype) {
	const $ = selector => dialog.querySelector(selector)

	renderStars($('.report-stars'), result.goalsMet)
	$('#report-title').textContent = result.stars > 0 ? 'Level complete' : 'Level failed'
	$('.report-stamp').hidden = !result.newBest
	$('.report-subtitle').textContent = result.name ? `${result.level} · ${result.name}` : `Level ${result.level}`

	$('.report-wpm').textContent = result.wpm
	$('.report-accuracy').textContent = `${result.accuracy}%`
	$('.report-time').textContent = formatTime(result.durationMs)

	renderGoals($('.report-goals'), result.goals, result.goalsMet)
	renderMissed($('.report-missed'), missed)

	$('.report-result').href = `/results/${result._id}`
	$('.report-race').href = `/race/${result._id}`
	$('.report-race').hidden = !result.raceable

	const next = $('.report-next')
	if (result.nextLevel) {
		next.textContent = 'Next chapter  →'
		next.href = `/exercise?${new URLSearchParams({ level: result.nextLevel })}`
	}
	else {
		next.textContent = 'Chapters  →'
		next.href = '/'
	}

	$('.report-retype').onclick = () => {
		dialog.close()
		onRetype()
	}

	dialog.showModal()
}

// the middle star is drawn bigger, like a podium
function renderStars(container, goalsMet) {
	const middle = Math.floor(goalsMet.length / 2)

	container.ariaLabel = `${goalsMet.filter(Boolean).length} of ${goalsMet.length} stars`
	container.replaceChildren(...goalsMet.map((met, index) => {
		const size = index === middle ? 58 : 44
		const star = document.createElement('img')

		star.src = met
			? `/assets/report/${size === 58 ? 'star-earned-large' : 'star-earned'}.svg`
			: '/assets/report/star-empty.svg'
		star.width = size
		star.height = size
		star.alt = ''
		star.className = met ? 'earned' : 'empty'
		star.style.setProperty('--i', index)
		return star
	}))
}

function renderGoals(list, goals, goalsMet) {
	list.replaceChildren(...goals.map((goal, index) => {
		const item = document.createElement('li')
		const box = document.createElement('span')

		box.className = 'report-box'
		box.textContent = goalsMet[index] ? 'X' : ''
		item.classList.toggle('met', goalsMet[index])
		item.append(box, describeGoal(goal))
		return item
	}))
}

function describeGoal({ stat, min }) {
	return stat === 'accuracy'
		? `Finish with ${min}% accuracy`
		: `Reach ${min} words a minute`
}

function renderMissed(row, missed) {
	const keys = [...missed]
		.toSorted((a, b) => b[1] - a[1])
		.slice(0, MISSED_SHOWN)

	row.hidden = keys.length === 0
	row.querySelector('ul').replaceChildren(...keys.map(([key]) => {
		const item = document.createElement('li')

		item.className = 'key missed'
		item.textContent = KEY_NAMES[key] ?? key.toUpperCase()
		return item
	}))
}
