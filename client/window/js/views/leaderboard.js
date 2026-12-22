const MEDALS = ['I', 'II', 'III']
const PAGES_SHOWN = 5

const RESET_NOTES = {
	week: 'Weekly board resets Monday 00:00',
	month: 'Monthly board resets on the 1st',
	all: 'The all-time board never resets'
}

const BOARD_TEXT = {
	overall: {
		tagline: 'The fastest hands at the desk, ranked by best words per minute.',
		rules: "Your best single run on any pack counts. Runs under 90% accuracy don't. Ties go to the higher accuracy.",
		stamp: 'Champion'
	},
	pack: {
		tagline: 'The fastest hands on a single pack, by best words per minute.',
		rules: "Your best single run on this pack counts. Runs under 90% accuracy don't. Ties go to the higher accuracy.",
		stamp: 'Pack record'
	}
}

export function setup(container, navigate) {
	const $ = selector => container.querySelector(selector)
	const boardTabs = container.querySelectorAll('.board-kinds button')
	const rangeTabs = container.querySelectorAll('.board-periods button')
	const state = { packId: new URLSearchParams(location.search).get('pack'), range: 'week', page: 1, pickerPacks: null }
	let request = 0

	async function show() {
		const current = ++request
		const board = state.packId ? 'pack' : 'overall'
		const text = BOARD_TEXT[board]

		for (const tab of boardTabs) tab.ariaSelected = String(tab.dataset.board === board)
		for (const tab of rangeTabs) tab.ariaSelected = String(tab.dataset.range === state.range)

		$('.leaderboard').classList.toggle('by-pack', board === 'pack')
		$('.pack-picker').hidden = board !== 'pack'
		$('.board-tagline').textContent = text.tagline
		$('.rules-text').textContent = text.rules
		$('.rules-note').textContent = RESET_NOTES[state.range]
		$('.standing-note').textContent = 'Tallying the board...'

		// keep the address in step so the pack board can be reopened or linked to
		const path = state.packId ? `/leaderboard?${new URLSearchParams({ pack: state.packId })}` : '/leaderboard'
		history.replaceState(null, '', path)

		const [response, picker] = await Promise.all([
			api.getLeaderboard(state.range, state.page, state.packId),
			board === 'pack' ? loadPickerPacks() : null
		])

		if (!$('.standings')?.isConnected || current !== request) return

		const failed = [response, picker].find(result => result && result.status !== 200)

		if (failed?.status === 401) {
			localStorage.removeItem('token')
			return navigate('/login')
		}

		if (failed) {
			$('.standing-note').textContent = failed.data.error
			return
		}

		const { data } = response

		if (data.pack) renderPicker($('.pack-chips'), state.pickerPacks, data.pack, selectPack)
		$('.standings-title').textContent = data.pack ? `${data.pack.name} · standings` : 'Standings'

		render($, data, page => {
			state.page = page
			show()
		})

		$('.champion').textContent = text.stamp
	}

	async function loadPickerPacks() {
		if (state.pickerPacks) return null

		const result = await api.listBoardPacks()
		if (result.status === 200) state.pickerPacks = result.data
		return result
	}

	function selectPack(packId) {
		Object.assign(state, { packId, page: 1 })
		show()
	}

	for (const tab of boardTabs) {
		tab.addEventListener('click', async () => {
			if (tab.dataset.board === 'overall') return selectPack(null)
			if (state.packId) return

			const result = await loadPickerPacks()
			if (result && result.status !== 200) {
				$('.standing-note').textContent = result.data.error
				return
			}

			if (state.pickerPacks.length === 0) {
				$('.standing-note').textContent = 'No packs to rank yet.'
				return
			}

			selectPack(state.pickerPacks[0]._id)
		})
	}

	for (const tab of rangeTabs) {
		tab.addEventListener('click', () => {
			Object.assign(state, { range: tab.dataset.range, page: 1 })
			show()
		})
	}

	show()
}

function renderPicker(element, packs, selected, selectPack) {
	// the chosen pack always gets a chip, even when it is not among the most raced
	const chips = packs.some(pack => pack._id === selected._id) ? packs : [selected, ...packs.slice(0, -1)]

	element.replaceChildren(...chips.map(pack => {
		const chip = document.createElement('button')
		chip.type = 'button'
		chip.role = 'tab'
		chip.textContent = pack.name
		chip.ariaSelected = String(pack._id === selected._id)
		chip.addEventListener('click', () => {
			if (pack._id !== selected._id) selectPack(pack._id)
		})
		return chip
	}))
}

function render($, board, goTo) {
	const { total, podium, rows, me, page, pages } = board

	$('.writer-count').textContent = `${total.toLocaleString('en-GB')} ${total === 1 ? 'writer' : 'writers'}`

	// paging through the standings keeps the same podium, so it does not rise again
	const podiumElement = $('.podium')
	const podiumKey = JSON.stringify(podium)
	if (podiumElement.dataset.key !== podiumKey) {
		podiumElement.dataset.key = podiumKey
		podiumElement.replaceChildren(...MEDALS.map((medal, index) => createPlace(medal, index + 1, podium[index])))
	}

	const items = rows.map(createRow)

	// keep the writer's own line in view when they sit below the podium but off this page
	if (me && me.rank > podium.length && !rows.some(row => row.you)) {
		items.push(createGap(), createRow(me))
	}

	if (total === 0) {
		items.push(createEmpty(board.pack
			? 'No runs on this pack yet - type it to claim the record.'
			: 'No runs on the board yet - finish a test to claim the first place.'))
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
