const health = require('./health')
const auth = require('./auth')
const drills = require('./drills')
const packs = require('./packs')
const texts = require('./texts')
const results = require('./results')
const keystats = require('./keystats')
const stats = require('./stats')
const leaderboard = require('./leaderboard')
const races = require('./races')

// each key is "METHOD /path"
module.exports = {
	'GET /api/health': health.getHealth,
	'POST /api/auth/register': auth.register,
	'POST /api/auth/login': auth.login,
	'POST /api/auth/logout': auth.logout,
	'GET /api/auth/me': auth.getMe,
	'GET /api/drills': drills.getDrill,
	'GET /api/keystats': keystats.getKeyStats,
	'GET /api/stats': stats.getStats,
	'GET /api/leaderboard': leaderboard.getLeaderboard,
	'GET /api/leaderboard/packs': leaderboard.listBoardPacks,
	'GET /api/races': races.findRace,
	'GET /api/races/:id': races.getRace,
	'GET /api/packs': packs.listPacks,
	'POST /api/packs': packs.createPack,
	'GET /api/packs/:id': packs.getPack,
	'PUT /api/packs/:id': packs.updatePack,
	'DELETE /api/packs/:id': packs.deletePack,
	'POST /api/packs/:id/fork': packs.forkPack,
	'GET /api/texts': texts.getText,
	'GET /api/texts/level': texts.getLevelText,
	'GET /api/levels': results.listLevels,
	'POST /api/results': results.saveResult,
	'GET /api/results/summary': results.getSummary,
	'GET /api/results/:id': results.getResult
}
