const http = require('http')
const routes = require('./routes')
const { client } = require('./db')
const { sendJSON } = require('./utils')

const PORT = process.env.SERVER_PORT || 3000

const routeList = Object.entries(routes).map(([route, handler]) => {
	const [method, path] = route.split(' ')

	return {
		method,
		regex: toRegex(path),
		handler
	}
})

async function main() {
	console.log('Connecting to mongodb...')
	await client.connect()
	console.log('Connected!')

	http.createServer(serve).listen(PORT, () => console.log(`Server is running on port ${PORT}`))
}

async function serve(message, response) {
	const start = Date.now()
	const timestamp = new Date(start).toISOString().slice(0, 19).replace('T', ' ')

	response.on('finish', () => {
		console.log(`[${timestamp}] ${message.method} ${message.url} ${response.statusCode} (${Date.now() - start}ms)`)
	})

	try {
		const url = new URL(message.url, `http://${message.headers.host}`)

		const { handler, params } = findRoute(message.method, url.pathname)

		if (handler) {
			return await handler(message, response, url, params)
		}

		return sendJSON(response, 404, { error: 'Endpoint not found' })
	}
	catch (error) {
		console.error('Server error:', error)
		return sendJSON(response, 500, { error: 'Internal Server Error' })
	}
}

function findRoute(method, pathname) {
	const route = routeList.find(route => route.method === method && route.regex.test(pathname))

	if (!route) {
		return {}
	}

	return {
		handler: route.handler,
		params: pathname.match(route.regex).groups
	}
}

function toRegex(routePath) {
	return new RegExp('^' + routePath.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$')
}

main()
