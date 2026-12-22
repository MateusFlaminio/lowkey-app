const { app, ipcMain, net, protocol, BrowserWindow } = require('electron')
const path = require('path')
const { pathToFileURL } = require('url')

const SERVER_URL = process.env.SERVER_URL || 'http://10.17.0.223:3000'

protocol.registerSchemesAsPrivileged([{
	scheme: 'app',
	privileges: {
		standard: true,
		secure: true,
		supportFetchAPI: true,
		stream: true
	}
}])

async function main() {
	await app.whenReady()
	protocol.handle('app', serveFile)

	const window = new BrowserWindow({
		webPreferences: {
			preload: path.join(__dirname, 'preload.js')
		},
		width: 1280,
		height: 720,
		minWidth: 800,
		minHeight: 600,
		titleBarStyle: 'hidden',
		titleBarOverlay: { color: '#F3ECDD', symbolColor: '#1E1A15', height: 36 }
	})

	ipcMain.handle('api', callServer)

	window.on('closed', () => app.quit())
	window.loadURL('app://lowkey/')
}

function serveFile(request) {
	const { pathname } = new URL(request.url)
	const file = path.extname(pathname) ? pathname : 'index.html'

	const filePath = path.join(__dirname, 'window', file)

	return net.fetch(pathToFileURL(filePath).href)
}

async function callServer(event, method, route, body, token) {
	const headers = { 'Content-Type': 'application/json' }

	if (token) {
		headers.Authorization = `Bearer ${token}`
	}

	try {
		const response = await fetch(SERVER_URL + route, { method, headers, body: JSON.stringify(body) })
		const data = response.status === 204 ? null : await response.json()

		return { status: response.status, data }
	}
	catch (error) {
		console.error('Request failed:', error)

		return { status: 0, data: { error: 'Cannot reach the server' } }
	}
}

main()