// Small synthesized sounds, so there are no audio files to host
let context = null

const TUNES = {
	good: [[660, 0.08], [880, 0.12]],
	bad: [[220, 0.15], [160, 0.3]],
	ding: [[988, 0.1], [1319, 0.25]],
	alert: [[784, 0.15], [587, 0.15], [784, 0.2]],
	ready: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.3]],
	takeoff: [[90, 0.5], [130, 0.5], [190, 0.6]],
	click: [[440, 0.04]]
}

export function play(name) {
	context ??= new AudioContext()
	context.resume()
	let at = context.currentTime
	for (const [frequency, length] of TUNES[name] ?? []) {
		const osc = context.createOscillator()
		const gain = context.createGain()
		osc.type = name === 'bad' || name === 'takeoff' ? 'sawtooth' : 'triangle'
		osc.frequency.value = frequency
		gain.gain.setValueAtTime(0.08, at)
		gain.gain.exponentialRampToValueAtTime(0.001, at + length)
		osc.connect(gain).connect(context.destination)
		osc.start(at)
		osc.stop(at + length)
		at += length * 0.8
	}
}
