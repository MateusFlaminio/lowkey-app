const { app, ipcMain, BrowserWindow } = require('electron')
const path = require('path')

async function main() {
	await app.whenReady()

	const window = new BrowserWindow({ 
		webPreferences: { 
			preload: path.join(__dirname, 'preload.js'), 
			contextIsolation: false 
		},
		width: 1280, 
		height: 720,
		titleBarStyle: 'hidden',
		titleBarOverlay: true
	})

	ipcMain.handle('get-app-path', () => app.getAppPath())

	window.on('closed', () => app.quit())
	window.loadFile('window/index.html')
}

main()