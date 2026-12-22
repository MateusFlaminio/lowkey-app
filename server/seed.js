const { client, db } = require('./db')
const { hashPassword } = require('./utils')
const { recordKeyStats } = require('./routes/keystats')
const { password, users, writers, packs, levels } = require('./seed-data.json')

const demoPassword = process.env.SEED_PASSWORD || password
const DAY_MS = 24 * 60 * 60 * 1000
const HISTORY_DAYS = 75
// days ago of each of demo's runs, oldest first: the last six in a row make a streak
const DEMO_DAYS = [27, 22, 18, 14, 12, 11, 9, 8, 7, 5, 4, 3, 2, 1, 0]
const DEMO_LEVELS = 9
const KEY_ROWS = ['qwertyuiop', 'asdfghjkl;', 'zxcvbnm,.']

async function seed() {
	await db.collection('users').createIndex({ username: 1 }, { unique: true }, undefined)
	await db.collection('texts').createIndex({ packId: 1 })
	await db.collection('levels').createIndex({ level: 1 }, { unique: true }, undefined)
	await db.collection('results').createIndex({ userId: 1, source: 1, level: 1 })
	await db.collection('results').createIndex({ userId: 1, createdAt: 1 })
	await db.collection('sessions').createIndex({ tokenHash: 1 })
	await db.collection('sessions').createIndex({ createdAt: 1 }, { expireAfterSeconds: 7 * 24 * 60 * 60 }, undefined)

	const userIds = {}

	for (const { name, username } of users) {
		userIds[username] = await findOrInsert(
			'users',
			{ username },
			{ name, ...hashPassword(demoPassword) }
		)
	}

	const packIds = {}
	const publicPacks = []

	for (const { owner, name, language, isPublic = true, forkOf, texts } of packs) {
		const packId = await findOrInsert(
			'packs',
			{ ownerId: userIds[owner], name },
			{ language, isPublic, forkOf: packIds[forkOf] ?? null }
		)
		packIds[name] = packId
		if (isPublic) publicPacks.push({ packId, texts })

		for (const content of texts) {
			const wordCount = content.split(/\s+/).length
			await findOrInsert(
				'texts',
				{ packId, content },
				{ language, wordCount }
			)
		}
	}

	for (const { level, name, content, goals, timeLimit } of levels) {
		const fields = { name, content, goals, wordCount: content.split(/\s+/).length }

		await db.collection('levels').updateOne(
			{ level },
			timeLimit
				? { $set: { ...fields, timeLimit } }
				: { $set: fields, $unset: { timeLimit: '' } },
			{ upsert: true }
		)
	}

	await seedWriters(publicPacks)
	await seedDemo(userIds.demo, levels.slice(0, DEMO_LEVELS))

	console.log('Database seeded!')
}

// leaderboard writers: same names every time, runs regenerated relative to today
async function seedWriters(publicPacks) {
	const random = seededRandom(2026)
	const now = Date.now()
	const runs = []

	for (const { name, username, wpm } of writers) {
		const userId = await findOrInsert('users', { username }, { name, ...hashPassword(demoPassword) })
		const count = 3 + Math.floor(random() * 6)

		for (let index = 0; index < count; index++) {
			// a third of the runs land in the last week, the rest over the past couple of months
			const daysAgo = random() < 0.35 ? random() * 6 : random() * HISTORY_DAYS
			const { packId, texts } = publicPacks[Math.floor(random() * publicPacks.length)]
			const content = texts[Math.floor(random() * texts.length)]
			const source = { userId, source: 'pack', packId, mode: 'text' }
			runs.push(createRun(source, content, wpm, new Date(now - daysAgo * DAY_MS), random))
		}
	}

	const userIds = [...new Set(runs.map(run => run.userId))]
	await db.collection('results').deleteMany({ userId: { $in: userIds }, seeded: true })
	await db.collection('results').insertMany(runs)

	console.log(`Seeded ${writers.length} leaderboard writers with ${runs.length} runs`)
}

