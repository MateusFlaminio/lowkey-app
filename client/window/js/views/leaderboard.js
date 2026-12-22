const MEDALS = ['I', 'II', 'III']
const PAGES_SHOWN = 5

const RESET_NOTES = {
	week: 'Weekly board resets Monday 00:00',
	month: 'Monthly board resets on the 1st',
	all: 'The all-time board never resets'
}

export function setup(container, navigate) {
	const $ = selector => container.querySelector(selector)
	const tabs = container.querySelectorAll('.board-periods button')
	let request = 0

	async function show(range, page = 1) {
		const current = ++request

		for (const tab of tabs) {
			tab.ariaSelected = String(tab.dataset.range === range)
		}

		$('.rules-note').textContent = RESET_NOTES[range]
		$('.standing-note').textContent = 'Tallying the board...'

		const { status, data } = await api.getLeaderboard(range, page)

		if (!container.contains($('.standings')) || current !== request) return

		if (status === 401) {
			localStorage.removeItem('token')
			return navigate('/login')
		}

		if (status !== 200) {
			$('.standing-note').textContent = data.error
			return
		}

		render($, data, nextPage => show(range, nextPage))
	}

	for (const tab of tabs) {
		tab.addEventListener('click', () => show(tab.dataset.range))
	}

	show('week')
}

function render($, board, goTo) {
	const { total, podium, rows, me, page, pages } = board

	$('.writer-count').textContent = `${total.toLocaleString('en-GB')} ${total === 1 ? 'writer' : 'writers'}`
	$('.podium').replaceChildren(...MEDALS.map((medal, index) => createPlace(medal, index + 1, podium[index])))

	const items = rows.map(createRow)

	// keep the writer's own line in view when they sit below the podium but off this page
	if (me && me.rank > podium.length && !rows.some(row => row.you)) {
		items.push(createGap(), createRow(me))
	}

	if (total === 0) {
		items.push(createEmpty('No runs on the board yet - finish a test to claim the first place.'))
	}
	else if (rows.length === 0 && items.length === 0) {
		items.push(createEmpty('Only the podium so far.'))
	}

	$('.standing-list').replaceChildren(...items)
	$('.standing-note').textContent = ''
	renderPages($('.board-pages'), page, pages, goTo)
}

function createPlace(medal, place, entry) {
	const item = document.createElement('li')
	item.className = `place place-${place}`
	item.innerHTML = `
		<span class="medal"></span>
		<span class="place-name"></span>
		<span class="place-wpm"><strong></strong> <span>wpm</span></span>
		<span class="caps place-accuracy"></span>
	`
	item.querySelector('.medal').textContent = medal

	if (place === 1) {
		const stamp = document.createElement('span')
		stamp.className = 'champion caps'
		stamp.textContent = 'Champion'
		item.prepend(stamp)
	}

	if (!entry) {
		item.classList.add('vacant')
		item.querySelector('.place-name').textContent = 'Unclaimed'
		item.querySelector('strong').textContent = '—'
		return item
	}

	const name = item.querySelector('.place-name')
	name.textContent = entry.name
	name.title = entry.username ? `@${entry.username}` : ''
	if (entry.you) name.append(createYouTag())

	item.querySelector('strong').textContent = entry.wpm
	item.querySelector('.place-accuracy').textContent = `${entry.accuracy.toFixed(1)}% acc.`

	return item
}

function createRow(entry) {
	const item = document.createElement('li')
	item.className = 'standing'
	item.classList.toggle('you', entry.you)
	item.innerHTML = `
		<span class="rank"></span>
		<span class="writer"><span class="writer-name"></span></span>
		<span class="wpm"></span>
		<span class="accuracy"></span>
	`
	item.querySelector('.rank').textContent = entry.rank

	const name = item.querySelector('.writer-name')
	name.textContent = entry.name
	name.title = entry.username ? `@${entry.username}` : ''
	if (entry.you) item.querySelector('.writer').append(createYouTag())

	item.querySelector('.wpm').textContent = entry.wpm
	item.querySelector('.accuracy').textContent = `${entry.accuracy.toFixed(1)}%`

	return item
}

function createYouTag() {
	const tag = document.createElement('span')
	tag.className = 'you-tag'
	tag.textContent = 'You'
	return tag
}

function createGap() {
	const item = document.createElement('li')
	item.className = 'standing-gap'
	item.ariaHidden = 'true'
	item.textContent = '· · ·'
	return item
}

function createEmpty(text) {
	const item = document.createElement('li')
	item.className = 'standing-empty'
	item.textContent = text
	return item
}

function renderPages(element, page, pages, goTo) {
	const first = Math.max(1, Math.min(page - Math.floor(PAGES_SHOWN / 2), pages - PAGES_SHOWN + 1))
	const numbers = Array.from({ length: Math.min(PAGES_SHOWN, pages) }, (_, index) => first + index)

	element.replaceChildren(
		createPageButton('←', page - 1, page === 1, goTo, 'Previous page'),
		...numbers.map(number => {
			const button = createPageButton(number, number, false, goTo, `Page ${number}`)
			if (number === page) button.ariaCurrent = 'page'
			return button
		}),
		createPageButton('→', page + 1, page === pages, goTo, 'Next page')
	)
}

function createPageButton(label, target, disabled, goTo, title) {
	const button = document.createElement('button')
	button.type = 'button'
	button.textContent = label
	button.title = title
	button.disabled = disabled
	button.addEventListener('click', () => goTo(target))
	return button
}
