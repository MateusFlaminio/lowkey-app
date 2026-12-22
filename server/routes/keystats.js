const { db } = require('../db')
const { sendJSON, getSessionUser } = require('../utils')

const MIN_ATTEMPTS = 5
const MAX_ENTRIES = 500
const DEFAULT_LIMIT = 5
const MAX_LIMIT = 50

const keyStatsCollection = db.collection('keyStats')
// documents in keyStats, one per user and:
//   { type: 'key',  key: 'e',  hits, misses, totalMs }  a single key
//   { type: 'pair', key: 'th', hits, misses, totalMs }  a letter pair, scored on its second letter
//   { type: 'slip', key: 'e', struck: 'r', count }      meant e, struck r
// totalMs only adds up the time of hits, so totalMs / hits is the average time to strike it


async function getKeyStats(message, response, url) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const limit = Number(url.searchParams.get('limit') ?? DEFAULT_LIMIT)

	if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
		return sendJSON(response, 400, { error: `limit must be a whole number from 1 to ${MAX_LIMIT}` })
	}

	const [keys, pairs, slips] = await Promise.all([
		getMostMissed(user._id, 'key', limit),
		getMostMissed(user._id, 'pair', limit),
		keyStatsCollection
			.find({ userId: user._id, type: 'slip' }, { projection: { _id: 0, key: 1, struck: 1, count: 1 } })
			.sort({ count: -1, key: 1 })
			.limit(limit)
			.toArray()
	])

	return sendJSON(response, 200, { keys, pairs, slips })
}

async function getMostMissed(userId, type, limit) {
	const stats = await keyStatsCollection.find({ userId, type, misses: { $gt: 0 } }).toArray()

	return stats
		.filter(({ hits, misses }) => hits + misses >= MIN_ATTEMPTS)
		.map(({ key, hits, misses }) => ({ key, hits, misses, rate: misses / (hits + misses) }))
		.toSorted((a, b) => b.rate - a.rate || b.misses - a.misses)
		.slice(0, limit)
}

function validateKeyStats(keyStats, { keystrokes, mistakes }) {
	if (keyStats === undefined) return

	const { keys, pairs, slips } = keyStats ?? {}

	if (![keys, pairs, slips].every(list => Array.isArray(list) && list.length <= MAX_ENTRIES)) {
		return `keyStats needs keys, pairs and slips lists of at most ${MAX_ENTRIES} entries`
	}

	const scored = (length, { key, hits, misses, totalMs }) =>
		isChars(key, length) && [hits, misses, totalMs].every(isCount) && hits + misses > 0

	if (!keys.every(entry => scored(1, entry)) || !pairs.every(entry => scored(2, entry))) {
		return 'Each key and pair needs its characters and whole hits, misses and totalMs'
	}

	if (!slips.every(({ key, struck, count }) => isChars(key, 1) && isChars(struck, 1) && key !== struck && isCount(count) && count > 0)) {
		return 'Each slip needs the key meant, a different key struck and a count'
	}

	if (hasDuplicates(keys.map(({ key }) => key)) || hasDuplicates(pairs.map(({ key }) => key))
		|| hasDuplicates(slips.map(({ key, struck }) => `${key}\n${struck}`))) {
		return 'keyStats lists a key twice'
	}

	const sum = (list, count) => list.reduce((total, entry) => total + count(entry), 0)

	if (sum(keys, ({ hits, misses }) => hits + misses) !== keystrokes
		|| sum(keys, ({ misses }) => misses) !== mistakes
		|| sum(slips, ({ count }) => count) !== mistakes
		|| sum(pairs, ({ hits, misses }) => hits + misses) > keystrokes) {
		return 'keyStats does not add up to the keystrokes and mistakes'
	}
}

async function recordKeyStats(userId, keyStats) {
	if (!keyStats) return

	const scoredUpdates = (type, list) => list.map(({ key, hits, misses, totalMs }) => ({
		updateOne: {
			filter: { userId, type, key },
			update: { $inc: { hits, misses, totalMs } },
			upsert: true
		}
	}))

	const operations = [
		...scoredUpdates('key', keyStats.keys),
		...scoredUpdates('pair', keyStats.pairs),
		...keyStats.slips.map(({ key, struck, count }) => ({
			updateOne: {
				filter: { userId, type: 'slip', key, struck },
				update: { $inc: { count } },
				upsert: true
			}
		}))
	]

	if (operations.length > 0) {
		await keyStatsCollection.bulkWrite(operations, { ordered: false })
	}
}

function isChars(text, length) {
	return typeof text === 'string' && [...text].length === length
}

function isCount(value) {
	return Number.isInteger(value) && value >= 0
}

function hasDuplicates(list) {
	return new Set(list).size !== list.length
}

module.exports = { MIN_ATTEMPTS, getKeyStats, validateKeyStats, recordKeyStats }
