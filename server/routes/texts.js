const { db } = require('../db')
const { sendJSON, getSessionUser } = require('../utils')
const { findVisiblePack } = require('./packs')
const { isLevelUnlocked } = require('./results')

const MODES = ['text', 'words']
const WORD_COUNT = 25

const textsCollection = db.collection('texts')
const levelsCollection = db.collection('levels')

async function getText(message, response, url) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const packId = url.searchParams.get('pack')
	const mode = url.searchParams.get('mode') || 'text'

	if (!packId) {
		return sendJSON(response, 400, { error: 'Missing pack' })
	}

	if (!MODES.includes(mode)) {
		return sendJSON(response, 400, { error: `Mode must be one of: ${MODES.join(', ')}` })
	}

	const pack = await findVisiblePack(packId, user)

	if (!pack) {
		return sendJSON(response, 404, { error: 'Pack not found' })
	}

	const texts = await textsCollection.find({ packId: pack._id }).toArray()

	if (texts.length === 0) {
		return sendJSON(response, 404, { error: 'This pack has no texts' })
	}

	const content = mode === 'words'
		? randomWords(texts, WORD_COUNT)
		: randomItem(texts).content

	return sendJSON(response, 200, {
		content,
		packId: pack._id,
		language: pack.language,
		mode,
		wordCount: content.split(/\s+/).length
	})
}

async function getLevelText(message, response, url) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const level = Number(url.searchParams.get('level'))

	if (!Number.isInteger(level) || level < 1) {
		return sendJSON(response, 400, { error: 'Level must be a positive whole number' })
	}

	const levelText = await levelsCollection.findOne({ level }, { projection: { _id: 0 } })

	if (!levelText) {
		return sendJSON(response, 404, { error: 'Level not found' })
	}

	if (!await isLevelUnlocked(level, user._id)) {
		return sendJSON(response, 403, { error: 'Finish the previous level to unlock this one' })
	}

	return sendJSON(response, 200, levelText)
}

function randomWords(texts, count) {
	const words = [...new Set(texts.flatMap(({ content }) => content.toLowerCase().match(/\p{L}+/gu) ?? []))]
	const picked = []

	for (let i = 0; i < count; i++) {
		picked.push(randomItem(words))
	}

	return picked.join(' ')
}

function randomItem(items) {
	return items[Math.floor(Math.random() * items.length)]
}

module.exports = { getText, getLevelText }
