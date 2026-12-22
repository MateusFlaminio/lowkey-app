const { client, db } = require('./db')
const { hashPassword } = require('./utils')
const { password, users, packs, levels } = require('./seed-data.json')

const demoPassword = process.env.SEED_PASSWORD || password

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

	for (const { owner, name, language, isPublic = true, forkOf, texts } of packs) {
		const packId = await findOrInsert(
			'packs',
			{ ownerId: userIds[owner], name },
			{ language, isPublic, forkOf: packIds[forkOf] ?? null }
		)
		packIds[name] = packId

		for (const content of texts) {
			const wordCount = content.split(/\s+/).length
			await findOrInsert(
				'texts',
				{ packId, content },
				{ language, wordCount }
			)
		}
	}

	for (const { level, content, goals, timeLimit } of levels) {
		const fields = { content, goals, wordCount: content.split(/\s+/).length }

		await db.collection('levels').updateOne(
			{ level },
			timeLimit
				? { $set: { ...fields, timeLimit } }
				: { $set: fields, $unset: { timeLimit: '' } },
			{ upsert: true }
		)
	}

	console.log('Database seeded!')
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
