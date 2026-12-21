const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
	register: user => callEndpoint('POST', '/api/auth/register', user),
	login: user => callEndpoint('POST', '/api/auth/login', user),
	logout: () => callEndpoint('POST', '/api/auth/logout'),
	getMe: () => callEndpoint('GET', '/api/auth/me'),
	listPacks: () => callEndpoint('GET', '/api/packs'),
	getText: (pack, mode) => callEndpoint('GET', `/api/texts?${new URLSearchParams({ pack, mode })}`),
	getLevelText: level => callEndpoint('GET', `/api/texts/level?${new URLSearchParams({ level })}`)
})

function callEndpoint(method, route, body) {
	return ipcRenderer.invoke('api', method, route, body, localStorage.getItem('token'))
}
