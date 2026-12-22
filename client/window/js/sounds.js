let context = null

function getContext() {
	context ??= new AudioContext()
	if (context.state === 'suspended') context.resume()
	return context
}

export function playClack() {
	const audio = getContext()
	const now = audio.currentTime
	const length = Math.floor(audio.sampleRate * 0.05)
	const buffer = audio.createBuffer(1, length, audio.sampleRate)
	const samples = buffer.getChannelData(0)

	for (let i = 0; i < length; i++) {
		samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4
	}

	const noise = audio.createBufferSource()
	const filter = audio.createBiquadFilter()
	const gain = audio.createGain()

	noise.buffer = buffer
	filter.type = 'bandpass'
	filter.frequency.value = 1800 + Math.random() * 600
	filter.Q.value = 1.2
	gain.gain.value = 0.6

	noise.connect(filter).connect(gain).connect(audio.destination)
	noise.start(now)

	const thump = audio.createOscillator()
	const thumpGain = audio.createGain()

	thump.frequency.setValueAtTime(160, now)
	thump.frequency.exponentialRampToValueAtTime(60, now + 0.04)
	thumpGain.gain.setValueAtTime(0.3, now)
	thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05)

	thump.connect(thumpGain).connect(audio.destination)
	thump.start(now)
	thump.stop(now + 0.05)
}

export function playBell() {
	const audio = getContext()
	const now = audio.currentTime

	for (const [frequency, volume, duration] of [[2093, 0.25, 1.4], [5230, 0.08, 0.6], [3140, 0.06, 0.9]]) {
		const tone = audio.createOscillator()
		const gain = audio.createGain()

		tone.frequency.value = frequency
		gain.gain.setValueAtTime(0.0001, now)
		gain.gain.exponentialRampToValueAtTime(volume, now + 0.005)
		gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)

		tone.connect(gain).connect(audio.destination)
		tone.start(now)
		tone.stop(now + duration)
	}
}
