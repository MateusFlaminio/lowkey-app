const { db } = require('../db')
const { sendJSON, getSessionUser } = require('../utils')
const { MIN_ATTEMPTS } = require('./keystats')

const TARGET_COUNT = 5
const DRILL_WORDS = 20

const keyStatsCollection = db.collection('keyStats')
const textsCollection = db.collection('texts')


async function getDrill(message, response, url) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const language = url.searchParams.get('language')
	const words = await getWords(language)

	let targets = withWords(await getWeakest(user._id, 'pair'), words)
	if (targets.length === 0) {
		targets = withWords(await getWeakest(user._id, 'key'), words)
	}

	if (targets.length === 0) {
		return sendJSON(response, 404, { error: 'Not enough data yet, take a few tests first' })
	}

	const content = buildText(targets)

	return sendJSON(response, 200, { content, targets: targets.map(({ key }) => key) })
}

async function getWeakest(userId, type) {
	const stats = await keyStatsCollection.find({ userId, type }).toArray()

	return stats
		.filter(({ hits, misses }) => hits + misses >= MIN_ATTEMPTS)
		.map(({ key, hits, misses, totalMs }) => ({
			key,
			missRate: misses / (hits + misses),
			avgMs: hits > 0 ? totalMs / hits : 0
		}))
		.toSorted((a, b) => b.missRate - a.missRate || b.avgMs - a.avgMs)
		.slice(0, TARGET_COUNT)
}

async function getWords(language) {
	const filter = language ? { language } : {}
	const texts = await textsCollection.find(filter).toArray()
	const words = new Set()
	const wordRegex = /\p{L}+/gu

	for (const { content } of texts) {
		for (const word of content.toLowerCase().match(wordRegex) ?? []) {
			words.add(word)
		}
	}

	return [...words]
}

function withWords(weakest, words) {
	return weakest
		.map(({ key }) => ({ key, words: words.filter(word => word.includes(key)) }))
		.filter(target => target.words.length > 0)
}

function buildText(targets) {
	const picked = []

	for (let i = 0; i < DRILL_WORDS; i++) {
		const { words } = targets[i % targets.length]
		picked.push(words[Math.floor(Math.random() * words.length)])
	}

	return picked.join(' ')
}

module.exports = { getDrill }
