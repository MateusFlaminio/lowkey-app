const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
	register: user => callEndpoint('POST', '/api/auth/register', user),
	login: user => callEndpoint('POST', '/api/auth/login', user),
	logout: () => callEndpoint('POST', '/api/auth/logout'),
	getMe: () => callEndpoint('GET', '/api/auth/me')
})

function callEndpoint(method, route, body) {
	return ipcRenderer.invoke('api', method, route, body, localStorage.getItem('token'))
}
