export async function openPackDialog({ id, navigate, onSaved }) {
	const dialog = document.querySelector('.pack-dialog')
	const form = dialog.querySelector('form')
	const alertElement = form.querySelector('[role="alert"]')
	const saveButton = form.querySelector('button')

	form.reset()
	alertElement.textContent = ''
	dialog.querySelector('h2').textContent = id ? 'Edit pack' : 'New pack'
	saveButton.disabled = false

	if (id) {
		const { status, data } = await api.getPack(id)

		if (status === 401) return logOut(navigate)

		if (status === 200) {
			fillForm(form, data)
		}
		else {
			alertElement.textContent = data.error
			saveButton.disabled = true
		}
	}

	form.onsubmit = event => {
		event.preventDefault()
		savePack({ dialog, id, navigate, onSaved })
	}

	dialog.querySelector('.cancel').onclick = () => dialog.close()
	window.addEventListener('popstate', () => dialog.close(), { once: true })

	dialog.showModal()
}

function fillForm(form, { name, language, isPublic, texts }) {
	const fields = form.elements

	fields.namedItem('name').value = name
	fields.namedItem('language').value = language
	fields.namedItem('isPublic').checked = isPublic
	fields.namedItem('texts').value = texts.map(text => text.content).join('\n')
}

async function savePack({ dialog, id, navigate, onSaved }) {
	const form = dialog.querySelector('form')
	const saveButton = form.querySelector('button')
	saveButton.disabled = true

	const pack = readForm(form)
	const { status, data } = id ? await api.updatePack(id, pack) : await api.createPack(pack)

	if (status === 401) {
		dialog.close()
		return logOut(navigate)
	}

	if (status !== 200 && status !== 201) {
		form.querySelector('[role="alert"]').textContent = data.error
		saveButton.disabled = false
		return
	}

	dialog.close()
	onSaved()
}

function readForm(form) {
	const fields = new FormData(form)

	return {
		name: fields.get('name'),
		language: fields.get('language'),
		isPublic: fields.has('isPublic'),
		texts: fields.get('texts').split('\n').map(line => line.trim()).filter(line => line !== '')
	}
}

function logOut(navigate) {
	localStorage.removeItem('token')
	navigate('/login')
}
