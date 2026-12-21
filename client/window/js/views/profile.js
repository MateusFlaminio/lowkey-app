export async function setup(container, navigate) {
	const name = container.querySelector('.name')
	const username = container.querySelector('.username')
	const logoutButton = container.querySelector('.logout')

	logoutButton.addEventListener('click', () => logout(navigate))

	const [me, summary] = await Promise.all([api.getMe(), api.getSummary()])

	if (me.status === 401 || summary.status === 401) {
		localStorage.removeItem('token')
		return navigate('/login')
	}

	if (me.status !== 200) {
		name.textContent = me.data.error
		return
	}

	name.textContent = me.data.name
	username.textContent = `@${me.data.username}`

	if (summary.status === 200) {
		showSummary(container, summary.data)
	}
}

function showSummary(container, { tests, avgWpm, accuracy, levelsCompleted }) {
	container.querySelector('.avg-wpm').textContent = tests > 0 ? avgWpm : '–'
	container.querySelector('.accuracy').textContent = tests > 0 ? `${accuracy}%` : '–'
	container.querySelector('.tests').textContent = tests
	container.querySelector('.levels-completed').textContent = levelsCompleted
}

async function logout(navigate) {
	await api.logout()
	localStorage.removeItem('token')
	navigate('/login')
}
