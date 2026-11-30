const health = require('./health')
const { sendJSON } = require('../utils')

// each key is "METHOD /path"
module.exports = {
	'GET /api/health': health.getHealth
}
