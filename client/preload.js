const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
	register: user => callEndpoint('POST', '/api/auth/register', user),
	login: user => callEndpoint('POST', '/api/auth/login', user),
	logout: () => callEndpoint('POST', '/api/auth/logout'),
	getMe: () => callEndpoint('GET', '/api/auth/me'),
	listPacks: () => callEndpoint('GET', '/api/packs'),
	getPack: id => callEndpoint('GET', `/api/packs/${encodeURIComponent(id)}`),
	createPack: pack => callEndpoint('POST', '/api/packs', pack),
	updatePack: (id, pack) => callEndpoint('PUT', `/api/packs/${encodeURIComponent(id)}`, pack),
	deletePack: id => callEndpoint('DELETE', `/api/packs/${encodeURIComponent(id)}`),
	forkPack: id => callEndpoint('POST', `/api/packs/${encodeURIComponent(id)}/fork`),
	getText: (pack, mode) => callEndpoint('GET', `/api/texts?${new URLSearchParams({ pack, mode })}`),
	getLevelText: level => callEndpoint('GET', `/api/texts/level?${new URLSearchParams({ level })}`),
	listLevels: () => callEndpoint('GET', '/api/levels'),
	saveResult: result => callEndpoint('POST', '/api/results', result),
	getSummary: () => callEndpoint('GET', '/api/results/summary'),
	getResult: id => callEndpoint('GET', `/api/results/${encodeURIComponent(id)}`),
	findRace: source => callEndpoint('GET', `/api/races?${new URLSearchParams(source)}`),
	getRace: id => callEndpoint('GET', `/api/races/${encodeURIComponent(id)}`),
	getStats: range => callEndpoint('GET', `/api/stats?${new URLSearchParams({ range, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })}`),
	getLeaderboard: (range, page, pack) => callEndpoint('GET', `/api/leaderboard?${new URLSearchParams({ range, page, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...(pack && { pack }) })}`),
	listBoardPacks: () => callEndpoint('GET', '/api/leaderboard/packs'),
	getKeyStats: limit => callEndpoint('GET', `/api/keystats?${new URLSearchParams({ limit })}`),
	getDrill: language => callEndpoint('GET', `/api/drills?${new URLSearchParams({ language: language ?? '' })}`)
})

function callEndpoint(method, route, body) {
	return ipcRenderer.invoke('api', method, route, body, localStorage.getItem('token'))
}
