const crypto = require('crypto')
const { db } = require('./db')

function sendJSON(response, statusCode, data) {
	response.writeHead(statusCode, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
	const passwordHash = crypto.scryptSync(password, salt, 64).toString('hex')

	return { passwordHash, salt }
}

async function readJSON(message) {
	let body = ''
	message.setEncoding('utf8')

	for await (const chunk of message) {
		body += chunk
	}

	try {
		return JSON.parse(body) ?? {}
	}
	catch {
		return {}
	}
}

async function getSessionUser(message) {
	const tokenHash = getTokenHash(message)
	const session = await db.collection('sessions').findOne({ tokenHash })

	if (!session) {
		return null
	}

	return db.collection('users').findOne({ _id: session.userId }, { projection: { name: 1, username: 1 } })
}

function getTokenHash(message) {
	const token = message.headers.authorization?.replace('Bearer ', '') ?? ''

	return hashToken(token)
}

function hashToken(token) {
	return crypto.createHash('sha256').update(token).digest('hex')
}

module.exports = {
	sendJSON,
	readJSON,
	hashPassword,
	getTokenHash,
	hashToken,
	getSessionUser
}
