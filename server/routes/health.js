const { sendJSON } = require('../utils')

function getHealth(message, response) {
	sendJSON(response, 200, { status: 'ok' })
}

module.exports = { getHealth }
