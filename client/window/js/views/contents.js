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

function createLevelItem(template, { level, completed, bestWpm, bestAccuracy }) {
	const item = template.content.cloneNode(true)
	const link = item.querySelector('.level-number')

	link.textContent = level
	link.href = `/exercise?${new URLSearchParams({ level })}`
	item.querySelector('.level').classList.toggle('completed', completed)

	const best = item.querySelector('.level-best')
	if (completed) {
		best.textContent = `${bestWpm} wpm · ${bestAccuracy}%`
		link.ariaLabel = `Level ${level}, completed`
	}
	else {
		best.remove()
	}

	return item
}
