const crypto = require('crypto')
const { db } = require('../db')
const { sendJSON, readJSON, hashPassword, getTokenHash, hashToken, getSessionUser } = require('../utils')

const usersCollection = db.collection('users')
const sessionsCollection = db.collection('sessions')

async function register(message, response) {
	const { username, password } = await readJSON(message)
	const userRegex = /^\w{3,20}$/

	if (typeof username !== 'string' || !userRegex.test(username)) {
		return sendJSON(response, 400, { error: 'Username must have 3 to 20 letters, digits or _' })
	}

	if (typeof password !== 'string' || password.length < 6) {
		return sendJSON(response, 400, { error: 'Password must have at least 6 characters' })
	}

	const existingUser = await usersCollection.findOne({ username })
	if (existingUser) {
		return sendJSON(response, 409, { error: 'Username already taken' })
	}

	const { passwordHash, salt } = hashPassword(password)
	const user = { username, passwordHash, salt, friends: [] }

	await usersCollection.insertOne(user)

	return sendSession(response, 201, user)
}

async function login(message, response) {
	const { username, password } = await readJSON(message)

	if (typeof username !== 'string' || typeof password !== 'string') {
		return sendJSON(response, 400, { error: 'Username and password are required' })
	}

	const user = await usersCollection.findOne({ username })
	const passwordValid = user && hashPassword(password, user.salt).passwordHash === user.passwordHash

	if (!user || !passwordValid) {
		return sendJSON(response, 401, { error: 'Wrong username or password' })
	}

	return sendSession(response, 200, user)
}

async function logout(message, response) {
	await sessionsCollection.deleteOne({ tokenHash: getTokenHash(message) })

	response.writeHead(204).end()
}

async function getMe(message, response) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	return sendJSON(response, 200, user)
}

async function sendSession(response, statusCode, { _id, username }) {
	const token = crypto.randomBytes(32).toString('hex')

	await sessionsCollection.insertOne({
		tokenHash: hashToken(token),
		userId: _id,
		createdAt: new Date()
	})

	return sendJSON(response, statusCode, { token, user: { _id, username } })
}

module.exports = {
	register,
	login,
	logout,
	getMe
}
