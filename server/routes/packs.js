const { ObjectId } = require('mongodb')
const { db } = require('../db')
const { sendJSON, readJSON, getSessionUser } = require('../utils')

const LANGUAGES = ['en', 'pt']
const MAX_TEXTS = 50

const packsCollection = db.collection('packs')
const textsCollection = db.collection('texts')

async function listPacks(message, response) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const packs = await packsCollection.aggregate([
		{ $match: { $or: [{ isPublic: true }, { ownerId: user._id }] } },
		{ $lookup: { from: 'users', localField: 'ownerId', foreignField: '_id', as: 'owner' } },
		{ $lookup: { from: 'texts', localField: '_id', foreignField: 'packId', as: 'texts' } },
		{
			$lookup: {
				from: 'packs',
				let: { forkOf: '$forkOf' },
				pipeline: [
					{ $match: { $expr: { $eq: ['$_id', '$$forkOf'] }, $or: [{ isPublic: true }, { ownerId: user._id }] } },
					{ $project: { name: 1 } }
				],
				as: 'original'
			}
		},
		{
			$project: {
				name: 1,
				language: 1,
				isPublic: 1,
				forkOf: 1,
				forkOfName: { $first: '$original.name' },
				ownerId: 1,
				ownerName: { $first: '$owner.name' },
				ownerUsername: { $first: '$owner.username' },
				textCount: { $size: '$texts' }
			}
		}
	]).toArray()

	return sendJSON(response, 200, packs)
}

async function getPack(message, response, url, params) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const pack = await findVisiblePack(params.id, user)

	if (!pack) {
		return sendJSON(response, 404, { error: 'Pack not found' })
	}

	return sendJSON(response, 200, await packWithTexts(pack))
}

async function createPack(message, response) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const body = await readJSON(message)
	const error = validatePack(body)

	if (error) {
		return sendJSON(response, 400, { error })
	}

	const { name, language, isPublic = false, texts } = body
	const pack = {
		ownerId: user._id,
		name: name.trim(),
		language,
		isPublic,
		forkOf: null
	}

	await packsCollection.insertOne(pack)
	await insertTexts(pack._id, language, texts)

	return sendJSON(response, 201, await packWithTexts(pack))
}

async function updatePack(message, response, url, params) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const pack = await findVisiblePack(params.id, user)

	if (!pack) {
		return sendJSON(response, 404, { error: 'Pack not found' })
	}

	if (!pack.ownerId.equals(user._id)) {
		return sendJSON(response, 403, { error: 'Only the owner can edit this pack' })
	}

	const body = await readJSON(message)
	const error = validatePack(body)

	if (error) {
		return sendJSON(response, 400, { error })
	}

	const { name, language, isPublic = pack.isPublic, texts } = body

	await packsCollection.updateOne({ _id: pack._id }, { $set: { name: name.trim(), language, isPublic } })
	await textsCollection.deleteMany({ packId: pack._id })
	await insertTexts(pack._id, language, texts)

	const updatedPack = { ...pack, name: name.trim(), language, isPublic }
	return sendJSON(response, 200, await packWithTexts(updatedPack))
}

async function deletePack(message, response, url, params) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const pack = await findVisiblePack(params.id, user)

	if (!pack) {
		return sendJSON(response, 404, { error: 'Pack not found' })
	}

	if (!pack.ownerId.equals(user._id)) {
		return sendJSON(response, 403, { error: 'Only the owner can delete this pack' })
	}

	await textsCollection.deleteMany({ packId: pack._id })
	await packsCollection.updateMany({ forkOf: pack._id }, { $set: { forkOf: null } })
	await packsCollection.deleteOne({ _id: pack._id })

	response.writeHead(204).end()
}

async function forkPack(message, response, url, params) {
	const user = await getSessionUser(message)

	if (!user) {
		return sendJSON(response, 401, { error: 'Not logged in' })
	}

	const original = await findVisiblePack(params.id, user)

	if (!original) {
		return sendJSON(response, 404, { error: 'Pack not found' })
	}

	const texts = await textsCollection.find({ packId: original._id }).toArray()
	const pack = {
		ownerId: user._id,
		name: `${original.name} (fork)`,
		language: original.language,
		isPublic: false,
		forkOf: original._id
	}

	await packsCollection.insertOne(pack)
	await insertTexts(pack._id, pack.language, texts.map(({ content }) => content))

	return sendJSON(response, 201, await packWithTexts(pack))
}

function findVisiblePack(id, user) {
	if (!ObjectId.isValid(id)) {
		return null
	}

	return packsCollection.findOne({
		_id: new ObjectId(id),
		$or: [{ isPublic: true }, { ownerId: user._id }]
	})
}

async function packWithTexts(pack) {
	const texts = await textsCollection.find({ packId: pack._id }).toArray()

	return { ...pack, texts }
}

function insertTexts(packId, language, contents) {
	return textsCollection.insertMany(contents.map(content => ({
		packId,
		content: content.trim(),
		language,
		wordCount: content.trim().split(/\s+/).length
	})))
}

function validatePack({ name, language, isPublic, texts }) {
	if (typeof name !== 'string' || !name.trim() || name.length > 40) {
		return 'Name must have 1 to 40 characters'
	}

	if (!LANGUAGES.includes(language)) {
		return `Language must be one of: ${LANGUAGES.join(', ')}`
	}

	if (isPublic !== undefined && typeof isPublic !== 'boolean') {
		return 'isPublic must be true or false'
	}

	if (!Array.isArray(texts) || texts.length < 1 || texts.length > MAX_TEXTS) {
		return `A pack needs 1 to ${MAX_TEXTS} texts`
	}

	if (texts.some(text => typeof text !== 'string' || !text.trim())) {
		return 'Every text must be a non-empty string'
	}
}

module.exports = {
	listPacks,
	getPack,
	createPack,
	updatePack,
	deletePack,
	forkPack,
	findVisiblePack
}
