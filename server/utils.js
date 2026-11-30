function sendJSON(response, statusCode, data) {
	response.writeHead(statusCode, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
}

module.exports = { sendJSON }
