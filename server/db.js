const mongodb = require('mongodb')

const MONGODB_URL = process.env.MONGODB_URL || 'mongodb://localhost:6000'
const DB_NAME = process.env.DB_NAME || 'lowkey-db'

const client = new mongodb.MongoClient(MONGODB_URL)
const db = client.db(DB_NAME)

module.exports = { client, db }
