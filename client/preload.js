const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
	register: (username, password) => callEndpoint('POST', '/api/auth/register', { username, password }),
	login: (username, password) => callEndpoint('POST', '/api/auth/login', { username, password }),
	logout: () => callEndpoint('POST', '/api/auth/logout'),
	getMe: () => callEndpoint('GET', '/api/auth/me')
})

function callEndpoint(method, route, body) {
	return ipcRenderer.invoke('api', method, route, body, localStorage.getItem('token'))
}
