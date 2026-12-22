import { updateMusic } from './music.js'

const routes = {
	'/': { view: 'chapters', script: 'chapters', needsLogin: true },
	'/exercise': { view: 'test', script: 'test', needsLogin: true },
	'/packs': { view: 'packs', script: 'packs', needsLogin: true },
	'/results/:id': { view: 'result', script: 'result', needsLogin: true },
	'/stats': { view: 'stats', script: 'stats', needsLogin: true },
	'/race': { view: 'race', script: 'race', needsLogin: true },
	'/race/:id': { view: 'race', script: 'race', needsLogin: true },
	'/leaderboard': { view: 'leaderboard', script: 'leaderboard', needsLogin: true },
	'/profile': { view: 'profile', script: 'profile', needsLogin: true },
	'/login': { view: 'login', script: 'auth', guestOnly: true },
	'/register': { view: 'register', script: 'auth', guestOnly: true }
}

async function start() {
	document.addEventListener('click', handleClick)
	window.addEventListener('popstate', render)

	const { status } = await api.getMe()
	if (status === 401) {
		localStorage.removeItem('token')
	}

	render()
	updateMusic()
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
	redirect()

	const path = location.pathname
	const { view = 'not-found', script, needsLogin } = findRoute(path) ?? {}
	const response = await fetch(`/views/${view}.html`)

	const mainElement = document.querySelector('main')
	mainElement.innerHTML = await response.text()

	const navElement = document.querySelector('nav')
	navElement.classList.toggle('signed-out', !needsLogin)


	const current = new URLSearchParams(location.search).has('drill') ? '/exercise?drill' : path
	const navLinks = document.querySelectorAll('nav a')
	for (const link of navLinks) {
		link.ariaCurrent = link.getAttribute('href') === current ? 'page' : null
	}

	if (script) {
		const { setup } = await import(`./views/${script}.js`)
		setup(mainElement, navigate)
	}
}

function findRoute(path) {
	return routes[path.replace(/^\/(results|race)\/[^/]+$/, '/$1/:id')]
}

function redirect() {
	const loggedIn = localStorage.getItem('token') !== null
	const route = findRoute(location.pathname)

	if (route?.needsLogin && !loggedIn) {
		history.replaceState(null, '', '/login')
	}
	else if (route?.guestOnly && loggedIn) {
		history.replaceState(null, '', '/')
	}
}

start()
