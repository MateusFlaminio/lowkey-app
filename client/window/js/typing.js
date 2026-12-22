export function createRun(text, timeLimitMs = null) {
	return {
		text,
		timeLimitMs,
		typed: '',
		keystrokes: 0,
		mistakes: 0,
		missed: new Map(),
		keyStats: { keys: new Map(), pairs: new Map(), slips: new Map() },
		replay: [],
		lastKeyTime: null,
		startTime: null,
		endTime: null
	}
}

export function recordKeystroke(run, char) {
	const now = Date.now()
	const expected = run.text[run.typed.length]

	run.keystrokes++
	if (char !== expected) {
		run.mistakes++
		run.missed.set(expected, (run.missed.get(expected) ?? 0) + 1)
	}

	recordKeyStats(run, expected, char, now)
	run.replay.push({ key: char, ms: now - run.startTime })
	run.typed += char
}

export function countCorrect(run) {
	let correctChars = 0
	for (let i = 0; i < run.typed.length; i++) {
		if (run.typed[i] === run.text[i]) correctChars++
	}
	return correctChars
}

export function getWpm(run, elapsedMs) {
	return elapsedMs > 0 ? Math.round(countCorrect(run) / 5 / (elapsedMs / 60000)) : 0
}

export function toResult(run) {
	return {
		durationMs: run.endTime - run.startTime,
		keystrokes: run.keystrokes,
		mistakes: run.mistakes,
		correctChars: countCorrect(run),
		replay: run.replay,
		keyStats: {
			keys: [...run.keyStats.keys.values()],
			pairs: [...run.keyStats.pairs.values()],
			slips: [...run.keyStats.slips].map(([slip, count]) => {
				const [key, struck] = JSON.parse(slip)
				return { key, struck, count }
			})
		}
	}
}

function recordKeyStats(run, expected, char, now) {
	const elapsedMs = now - (run.lastKeyTime ?? run.startTime)
	const hit = char === expected
	const previous = run.text[run.typed.length - 1]
	const { keys, pairs, slips } = run.keyStats

	run.lastKeyTime = now
	score(keys, toKey(expected), hit, elapsedMs)

	if (previous && isLetter(previous) && isLetter(expected)) {
		score(pairs, toKey(previous) + toKey(expected), hit, elapsedMs)
	}

	if (!hit) {
		const slip = JSON.stringify([expected, char])
		slips.set(slip, (slips.get(slip) ?? 0) + 1)
	}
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

function toKey(char) {
	const lower = char.toLowerCase()
	return [...lower].length === 1 ? lower : char
}

function isLetter(char) {
	return /\p{L}/u.test(char)
}
