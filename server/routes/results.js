const { ObjectId } = require('mongodb')
const { db } = require('../db')
const { sendJSON, readJSON, getSessionUser } = require('../utils')
const { findVisiblePack } = require('./packs')
const { validateKeyStats, recordKeyStats } = require('./keystats')

const MODES = ['text', 'words']
const MAX_DURATION_MS = 60 * 60 * 1000

const resultsCollection = db.collection('results')
const levelsCollection = db.collection('levels')

async function saveResult(message, response) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const body = await readJSON(message)
	const error = validateCounts(body) ?? validateKeyStats(body.keyStats, body)

	if (error) {
		return sendJSON(response, 400, { error })
	}

	const source = await findSource(body, user)

	if (source.error) {
		return sendJSON(response, source.status, { error: source.error })
	}

	const { durationMs, keystrokes, mistakes, correctChars } = body
	const timeLimit = source.level?.timeLimit

	if (timeLimit && durationMs > timeLimit * 1000) {
		return sendJSON(response, 400, { error: `This level ends after ${timeLimit} seconds` })
	}

	const result = {
		userId: user._id,
		...source.fields,
		durationMs,
		keystrokes,
		mistakes,
		correctChars,
		...computeStats(body),
		createdAt: new Date()
	}

	if (!source.level) {
		await insertResult(result, body.keyStats)
		await recordKeyStats(user._id, body.keyStats)
		return sendJSON(response, 201, result)
	}

	const goals = source.level.goals ?? []
	const goalsMet = goals.map(({ stat, min }) => result[stat] >= min)
	result.stars = goalsMet.filter(Boolean).length

	const [previous] = await resultsCollection
		.find({ userId: user._id, source: 'level', level: result.level })
		.sort({ wpm: -1 })
		.limit(1)
		.toArray()

	const next = await levelsCollection.findOne(
		{ level: { $gt: result.level } },
		{ sort: { level: 1 }, projection: { level: 1 } }
	)

	await insertResult(result, body.keyStats)
	await recordKeyStats(user._id, body.keyStats)

	return sendJSON(response, 201, {
		...result,
		name: source.level.name ?? null,
		goals,
		goalsMet,
		newBest: previous !== undefined && result.wpm > previous.wpm,
		nextLevel: next?.level ?? null
	})
}

async function insertResult(result, keyStats) {
	const document = { ...result }

	if (keyStats) {
		document.keyStats = {
			keys: keyStats.keys.map(({ key, hits, misses }) => ({ key, hits, misses })),
			slips: keyStats.slips.map(({ key, struck, count }) => ({ key, struck, count }))
		}
	}

	await resultsCollection.insertOne(document)
	result._id = document._id
}

async function getResult(message, response, url, params) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const result = ObjectId.isValid(params.id)
		? await resultsCollection.findOne({ _id: new ObjectId(params.id), userId: user._id }, { projection: { keyStats: 0 } })
		: null

	if (!result) {
		return sendJSON(response, 404, { error: 'Result not found' })
	}

	return sendJSON(response, 200, { ...result, name: await findSourceName(result, user) })
}

async function findSourceName({ source, level, packId }, user) {
	const document = source === 'level'
		? await levelsCollection.findOne({ level })
		: await findVisiblePack(String(packId), user)

	return document?.name ?? null
}

async function listLevels(message, response) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const levels = await levelsCollection
		.find({}, { projection: { _id: 0, level: 1, name: 1, wordCount: 1, goals: 1, timeLimit: 1 } })
		.sort({ level: 1 })
		.toArray()

	const best = await resultsCollection.aggregate([
		{ $match: { userId: user._id, source: 'level' } },
		{
			$group: {
				_id: '$level',
				bestWpm: { $max: '$wpm' },
				bestAccuracy: { $max: '$accuracy' },
				bestStars: { $max: '$stars' },
				attempts: { $sum: 1 }
			}
		}
	]).toArray()

	const bestByLevel = new Map(best.map(({ _id, ...stats }) => [_id, stats]))

	return sendJSON(response, 200, levels.map((level, index) => ({
		...level,
		completed: bestByLevel.has(level.level),
		unlocked: index === 0 || bestByLevel.has(levels[index - 1].level),
		...bestByLevel.get(level.level)
	})))
}

async function isLevelUnlocked(level, userId) {
	const previous = await levelsCollection.findOne(
		{ level: { $lt: level } },
		{ sort: { level: -1 }, projection: { level: 1 } }
	)

	if (!previous) {
		return true
	}

	return await resultsCollection.countDocuments({ userId, source: 'level', level: previous.level }, { limit: 1 }) > 0
}

