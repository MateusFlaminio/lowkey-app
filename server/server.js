const http = require('http')
const routes = require('./routes')
const { client } = require('./db')
const { sendJSON } = require('./utils')

const PORT = process.env.SERVER_PORT || 3000

async function main() {
	console.log('Connecting to mongodb...')
	await client.connect()
	console.log('Connected!')

	http.createServer(serve).listen(PORT, () => console.log(`Server is running on port ${PORT}`))
}

async function serve(message, response) {
	try {
		const url = new URL(message.url, `http://${message.headers.host}`)

		const handler = routes[`${message.method} ${url.pathname}`]

		if (handler) {
			return await handler(message, response, url)
		}

		return sendJSON(response, 404, { error: 'Endpoint not found' })
	}
	catch (error) {
		console.error('Server error:', error)
		return sendJSON(response, 500, { error: 'Internal Server Error' })
	}
}

main()
