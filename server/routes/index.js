const health = require('./health')
const auth = require('./auth')
const drills = require('./drills')

// each key is "METHOD /path"
module.exports = {
	'GET /api/health': health.getHealth,
	'POST /api/auth/register': auth.register,
	'POST /api/auth/login': auth.login,
	'POST /api/auth/logout': auth.logout,
	'GET /api/auth/me': auth.getMe,
	'GET /api/drills': drills.getDrill
}