async function getSummary(message, response) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const [totals] = await resultsCollection.aggregate([
		{ $match: { userId: user._id } },
		{
			$group: {
				_id: null,
				tests: { $sum: 1 },
				avgWpm: { $avg: '$wpm' },
				bestWpm: { $max: '$wpm' },
				keystrokes: { $sum: '$keystrokes' },
				mistakes: { $sum: '$mistakes' },
				durationMs: { $sum: '$durationMs' }
			}
		}
	]).toArray()

	const levelsCompleted = (await resultsCollection.distinct('level', { userId: user._id, source: 'level' })).length
	const stars = await countStars(user._id)
	const streakDays = await countStreakDays(user._id)

	if (!totals) {
		return sendJSON(response, 200, { tests: 0, avgWpm: 0, bestWpm: 0, accuracy: 0, durationMs: 0, levelsCompleted, streakDays, ...stars })
	}

	const accuracy = totals.keystrokes > 0
		? Math.round((totals.keystrokes - totals.mistakes) / totals.keystrokes * 100)
		: 0

	return sendJSON(response, 200, {
		tests: totals.tests,
		avgWpm: Math.round(totals.avgWpm),
		bestWpm: totals.bestWpm,
		accuracy,
		durationMs: totals.durationMs,
		levelsCompleted,
		streakDays,
		...stars
	})
}

async function countStreakDays(userId) {
	const days = new Set(await resultsCollection.distinct('createdAt', { userId })
		.then(dates => dates.map(date => date.toISOString().slice(0, 10))))

	const day = new Date()
	if (!days.has(day.toISOString().slice(0, 10))) {
		day.setUTCDate(day.getUTCDate() - 1)
	}

	let streak = 0
	while (days.has(day.toISOString().slice(0, 10))) {
		streak++
		day.setUTCDate(day.getUTCDate() - 1)
	}

	return streak
}

async function countStars(userId, before) {
	const [earned] = await resultsCollection.aggregate([
		{ $match: { userId, source: 'level', ...(before && { createdAt: { $lt: before } }) } },
		{ $group: { _id: '$level', stars: { $max: '$stars' } } },
		{ $group: { _id: null, stars: { $sum: '$stars' } } }
	]).toArray()

	const [possible] = await levelsCollection.aggregate([
		{ $group: { _id: null, stars: { $sum: { $size: { $ifNull: ['$goals', []] } } } } }
	]).toArray()

	return { stars: earned?.stars ?? 0, maxStars: possible?.stars ?? 0 }
}

async function findSource({ level, pack, mode = 'text' }, user) {
	if (level !== undefined) {
		if (!Number.isInteger(level) || level < 1) {
			return { status: 400, error: 'Level must be a positive whole number' }
		}

		const levelDocument = await levelsCollection.findOne({ level })

		if (!levelDocument) {
			return { status: 404, error: 'Level not found' }
		}

		if (!await isLevelUnlocked(level, user._id)) {
			return { status: 403, error: 'Finish the previous level to unlock this one' }
		}

		return { fields: { source: 'level', level }, level: levelDocument }
	}

	if (pack !== undefined) {
		if (!MODES.includes(mode)) {
			return { status: 400, error: `Mode must be one of: ${MODES.join(', ')}` }
		}

		const visiblePack = typeof pack === 'string' ? await findVisiblePack(pack, user) : null

		if (!visiblePack) {
			return { status: 404, error: 'Pack not found' }
		}

		return { fields: { source: 'pack', packId: visiblePack._id, mode } }
	}

	return { status: 400, error: 'A result needs a level or a pack' }
}

function validateCounts({ durationMs, keystrokes, mistakes, correctChars }) {
	const counts = [durationMs, keystrokes, mistakes, correctChars]

	if (counts.some(count => !Number.isInteger(count) || count < 0)) {
		return 'durationMs, keystrokes, mistakes and correctChars must be whole numbers'
	}

	if (durationMs === 0 || durationMs > MAX_DURATION_MS) {
		return 'durationMs must be between 1 ms and 1 hour'
	}

	if (keystrokes === 0 || mistakes > keystrokes || correctChars > keystrokes) {
		return 'Counts do not add up'
	}
}

function computeStats({ durationMs, keystrokes, mistakes, correctChars }) {
	return {
		wpm: Math.round(correctChars / 5 / (durationMs / 60000)),
		accuracy: Math.round((keystrokes - mistakes) / keystrokes * 100)
	}
}

module.exports = { saveResult, getResult, listLevels, getSummary, countStars, isLevelUnlocked }
