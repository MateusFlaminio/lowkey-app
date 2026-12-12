export function setup(container, navigate) {
	const date = container.querySelector('time')
	if (date) {
		date.textContent = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
	}

	container.querySelector('form').addEventListener('submit', event => submit(event, navigate))
}

async function submit(event, navigate) {
	event.preventDefault()

	const form = event.target
	const fields = Object.fromEntries(new FormData(form))
	const { status, data } = await api[form.dataset.action](fields)

	if (status !== 200 && status !== 201) {
		form.querySelector('[role="alert"]').textContent = data.error
		return
	}

	localStorage.setItem('token', data.token)
	navigate('/')
}
