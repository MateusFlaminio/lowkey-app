const LANGUAGE_NAMES = { en: 'English', pt: 'Portuguese' }

export async function setup(container, navigate) {
	const statusElement = container.querySelector('.packs-status')
	const listElement = container.querySelector('.pack-list')
	const template = container.querySelector('.pack-template')

	const { status, data } = await api.listPacks()

	if (status === 401) {
		localStorage.removeItem('token')
		return navigate('/login')
	}

	if (status !== 200) {
		statusElement.textContent = data.error
		return
	}

	statusElement.textContent = data.length === 0 ? 'No packs yet.' : ''
	listElement.replaceChildren(...data.map(pack => createPackItem(template, pack)))
}

function createPackItem(template, pack) {
	const item = template.content.cloneNode(true)

	const nameElement = item.querySelector('.pack-name')
	nameElement.textContent = pack.name
	nameElement.href = `/exercise?${new URLSearchParams({ pack: pack._id })}`

	// forkOf is set but forkOfName is missing when the original pack is private
	const forkElement = item.querySelector('.pack-fork')
	if (pack.forkOf) {
		forkElement.textContent = `Fork of ${pack.forkOfName ?? 'a private pack'}`
	}
	else {
		forkElement.remove()
	}

	item.querySelector('.pack-owner').textContent = `By ${pack.ownerName} (@${pack.ownerUsername})`

	const language = LANGUAGE_NAMES[pack.language] ?? pack.language
	const texts = pack.textCount === 1 ? '1 text' : `${pack.textCount} texts`
	const visibility = pack.isPublic ? 'public' : 'private'
	item.querySelector('.pack-info').textContent = `${language} · ${texts} · ${visibility}`

	return item
}
