const { client, db } = require('./db')
const { hashPassword } = require('./utils')
const { password, users, writers, packs, levels } = require('./seed-data.json')

const demoPassword = process.env.SEED_PASSWORD || password
const DAY_MS = 24 * 60 * 60 * 1000
const HISTORY_DAYS = 75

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
			{ name, ...hashPassword(demoPassword), friends: [] }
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

	console.log('Database seeded!')
}

// leaderboard writers: same names every time, runs regenerated relative to today
async function seedWriters(publicPacks) {
	const random = seededRandom(2026)
	const now = Date.now()
	const runs = []

	for (const { name, username, wpm } of writers) {
		const userId = await findOrInsert('users', { username }, { name, ...hashPassword(demoPassword), friends: [] })
		const count = 3 + Math.floor(random() * 6)

		for (let index = 0; index < count; index++) {
			// a third of the runs land in the last week, the rest over the past couple of months
			const daysAgo = random() < 0.35 ? random() * 6 : random() * HISTORY_DAYS
			const { packId, texts } = publicPacks[Math.floor(random() * publicPacks.length)]
			const content = texts[Math.floor(random() * texts.length)]
			runs.push(createRun({ userId, packId, content }, wpm, new Date(now - daysAgo * DAY_MS), random))
		}
	}

	const userIds = [...new Set(runs.map(run => run.userId))]
	await db.collection('results').deleteMany({ userId: { $in: userIds }, seeded: true })
	await db.collection('results').insertMany(runs)

	console.log(`Seeded ${writers.length} leaderboard writers with ${runs.length} runs`)
}

function createRun({ userId, packId, content }, baseWpm, createdAt, random) {
	const targetWpm = baseWpm * (0.82 + random() * 0.24)
	// about one run in eight falls under 90% accuracy and should not count on the board
	const accuracy = random() < 0.12 ? 0.8 + random() * 0.09 : 0.91 + random() * 0.085

	const keystrokes = content.length
	const mistakes = Math.round(keystrokes * (1 - accuracy))
	const correctChars = keystrokes - mistakes
	const durationMs = Math.round(correctChars / 5 / targetWpm * 60000)

	return {
		userId,
		source: 'pack',
		packId,
		mode: 'text',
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
		key: wrong.has(index) ? (char === 'e' ? 'r' : 'e') : char,
		ms: Math.round(times[index] / total * durationMs)
	}))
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
