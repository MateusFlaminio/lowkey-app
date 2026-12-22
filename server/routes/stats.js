const { db } = require('../db')
const { sendJSON, getSessionUser } = require('../utils')
const { countStars } = require('./results')
const { MIN_ATTEMPTS } = require('./keystats')

const RANGES = ['week', 'all']
const DAY_MS = 24 * 60 * 60 * 1000
const WEEK_DAYS = 7
const MAX_BARS = 16
const SLIPS_SHOWN = 4
const FIRST_SITTINGS = 5

const resultsCollection = db.collection('results')
const keyStatsCollection = db.collection('keyStats')

async function getStats(message, response, url) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const range = url.searchParams.get('range') ?? 'week'
	const timeZone = url.searchParams.get('timeZone') || 'UTC'

	if (!RANGES.includes(range)) {
		return sendJSON(response, 400, { error: `range must be one of: ${RANGES.join(', ')}` })
	}

	if (!isTimeZone(timeZone)) {
		return sendJSON(response, 400, { error: 'timeZone must be a valid IANA time zone' })
	}

	const now = new Date()
	const since = range === 'week' ? new Date(now - WEEK_DAYS * DAY_MS) : null
	const match = { userId: user._id, ...(since && { createdAt: { $gte: since } }) }

	const [results, earlier, keys, slips, stars, starsBefore] = await Promise.all([
		findResults(match),
		since
			? findResults({ userId: user._id, createdAt: { $gte: new Date(since - WEEK_DAYS * DAY_MS), $lt: since } })
			: null,
		since ? sumRecentKeys(match) : findAllKeys(user._id),
		since ? sumRecentSlips(match) : findAllSlips(user._id),
		countStars(user._id),
		since ? countStars(user._id, since) : null
	])

	const totals = summarize(results)
	const baseline = since ? earlier : results.length > FIRST_SITTINGS ? results.slice(0, FIRST_SITTINGS) : []
	const toDay = dayFormatter(timeZone)

	return sendJSON(response, 200, {
		range,
		...totals,
		comparison: baseline.length > 0 ? pick(summarize(baseline), 'avgWpm', 'accuracy') : null,
		firstSitting: range === 'all' ? results[0]?.createdAt ?? null : null,
		stars: stars.stars,
		maxStars: stars.maxStars,
		starsGained: starsBefore ? stars.stars - starsBefore.stars : null,
		bars: since ? dailyBars(results, now, toDay) : spreadBars(results, now, toDay),
		keys,
		slips,
		minAttempts: MIN_ATTEMPTS
	})
}

function findResults(filter) {
	return resultsCollection
		.find(filter, { projection: { _id: 0, wpm: 1, keystrokes: 1, mistakes: 1, durationMs: 1, createdAt: 1 } })
		.sort({ createdAt: 1 })
		.toArray()
}

function summarize(results) {
	const sum = field => results.reduce((total, result) => total + result[field], 0)
	const keystrokes = sum('keystrokes')
	const mistakes = sum('mistakes')

	return {
		sittings: results.length,
		keystrokes,
		durationMs: sum('durationMs'),
		avgWpm: results.length > 0 ? Math.round(sum('wpm') / results.length) : 0,
		bestWpm: results.reduce((best, { wpm }) => Math.max(best, wpm), 0),
		accuracy: keystrokes > 0 ? Math.round((keystrokes - mistakes) / keystrokes * 1000) / 10 : 0
	}
}

function dailyBars(results, now, toDay) {
	const days = Array.from({ length: WEEK_DAYS }, (_, index) =>
		toDay(new Date(now - (WEEK_DAYS - 1 - index) * DAY_MS)))

	const byDay = Map.groupBy(results, ({ createdAt }) => toDay(createdAt))

	return days.map(date => ({ date, wpm: average(byDay.get(date)) }))
}

function spreadBars(results, now, toDay) {
	if (results.length === 0) return []

	const first = results[0].createdAt.getTime()
	const span = now - first
	const count = Math.min(MAX_BARS, Math.floor(span / DAY_MS) + 1)
	const size = (span + 1) / count

	const buckets = Map.groupBy(results, ({ createdAt }) =>
		Math.min(count - 1, Math.floor((createdAt - first) / size)))

	return Array.from({ length: count }, (_, index) => ({
		date: toDay(new Date(first + index * size)),
		wpm: average(buckets.get(index))
	}))
}

function average(results) {
	if (!results?.length) return null

	return Math.round(results.reduce((total, { wpm }) => total + wpm, 0) / results.length)
}

function sumRecentKeys(match) {
	return resultsCollection.aggregate([
		{ $match: { ...match, keyStats: { $exists: true } } },
		{ $unwind: '$keyStats.keys' },
		{ $group: { _id: '$keyStats.keys.key', hits: { $sum: '$keyStats.keys.hits' }, misses: { $sum: '$keyStats.keys.misses' } } },
		{ $project: { _id: 0, key: '$_id', hits: 1, misses: 1 } }
	]).toArray()
}

function sumRecentSlips(match) {
	return resultsCollection.aggregate([
		{ $match: { ...match, keyStats: { $exists: true } } },
		{ $unwind: '$keyStats.slips' },
		{ $group: { _id: { key: '$keyStats.slips.key', struck: '$keyStats.slips.struck' }, count: { $sum: '$keyStats.slips.count' } } },
		{ $sort: { count: -1, '_id.key': 1 } },
		{ $limit: SLIPS_SHOWN },
		{ $project: { _id: 0, key: '$_id.key', struck: '$_id.struck', count: 1 } }
	]).toArray()
}

function findAllKeys(userId) {
	return keyStatsCollection
		.find({ userId, type: 'key' }, { projection: { _id: 0, key: 1, hits: 1, misses: 1 } })
		.toArray()
}

function findAllSlips(userId) {
	return keyStatsCollection
		.find({ userId, type: 'slip' }, { projection: { _id: 0, key: 1, struck: 1, count: 1 } })
		.sort({ count: -1, key: 1 })
		.limit(SLIPS_SHOWN)
		.toArray()
}

function dayFormatter(timeZone) {
	const format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })

	return date => format.format(date)
}

function isTimeZone(timeZone) {
	try {
		new Intl.DateTimeFormat('en', { timeZone })
		return true
	}
	catch {
		return false
	}
}

function pick(object, ...fields) {
	return Object.fromEntries(fields.map(field => [field, object[field]]))
}

module.exports = { getStats, isTimeZone }
