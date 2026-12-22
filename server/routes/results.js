const { ObjectId } = require('mongodb')
const { db } = require('../db')
const { sendJSON, readJSON, getSessionUser } = require('../utils')
const { findVisiblePack } = require('./packs')
const { validateKeyStats, recordKeyStats } = require('./keystats')

const MODES = ['text', 'words']
const MAX_DURATION_MS = 60 * 60 * 1000

const resultsCollection = db.collection('results')
const levelsCollection = db.collection('levels')
const racesCollection = db.collection('races')

async function saveResult(message, response) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const body = await readJSON(message)
	const error = validateCounts(body) ?? validateKeyStats(body.keyStats, body) ?? validateReplay(body)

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

	const recording = toRecording(body, source.level)
	const ghost = body.ghostId === undefined ? null : await findGhost(body.ghostId, user)

	if (body.ghostId !== undefined && (!ghost || ghost.content !== recording.content)) {
		return sendJSON(response, 400, { error: 'That run cannot be raced with this text' })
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
		await insertResult(result, body.keyStats, recording)
		await recordKeyStats(user._id, body.keyStats)

		if (ghost) result.race = await saveRace(user._id, ghost, result)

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

	await insertResult(result, body.keyStats, recording)
	await recordKeyStats(user._id, body.keyStats)

	if (ghost) result.race = await saveRace(user._id, ghost, result)

	return sendJSON(response, 201, {
		...result,
		name: source.level.name ?? null,
		goals,
		goalsMet,
		newBest: previous !== undefined && result.wpm > previous.wpm,
		nextLevel: next && await isLevelUnlocked(next.level, user._id) ? next.level : null
	})
}

async function insertResult(result, keyStats, recording) {
	const document = { ...result, ...recording }

	if (keyStats) {
		document.keyStats = {
			keys: keyStats.keys.map(({ key, hits, misses }) => ({ key, hits, misses })),
			slips: keyStats.slips.map(({ key, struck, count }) => ({ key, struck, count }))
		}
	}

	await resultsCollection.insertOne(document)
	result._id = document._id
	result.raceable = recording.replay !== undefined
}

async function saveRace(userId, ghost, result) {
	const won = result.correctChars / result.durationMs > ghost.correctChars / ghost.durationMs

	await racesCollection.insertOne({
		userId,
		ghostResultId: ghost._id,
		resultId: result._id,
		won,
		createdAt: result.createdAt
	})

	return { won, ghostWpm: ghost.wpm }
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

	const { content, replay, ...stats } = result
	const document = await findSourceDocument(result, user)

	return sendJSON(response, 200, { ...stats, name: document?.name ?? null, raceable: replay !== undefined })
}

function findSourceDocument({ source, level, packId }, user) {
	return source === 'level'
		? levelsCollection.findOne({ level })
		: findVisiblePack(String(packId), user)
}

async function findGhost(id, user) {
	const ghost = ObjectId.isValid(id)
		? await resultsCollection.findOne({ _id: new ObjectId(id), replay: { $exists: true } }, { projection: { keyStats: 0 } })
		: null

	if (!ghost) return null

	const document = await findSourceDocument(ghost, user)

	// private packs stay private, and a level whose text has changed can no longer be raced
	if (!document || (ghost.source === 'level' && document.content !== ghost.content)) return null

	return { ...ghost, name: document.name ?? null }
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
				attempts: { $sum: 1 },
				raceable: { $max: { $isArray: '$replay' } }
			}
		}
	]).toArray()

	const bestByLevel = new Map(best.map(({ _id, ...stats }) => [_id, stats]))

	return sendJSON(response, 200, levels.map((level, index) => ({
		...level,
		completed: bestByLevel.get(level.level)?.bestStars > 0,
		unlocked: index === 0 || bestByLevel.get(levels[index - 1].level)?.bestStars > 0,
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

	// a level only opens once the one before it was passed with at least one star
	return await resultsCollection.countDocuments({ userId, source: 'level', level: previous.level, stars: { $gt: 0 } }, { limit: 1 }) > 0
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

function validateReplay({ replay, keystrokes, durationMs }) {
	if (replay === undefined) return

	if (!Array.isArray(replay) || replay.length !== keystrokes) {
		return 'replay needs one entry per keystroke'
	}

	const valid = replay.every((entry, index) =>
		typeof entry?.key === 'string' && entry.key.length === 1
		&& Number.isInteger(entry.ms) && entry.ms >= (replay[index - 1]?.ms ?? 0) && entry.ms <= durationMs)

	if (!valid) {
		return 'Each replay entry needs the character typed and its time, in order'
	}
}

function toRecording({ replay, text }, level) {
	const content = level ? level.content : text

	// timed levels are cut off, so there is no finished run to race
	if (level?.timeLimit || !replay || typeof content !== 'string' || content.length !== replay.length) return {}

	return { content, replay: replay.map(({ key, ms }) => ({ key, ms })) }
}

function computeStats({ durationMs, keystrokes, mistakes, correctChars }) {
	return {
		wpm: Math.round(correctChars / 5 / (durationMs / 60000)),
		accuracy: Math.round((keystrokes - mistakes) / keystrokes * 100)
	}
}

module.exports = { saveResult, getResult, listLevels, getSummary, countStars, findGhost, isLevelUnlocked }
