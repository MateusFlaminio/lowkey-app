const { app, ipcMain, BrowserWindow } = require('electron')
const path = require('path')

const SERVER_URL = process.env.SERVER_URL || 'http://localhost:3000'

async function main() {
	await app.whenReady()

	const window = new BrowserWindow({
		webPreferences: {
			preload: path.join(__dirname, 'preload.js')
		},
		width: 1280,
		height: 720,
		titleBarStyle: 'hidden',
		titleBarOverlay: true
	})

	ipcMain.handle('api', callServer)

	window.on('closed', () => app.quit())
	window.loadFile('window/index.html')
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