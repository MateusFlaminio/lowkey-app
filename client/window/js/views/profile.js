export async function setup(container, navigate) {
	const name = container.querySelector('.name')
	const username = container.querySelector('.username')
	const logoutButton = container.querySelector('button')

	logoutButton.addEventListener('click', () => logout(navigate))

	const { status, data } = await api.getMe()

	if (status === 401) {
		localStorage.removeItem('token')
		return navigate('/login')
	}

	if (status !== 200) {
		name.textContent = data.error
		return
	}

	name.textContent = data.name
	username.textContent = `@${data.username}`
}

async function logout(navigate) {
	await api.logout()
	localStorage.removeItem('token')
	navigate('/login')
}