async function seedDemo(userId, demoLevels) {
	const random = seededRandom(7)
	const now = Date.now()

	const runs = DEMO_DAYS.map((daysAgo, index) => {
		// climbs through the levels once, then goes back over the later ones
		const { level, content, goals } = demoLevels[index < demoLevels.length ? index : index - DEMO_DAYS.length + demoLevels.length]
		const createdAt = new Date(now - daysAgo * DAY_MS)
		const run = createRun({ userId, source: 'level', level }, content, 44 + index, createdAt, random, 0.93)
		const keyStats = createKeyStats(run.content, run.replay)

		return {
			...run,
			stars: goals.filter(({ stat, min }) => run[stat] >= min).length,
			keyStats
		}
	})

	await db.collection('results').deleteMany({ userId, seeded: true })
	await db.collection('keyStats').deleteMany({ userId })

	for (const run of runs) {
		await recordKeyStats(userId, run.keyStats)
		// like the server, a result keeps no pairs and no times
		run.keyStats = {
			keys: run.keyStats.keys.map(({ key, hits, misses }) => ({ key, hits, misses })),
			slips: run.keyStats.slips
		}
	}

	await db.collection('results').insertMany(runs)

	console.log(`Seeded ${runs.length} level runs for demo`)
}

function createKeyStats(content, replay) {
	const keys = new Map()
	const pairs = new Map()
	const slips = new Map()

	for (const [index, { key: struck, ms }] of replay.entries()) {
		const expected = content[index]
		const previous = content[index - 1]
		const hit = struck === expected
		const elapsedMs = ms - (replay[index - 1]?.ms ?? 0)

		score(keys, expected.toLowerCase(), hit, elapsedMs)

		if (/\p{L}/u.test(previous) && /\p{L}/u.test(expected)) {
			score(pairs, (previous + expected).toLowerCase(), hit, elapsedMs)
		}

		if (!hit) {
			const id = expected + struck
			const slip = slips.get(id) ?? { key: expected, struck, count: 0 }
			slip.count++
			slips.set(id, slip)
		}
	}

	return { keys: [...keys.values()], pairs: [...pairs.values()], slips: [...slips.values()] }
}

function score(stats, key, hit, elapsedMs) {
	const entry = stats.get(key) ?? { key, hits: 0, misses: 0, totalMs: 0 }

	if (hit) {
		entry.hits++
		entry.totalMs += elapsedMs
	}
	else {
		entry.misses++
	}

	stats.set(key, entry)
}

function createRun(source, content, baseWpm, createdAt, random, minAccuracy) {
	const targetWpm = baseWpm * (0.82 + random() * 0.24)
	// about one run in eight falls under 90% accuracy and should not count on the board
	const accuracy = minAccuracy
		? minAccuracy + random() * 0.05
		: random() < 0.12 ? 0.8 + random() * 0.09 : 0.91 + random() * 0.085

	const keystrokes = content.length
	const mistakes = Math.round(keystrokes * (1 - accuracy))
	const correctChars = keystrokes - mistakes
	const durationMs = Math.round(correctChars / 5 / targetWpm * 60000)

	return {
		...source,
		durationMs,
		keystrokes,
		mistakes,
		correctChars,
		wpm: Math.round(correctChars / 5 / (durationMs / 60000)),
		accuracy: Math.round((keystrokes - mistakes) / keystrokes * 100),
		createdAt,
		content,
		replay: createReplay(content, mistakes, durationMs, random),
		seeded: true
	}
}

function createReplay(content, mistakes, durationMs, random) {
	const wrong = new Set()

	while (wrong.size < mistakes) {
		wrong.add(Math.floor(random() * content.length))
	}

	let total = 0
	const times = [...content].map((char, index) => total += index === 0 ? 0 : 0.5 + random())

	return [...content].map((char, index) => ({
		key: wrong.has(index) ? neighbourKey(char) : char,
		ms: Math.round(times[index] / total * durationMs)
	}))
}

// a slip of the finger lands on the key beside the right one
function neighbourKey(char) {
	const lower = char.toLowerCase()
	const row = KEY_ROWS.find(keys => keys.includes(lower))

	if (!row) return lower === 'n' ? 'm' : 'n'

	const index = row.indexOf(lower)

	return row[index + 1] ?? row[index - 1]
}

function seededRandom(seed) {
	return () => {
		seed = (seed * 1664525 + 1013904223) % 4294967296
		return seed / 4294967296
	}
}

async function findOrInsert(collection, filter, data) {
	const document = await db.collection(collection).findOneAndUpdate(
		filter,
		{ $setOnInsert: data },
		{ upsert: true, returnDocument: 'after' }
	)

	return document._id
}

seed()
	.catch(error => {
		console.error('Seeding failed:', error)
		process.exitCode = 1
	})
	.finally(() => client.close())
