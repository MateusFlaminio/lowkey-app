const routes = {
	'/': 'test',
	'/stats': 'stats',
	'/profile': 'profile'
}

function start() {
	document.addEventListener('click', handleClick)
	window.addEventListener('popstate', render)
	render()
}

function handleClick(event) {
	const link = event.target.closest('a[href^="/"]')

	if (link) {
		event.preventDefault()
		navigate(link.getAttribute('href'))
	}
}

function navigate(path) {
	history.pushState(null, '', path)
	render()
}

async function render() {
	const path = location.pathname
	const response = await fetch(`/views/${routes[path] ?? 'not-found'}.html`)

	const mainElement = document.querySelector('main')
	mainElement.innerHTML = await response.text()

	for (const link of document.querySelectorAll('nav a')) {
		link.ariaCurrent = link.getAttribute('href') === path ? 'page' : null
	}
}

start()
