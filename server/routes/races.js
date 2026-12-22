const { db } = require('../db')
const { sendJSON, getSessionUser } = require('../utils')
const { findVisiblePack } = require('./packs')
const { findGhost } = require('./results')

const OTHER_RIVALS = 5
const NO_RUN = 'No recorded run to race yet'

const resultsCollection = db.collection('results')
const levelsCollection = db.collection('levels')
const usersCollection = db.collection('users')

// GET /api/races?level=<n> or ?pack=<id>: the run to race by default, your own best one first
async function findRace(message, response, url) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const filter = await sourceFilter(url.searchParams, user)
	const best = filter && (await findBestRun({ ...filter, userId: user._id }) ?? await findBestRun(filter))

	if (!best) {
		return sendJSON(response, 404, { error: NO_RUN })
	}

	return sendJSON(response, 200, { _id: best._id })
}

// GET /api/races/:id: the ghost's recorded run, and the other runs on the same text
async function getRace(message, response, url, params) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const ghost = await findGhost(params.id, user)

	if (!ghost) {
		return sendJSON(response, 404, { error: NO_RUN })
	}

	const rivals = await findRivals(ghost, user)

	return sendJSON(response, 200, { ...ghost, rivals })
}

async function sourceFilter(params, user) {
	if (params.has('level')) {
		const level = await levelsCollection.findOne({ level: Number(params.get('level')) })

		return level && { source: 'level', level: level.level, content: level.content }
	}

	const pack = await findVisiblePack(params.get('pack') ?? '', user)

	return pack && { source: 'pack', packId: pack._id }
}

function findBestRun(filter) {
	return resultsCollection.findOne(
		{ ...filter, replay: { $exists: true } },
		{ sort: { wpm: -1, createdAt: 1 }, projection: { _id: 1 } }
	)
}

// your best run and the best of the fastest other writers, always including the ghost itself
async function findRivals(ghost, user) {
	const { source, level, packId, content } = ghost

	const best = await resultsCollection.aggregate([
		{ $match: { source, ...(source === 'level' ? { level } : { packId }), content, replay: { $exists: true } } },
		{ $sort: { wpm: -1, createdAt: 1 } },
		{ $group: { _id: '$userId', runId: { $first: '$_id' }, wpm: { $first: '$wpm' }, createdAt: { $first: '$createdAt' } } },
		{ $sort: { wpm: -1, createdAt: 1 } }
	]).toArray()

	const runs = best.map(({ _id, runId, wpm, createdAt }) => ({ _id: runId, userId: _id, wpm, createdAt, best: true }))
	const yours = runs.filter(run => run.userId.equals(user._id))
	const others = runs.filter(run => !run.userId.equals(user._id)).slice(0, OTHER_RIVALS)
	const rivals = [...yours, ...others]

	if (!rivals.some(run => run._id.equals(ghost._id))) {
		rivals.push({ _id: ghost._id, userId: ghost.userId, wpm: ghost.wpm, createdAt: ghost.createdAt, best: false })
	}

	return addWriters(rivals, user)
}

async function addWriters(rivals, user) {
	const writers = await usersCollection
		.find({ _id: { $in: rivals.map(({ userId }) => userId) } }, { projection: { name: 1, username: 1 } })
		.toArray()

	const names = new Map(writers.map(writer => [String(writer._id), writer.name ?? writer.username]))

	return rivals.map(({ userId, ...run }) => ({
		...run,
		writer: names.get(String(userId)) ?? 'Unknown writer',
		you: userId.equals(user._id)
	}))
}

module.exports = { findRace, getRace }
