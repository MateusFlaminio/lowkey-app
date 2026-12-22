const { db } = require('../db')
const { sendJSON, getSessionUser } = require('../utils')
const { isTimeZone } = require('./stats')
const { findVisiblePack } = require('./packs')

const RANGES = ['week', 'month', 'all']
const MIN_ACCURACY = 90
const PODIUM_SIZE = 3
const PAGE_SIZE = 10
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const PICKER_PACKS = 6

const resultsCollection = db.collection('results')
const usersCollection = db.collection('users')
const packsCollection = db.collection('packs')

// GET /api/leaderboard?range=week|month|all&page=1&timeZone=Europe/Lisbon[&pack=<id>]
// ranks every writer by their best run in the range; runs under 90% accuracy don't count, ties go to accuracy
async function getLeaderboard(message, response, url) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const range = url.searchParams.get('range') ?? 'week'
	const timeZone = url.searchParams.get('timeZone') || 'UTC'
	const requestedPage = Number(url.searchParams.get('page') ?? 1)

	if (!RANGES.includes(range)) {
		return sendJSON(response, 400, { error: `range must be one of: ${RANGES.join(', ')}` })
	}

	if (!isTimeZone(timeZone)) {
		return sendJSON(response, 400, { error: 'timeZone must be a valid IANA time zone' })
	}

	if (!Number.isInteger(requestedPage) || requestedPage < 1) {
		return sendJSON(response, 400, { error: 'page must be a positive whole number' })
	}

	const packId = url.searchParams.get('pack')
	const pack = packId ? await findVisiblePack(packId, user) : null

	if (packId && !pack) {
		return sendJSON(response, 404, { error: 'Pack not found' })
	}

	const since = rangeStart(range, timeZone, new Date())
	const ranking = await rankBestRuns({
		...(since && { createdAt: { $gte: since } }),
		...(pack && { source: 'pack', packId: pack._id })
	})
	const entries = ranking.map((best, index) => toEntry(best, index + 1, user._id))

	const pages = Math.max(1, Math.ceil(Math.max(0, entries.length - PODIUM_SIZE) / PAGE_SIZE))
	const page = Math.min(requestedPage, pages)
	const start = PODIUM_SIZE + (page - 1) * PAGE_SIZE

	const podium = entries.slice(0, PODIUM_SIZE)
	const rows = entries.slice(start, start + PAGE_SIZE)
	const me = entries.find(entry => entry.you) ?? null

	await addNames([...podium, ...rows, me].filter(Boolean))

	return sendJSON(response, 200, {
		range,
		pack: pack && { _id: pack._id, name: pack.name },
		total: entries.length,
		page,
		pages,
		podium,
		rows,
		me
	})
}

// GET /api/leaderboard/packs: the most raced packs the writer can see, for the pack picker
async function listBoardPacks(message, response) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const [packs, runs] = await Promise.all([
		packsCollection.find({ $or: [{ isPublic: true }, { ownerId: user._id }] }, { projection: { name: 1 } }).toArray(),
		resultsCollection.aggregate([
			{ $match: { source: 'pack' } },
			{ $group: { _id: '$packId', runs: { $sum: 1 } } }
		]).toArray()
	])

	const runsByPack = new Map(runs.map(({ _id, runs }) => [String(_id), runs]))

	const popular = packs
		.map(({ _id, name }) => ({ _id, name, runs: runsByPack.get(String(_id)) ?? 0 }))
		.sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name))
		.slice(0, PICKER_PACKS)

	return sendJSON(response, 200, popular)
}

// each writer's single best run, then writers sorted by it
function rankBestRuns(match) {
	return resultsCollection.aggregate([
		{ $match: { ...match, keystrokes: { $gt: 0 } } },
		{
			$set: {
				exactAccuracy: { $multiply: [{ $divide: [{ $subtract: ['$keystrokes', '$mistakes'] }, '$keystrokes'] }, 100] }
			}
		},
		{ $match: { exactAccuracy: { $gte: MIN_ACCURACY } } },
		{ $sort: { wpm: -1, exactAccuracy: -1, createdAt: 1 } },
		{
			$group: {
				_id: '$userId',
				wpm: { $first: '$wpm' },
				accuracy: { $first: '$exactAccuracy' },
				createdAt: { $first: '$createdAt' }
			}
		},
		{ $sort: { wpm: -1, accuracy: -1, createdAt: 1, _id: 1 } }
	]).toArray()
}

function toEntry({ _id, wpm, accuracy }, rank, userId) {
	return {
		rank,
		userId: _id,
		wpm,
		accuracy: Math.round(accuracy * 10) / 10,
		you: _id.equals(userId)
	}
}

async function addNames(entries) {
	const users = await usersCollection
		.find({ _id: { $in: entries.map(({ userId }) => userId) } }, { projection: { name: 1, username: 1 } })
		.toArray()

	const byId = new Map(users.map(user => [String(user._id), user]))

	for (const entry of entries) {
		const owner = byId.get(String(entry.userId))
		entry.name = owner?.name ?? owner?.username ?? 'Unknown writer'
		entry.username = owner?.username ?? null
	}
}

// the week starts Monday 00:00 and the month on the 1st, both in the writer's own time zone
function rangeStart(range, timeZone, now) {
	if (range === 'all') return null

	const parts = dateParts(now, timeZone, { weekday: 'short' })
	const daysBack = range === 'week' ? WEEKDAYS.indexOf(parts.weekday) : parts.day - 1

	return zonedMidnight(parts.year, parts.month, parts.day - daysBack, timeZone)
}

function zonedMidnight(year, month, day, timeZone) {
	const asUtc = Date.UTC(year, month - 1, day)
	const firstGuess = asUtc - zoneOffset(asUtc, timeZone)

	// a second pass settles days where daylight saving changes the offset
	return new Date(asUtc - zoneOffset(firstGuess, timeZone))
}

function zoneOffset(time, timeZone) {
	const { year, month, day, hour, minute, second } = dateParts(new Date(time), timeZone, {
		hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23'
	})

	return Date.UTC(year, month - 1, day, hour, minute, second) - Math.floor(time / 1000) * 1000
}

function dateParts(date, timeZone, extra) {
	const format = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', ...extra })

	return Object.fromEntries(format.formatToParts(date)
		.filter(({ type }) => type !== 'literal')
		.map(({ type, value }) => [type, type === 'weekday' ? value : Number(value)]))
}

module.exports = { getLeaderboard, listBoardPacks }
