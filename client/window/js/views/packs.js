import { openPackDialog } from '../pack-dialog.js'

const LANGUAGE_NAMES = { en: 'English', pt: 'Portuguese' }

export async function setup(container, navigate) {
	const page = { container, navigate, packs: [], userId: null }

	container.querySelector('.pack-search').addEventListener('input', () => renderPacks(page))
	container.querySelector('.new-pack').addEventListener('click', () => editPack(page))

	await showPacks(page)
}

async function showPacks(page) {
	const [me, { status, data }] = await Promise.all([api.getMe(), api.listPacks()])

	if (me.status === 401 || status === 401) return logOut(page)

	if (status !== 200) {
		page.container.querySelector('.packs-status').textContent = data.error
		return
	}

	page.packs = data
	page.userId = me.data._id
	renderPacks(page)
}

function renderPacks(page) {
	const { container, packs } = page
	const statusElement = container.querySelector('.packs-status')
	const query = container.querySelector('.pack-search').value.trim().replace(/^@/, '')
	const found = packs.filter(pack => matches(pack, query))

	statusElement.textContent = ''
	if (found.length === 0) {
		statusElement.textContent = packs.length === 0 ? 'No packs yet.' : 'No packs match your search.'
	}

	container.querySelector('.pack-list').replaceChildren(...found.map(pack => createPackItem(page, pack)))
}

function matches({ name, ownerName, ownerUsername }, query) {
	const simplify = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

	return [name, ownerName, ownerUsername].some(text => simplify(text ?? '').includes(simplify(query)))
}

function createPackItem(page, pack) {
	const item = page.container.querySelector('.pack-template').content.cloneNode(true)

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

	item.querySelector('.pack-words').href = `/exercise?${new URLSearchParams({ pack: pack._id, mode: 'words' })}`
	item.querySelector('.pack-race').href = `/race?${new URLSearchParams({ pack: pack._id })}`
	item.querySelector('.pack-leaderboard').href = `/leaderboard?${new URLSearchParams({ pack: pack._id })}`

	const editButton = item.querySelector('.pack-edit')
	const deleteButton = item.querySelector('.pack-delete')
	if (pack.ownerId === page.userId) {
		editButton.addEventListener('click', () => editPack(page, pack._id))
		deleteButton.addEventListener('click', () => confirmDelete(page, deleteButton, pack._id))
		deleteButton.addEventListener('blur', () => deleteButton.textContent = 'Delete')
	}
	else {
		editButton.remove()
		deleteButton.remove()
	}

	const forkButton = item.querySelector('.pack-fork-button')
	forkButton.addEventListener('click', () => {
		forkButton.disabled = true
		forkPack(page, pack._id)
	})

	return item
}

function editPack(page, id) {
	openPackDialog({ id, navigate: page.navigate, onSaved: () => showPacks(page) })
}

async function forkPack(page, id) {
	const { status, data } = await api.forkPack(id)

	if (status === 401) return logOut(page)

	if (status !== 201) {
		page.container.querySelector('.packs-status').textContent = data.error
		return
	}

	await showPacks(page)
	editPack(page, data._id)
}

// the first click asks, the second one deletes
function confirmDelete(page, button, id) {
	if (button.textContent === 'Delete') {
		button.textContent = 'Sure?'
		return
	}

	button.disabled = true
	deletePack(page, id)
}

async function deletePack(page, id) {
	const { status, data } = await api.deletePack(id)

	if (status === 401) return logOut(page)

	if (status !== 204) {
		page.container.querySelector('.packs-status').textContent = data.error
		return
	}

	await showPacks(page)
}

function logOut({ navigate }) {
	localStorage.removeItem('token')
	navigate('/login')
}
