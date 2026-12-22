const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV']

const STOPS = [
	[150, 566], [350, 552], [550, 572], [750, 556], [950, 570],
	[950, 354], [750, 340], [550, 360], [350, 344], [150, 358],
	[150, 146], [350, 132], [550, 152], [750, 136], [950, 150]
]

const ROUTE = [
	'M72 654C85 639.3 103.7 583 150 566',
	'M150 566C196.3 549 283.3 551 350 552',
	'M350 552C416.7 553 483.3 571.3 550 572',
	'M550 572C616.7 572.7 683.3 556.3 750 556',
	'M750 556C816.7 555.7 898 586 950 570',
	'M950 570C1002 554 1062 496 1062 460C1062 424 1002 374 950 354',
	'M950 354C898 334 816.7 339 750 340',
	'M750 340C683.3 340.3 616.7 359.7 550 360',
	'M550 360C483.3 359.7 416.7 344.3 350 344',
	'M350 344C283.3 343.7 210 366 150 358',
	'M150 358C110 346 40 300 40 250C40 200 100 165 150 146',
	'M150 146C200 128 283.3 131 350 132',
	'M350 132C416.7 133 483.3 151.3 550 152',
	'M550 152C616.7 152.7 683.3 136.3 750 136',
	'M750 136C816.7 135.7 898 147 950 150',
	'M950 150C985 147.5 1000 133 1022 116C1035 106 1045 97 1052 90'
]

const LEVELS_PER_PART = 5
const STARS_HEIGHT = 17
const STOP_GAP = 6
const STOP_WIDTH = 136
const MAP_WIDTH = 1114
const MAP_HEIGHT = 668
const MAP_VIEW_HEIGHT = 0.8
const TOP_ROW_Y = 200

export async function setup(container, navigate) {
	fitMap(container)

	const [levels, summary] = await Promise.all([api.listLevels(), api.getSummary()])

	if (!container.isConnected) return

	if (levels.status === 401 || summary.status === 401) {
		localStorage.removeItem('token')
		return navigate('/login')
	}

	if (summary.status === 200) {
		showSummary(container, summary.data)
	}

	const statusElement = container.querySelector('.levels-status')

	if (levels.status !== 200) {
		statusElement.textContent = levels.data.error
		return
	}

	statusElement.remove()
	showMap(container, levels.data.slice(0, STOPS.length))
}

function fitMap(container) {
	const page = container.querySelector('.chapters')
	const map = container.querySelector('.map')

	function resize() {
		if (!map.isConnected) return window.removeEventListener('resize', resize)

		const { paddingLeft, paddingRight } = getComputedStyle(container)
		const width = container.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight)
		const zoom = Math.min(window.innerHeight * MAP_VIEW_HEIGHT / MAP_HEIGHT, width / MAP_WIDTH)

		map.style.zoom = zoom
		page.style.width = `${MAP_WIDTH * zoom}px`
	}

	window.addEventListener('resize', resize)
	resize()
}

function showSummary(container, { stars, maxStars, streakDays, avgWpm }) {
	container.querySelector('.summary-stars').textContent = `${stars}/${maxStars}`
	container.querySelector('.summary-streak').textContent = streakDays
	container.querySelector('.summary-wpm').textContent = avgWpm
}

function showMap(container, levels) {
	const states = levels.map(level => level.completed ? 'done' : level.unlocked ? 'current' : 'sealed')
	const currentIndex = states.indexOf('current')
	const reached = currentIndex === -1 ? levels.length - 1 : currentIndex

	container.querySelector('.route-pencil').setAttribute('d', joinRoute(ROUTE.slice(reached + 1)))
	for (const ribbon of container.querySelectorAll('.route-ribbon-black, .route-ribbon-red')) {
		ribbon.setAttribute('d', joinRoute(ROUTE.slice(0, reached + 1)))
	}
	container.querySelector('.map-route').classList.add('drawn')

	const template = container.querySelector('.stop-template')
	container.querySelector('.map-stops').replaceChildren(
		...levels.map((level, index) => createStop(template, level, index, states[index]))
	)

	showParts(container, levels, states)

	if (currentIndex !== -1) {
		showUpNext(container, levels[currentIndex], currentIndex)
	}
}

// one unbroken path, so the ribbon can be drawn along it from start to end
function joinRoute(segments) {
	return segments.map((segment, index) => index === 0 ? segment : segment.replace(/^M[^C]*/, '')).join('')
}

