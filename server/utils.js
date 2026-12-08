const crypto = require('crypto')

function sendJSON(response, statusCode, data) {
	response.writeHead(statusCode, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
	const passwordHash = crypto.scryptSync(password, salt, 64).toString('hex')
	
	return { passwordHash, salt }
}

module.exports = { 
	sendJSON, 
	hashPassword 
}