function createStop(template, { level, name, goals = [], bestStars = 0, raceable }, index, state) {
	const item = template.content.firstElementChild.cloneNode(true)
	const [x, y] = STOPS[index]
	const numeral = NUMERALS[index]
	const holder = state === 'current' ? 92 : 60

	item.classList.add(state)
	item.style.left = `${x - STOP_WIDTH / 2}px`
	item.style.top = `${y - STARS_HEIGHT - STOP_GAP - holder / 2}px`

	const earned = state === 'done' ? bestStars : 0
	item.querySelector('.stop-stars').replaceChildren(...goals.map((goal, star) => createStar(star, goals.length, star < earned)))
	item.querySelector('.stop-stars').ariaLabel = `${earned} of ${goals.length} stars`

	item.querySelector('.stop-numeral').textContent = numeral
	item.querySelector('.stop-title').textContent = name ?? `Level ${level}`

	const key = item.querySelector('.stop-key')

	if (state === 'sealed') {
		key.removeAttribute('href')
		key.ariaDisabled = 'true'
		key.title = 'Finish the previous level to unlock this one'

		const seal = document.createElement('span')
		seal.className = 'stop-seal'
		seal.textContent = 'K'
		seal.ariaHidden = 'true'
		key.append(seal)
	}
	else {
		key.href = `/exercise?${new URLSearchParams({ level })}`
	}

	if (state === 'current') {
		const ring = document.createElement('img')
		ring.className = 'stop-ring'
		ring.src = '/assets/chapters/ring.png'
		ring.width = 90
		ring.height = 90
		ring.alt = ''
		key.before(ring)
	}

	const race = item.querySelector('.stop-race')
	if (raceable) {
		race.href = `/race?${new URLSearchParams({ level })}`
	}
	else {
		race.remove()
	}

	key.ariaLabel = `Level ${numeral}, ${name ?? level}, ${state === 'done' ? 'completed' : state === 'current' ? 'up next' : 'locked'}`

	return item
}

function createStar(index, count, earned) {
	const large = count % 2 === 1 && index === (count - 1) / 2
	const star = document.createElement('img')
	const size = large ? 17 : 13

	star.src = `/assets/chapters/star-${earned ? 'earned' : 'empty'}${large ? '' : '-small'}.svg`
	star.width = size
	star.height = size
	star.alt = ''

	return star
}

function showParts(container, levels, states) {
	for (const label of container.querySelectorAll('.part-label')) {
		const start = Number(label.dataset.part) * LEVELS_PER_PART
		const partLevels = levels.slice(start, start + LEVELS_PER_PART)
		const progress = label.querySelector('.part-progress')

		if (partLevels.length === 0) {
			label.hidden = true
			continue
		}

		const sealed = states[start] === 'sealed'
		label.classList.toggle('sealed', sealed)

		if (sealed) {
			progress.textContent = `· opens after ${NUMERALS[start - 1]}`
			continue
		}

		const earned = partLevels.reduce((sum, { bestStars = 0 }) => sum + bestStars, 0)
		const possible = partLevels.reduce((sum, { goals = [] }) => sum + goals.length, 0)
		progress.textContent = `· ${earned} of ${possible} ★`
	}
}

function showUpNext(container, { level, goals = [] }, index) {
	const [x, y] = STOPS[index]
	const pin = container.querySelector('.you-are-here')
	const card = container.querySelector('.up-next')

	const topRow = y < TOP_ROW_Y

	pin.style.left = `${x - 9}px`
	pin.style.top = `${y - 110}px`
	pin.hidden = topRow

	card.querySelector('.up-next-title').textContent = `Up next · ${NUMERALS[index]}`
	card.querySelector('.up-next-goals').textContent = goals
		.map(({ stat, min }, star) => `${'★'.repeat(star + 1)}${min}${stat === 'accuracy' ? '%' : ''}`)
		.join('  ')
	card.querySelector('.up-next-begin').href = `/exercise?${new URLSearchParams({ level })}`
	card.hidden = false

	let left = x + 135

	if (topRow) {
		const label = container.querySelector('.part-label[data-part="1"]')
		left = Math.max(left, label.offsetLeft + label.offsetWidth + 16)
	}

	card.style.left = `${left + card.offsetWidth > MAP_WIDTH - 24 ? x - 135 - card.offsetWidth : left}px`
	card.style.top = `${topRow ? y + 72 : y - 138}px`
}
