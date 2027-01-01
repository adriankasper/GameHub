// All sounds. They only know the player's own view, so nothing hidden by the fog can be heard
import {MACHINES} from '../data.js'
import {isWorking} from '../sim/factory.js'
import {FACTORY_VIEW, facing} from './scene.js'

// near: full volume up to this many metres from the camera, far: silent from here.
// The recordings differ a lot in loudness, volume evens that out
const LOOPS = {
	nature: {file: 'AmbientNature', volume: 12},
	car: {file: 'CarEngineLoop', volume: 0.35, near: 50, far: 240},
	tank: {file: 'TankEngineLoop', volume: 0.4, near: 50, far: 240},
	// Silent with the camera far away, zooming in brings them up
	plane: {file: 'PlaneEngineLoop', volume: 0.17, near: 70, far: 240},
	factory: {file: 'FactoryMachineLoop', volume: 0.22, near: 50, far: 130}
}
// Shots and explosions never get quieter than this share, wherever they are, so players notice them
const ALERT = 0.35
const SHOTS = {
	gun: {file: 'GunFiring', volume: 0.22},
	tank: {file: 'Explosion2', volume: 0.5},
	turret: {file: 'Explosion1', volume: 0.35},
	artillery: {file: 'ArtilleryFiring', volume: 0.6},
	blast: {file: 'Explosion1', volume: 0.5}
}
const ENGINES = {jeep: 'car', truck: 'car', tank: 'tank', artillery: 'tank'}
const FIRES = {jeep: 'gun', hq: 'gun', tank: 'tank', turret: 'turret', artillery: 'artillery'}
// Explosions are rarer than shots and shouldn't get lost among them
const MOST_VOICES = {shot: 20, blast: 32}
const STORED = 'warindustry-volume'
const STORED_LEVELS = 'warindustry-sounds'

// What players can adjust. The first recording of a group is its sample
export const GROUPS = {
	ambient: {name: 'Ambient', files: ['AmbientNature']},
	factory: {name: 'Factory', files: ['FactoryMachineLoop']},
	engines: {name: 'Engines', files: ['TankEngineLoop', 'CarEngineLoop', 'PlaneEngineLoop']},
	gunfire: {name: 'Gunfire', files: ['GunFiring', 'Explosion2', 'ArtilleryFiring']},
	explosions: {name: 'Explosions', files: ['Explosion1']}
}
export const LOUDEST = 2

const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

function readVolume() {
	try {
		return clamp(parseFloat(localStorage.getItem(STORED) ?? 0.6), 0, 1) || 0
	} catch {
		return 0.6
	}
}

function readLevels() {
	let stored = {}
	try {
		stored = JSON.parse(localStorage.getItem(STORED_LEVELS)) ?? {}
	} catch {}
	return Object.fromEntries(Object.keys(GROUPS).map(id => [id, Number.isFinite(stored[id]) ? clamp(stored[id], 0, LOUDEST) : 1]))
}

// Recordings often start and end with a moment of silence, which would be a gap in a loop
function loudPart(buffer) {
	const data = buffer.getChannelData(0)
	const limit = data.reduce((top, v) => Math.max(top, Math.abs(v)), 0) * 0.02
	const start = data.findIndex(v => Math.abs(v) > limit)
	const end = data.findLastIndex(v => Math.abs(v) > limit)
	return [Math.max(0, start) / buffer.sampleRate, (end + 1) / buffer.sampleRate]
}

export function createSound({camera, look}) {
	const context = new AudioContext()
	const master = context.createGain()
	// Keeps a big battle from distorting
	const limiter = context.createDynamicsCompressor()
	limiter.connect(master).connect(context.destination)
	const buffers = new Map()
	const loops = new Map()
	const places = new Map()
	let voices = 0
	let volume = readVolume()
	master.gain.value = volume
	// Everything from one group passes through its own channel, which the player can adjust
	const levels = readLevels()
	const channels = {}
	const byFile = {}
	for (const [id, {files}] of Object.entries(GROUPS)) {
		channels[id] = context.createGain()
		channels[id].gain.value = levels[id]
		channels[id].connect(limiter)
		files.forEach(file => byFile[file] = channels[id])
	}
	let sample = null

	function load(file) {
		if (!buffers.has(file)) {
			buffers.set(file, fetch(new URL(`../sounds/${file}.mp3`, import.meta.url))
				.then(r => r.arrayBuffer())
				.then(data => context.decodeAudioData(data)))
		}
		return buffers.get(file)
	}

	// A missing or late file only means silence. The game goes on
	const ready = new Map()
	for (const {file} of [...Object.values(LOOPS), ...Object.values(SHOTS)]) {
		load(file).then(buffer => ready.set(file, buffer), () => {})
	}
	for (const [name, {file, volume, far}] of Object.entries(LOOPS)) {
		load(file).then(buffer => {
			const source = context.createBufferSource()
			const gain = context.createGain()
			const pan = context.createStereoPanner()
			source.buffer = buffer
			source.loop = true
			;[source.loopStart, source.loopEnd] = loudPart(buffer)
			gain.gain.value = 0
			source.connect(gain).connect(pan).connect(byFile[file])
			source.start(0, source.loopStart)
			loops.set(name, {gain, pan, level: 0})
			if (!far) {
				setLoop(name, volume, 0)
			}
		}).catch(() => {})
	}

	function setLoop(name, level, side) {
		const loop = loops.get(name)
		if (loop) {
			loop.level = level
			loop.gain.gain.setTargetAtTime(level, context.currentTime, 0.15)
			loop.pan.pan.setTargetAtTime(side, context.currentTime, 0.15)
		}
	}

	// How loud and how far to the side something is. The ear is the camera, so zooming in makes things louder
	function hear(x, y, z, {near, far}) {
		const {x: ex, y: ey, z: ez} = camera.position
		const [rx, ry, rz] = camera.matrixWorld.elements
		const d = Math.hypot(x - ex, y - ey, z - ez)
		const share = clamp((far - d) / (far - near), 0, 1)
		return {level: share * share, side: clamp((rx * (x - ex) + ry * (y - ey) + rz * (z - ez)) / (d + 20), -1, 1) * 0.7}
	}

	// Combat counts from the middle of the screen instead, so it can be heard at any zoom.
	// Louder the nearer it is to what the player looks at, and from the side of the screen where it happens
	function hearCombat(x, z) {
		const [rx, , rz] = camera.matrixWorld.elements
		const [dx, dz] = [x - look.x, z - look.z]
		// How far away in screens, about
		const away = Math.hypot(dx, dz) / (look.distance * 0.7)
		const place = clamp(1 - (away - 0.4) / 3, 0, 1) ** 1.5
		const zoom = 1 - 0.35 * clamp((look.distance - 60) / 360, 0, 1)
		return {level: zoom * (ALERT + (1 - ALERT) * place), side: clamp((rx * dx + rz * dz) / (look.distance * 0.7), -1, 1) * 0.85}
	}

	// One loop stands for all vehicles of its kind, so a big army doesn't become noise
	function mix(name, sources) {
		const sound = LOOPS[name]
		let power = 0
		let side = 0
		let total = 0
		for (const [x, y, z] of sources) {
			const heard = hear(x, y, z, sound)
			power += heard.level ** 2
			side += heard.side * heard.level
			total += heard.level
		}
		setLoop(name, sound.volume * Math.min(1.5, Math.sqrt(power)), total ? side / total : 0)
	}

	// size: of an explosion, bigger ones are louder and deeper
	function shoot(name, x, z, size = 5) {
		const sound = SHOTS[name]
		const buffer = ready.get(sound?.file)
		if (!buffer || voices >= (MOST_VOICES[name] ?? MOST_VOICES.shot) || context.state !== 'running') {
			return
		}
		const {level, side} = hearCombat(x, z)
		const source = context.createBufferSource()
		const gain = context.createGain()
		const pan = context.createStereoPanner()
		source.buffer = buffer
		// The same recording over and over sounds like a machine
		source.playbackRate.value = (0.94 + Math.random() * 0.12) * (1.15 - size * 0.03)
		gain.gain.value = sound.volume * level * (0.6 + size * 0.08)
		pan.pan.value = side
		source.connect(gain).connect(pan).connect(byFile[sound.file])
		voices++
		source.onended = () => {
			voices--
			pan.disconnect()
		}
		// Shots arrive ten times a second. Spread out, they don't all sound at once
		source.start(context.currentTime + Math.random() * 0.09)
	}

	// Browsers may hold back sound until the first click or key
	const wake = () => context.state === 'suspended' && context.resume()
	addEventListener('pointerdown', wake)
	addEventListener('keydown', wake)

	return {
		get volume() {
			return volume
		},
		setVolume(value) {
			volume = clamp(value, 0, 1)
			master.gain.setTargetAtTime(volume, context.currentTime, 0.03)
			try {
				localStorage.setItem(STORED, volume)
			} catch {}
		},
		level: group => levels[group],
		setLevel(group, value) {
			levels[group] = clamp(value, 0, LOUDEST)
			channels[group].gain.setTargetAtTime(levels[group], context.currentTime, 0.03)
			try {
				localStorage.setItem(STORED_LEVELS, JSON.stringify(levels))
			} catch {}
		},
		// A moment of a group as it is from close by, to judge its level
		preview(group) {
			const [file] = GROUPS[group].files
			const buffer = ready.get(file)
			// Nature can always be heard already
			if (!buffer || file === LOOPS.nature.file) {
				return
			}
			sample?.stop()
			const loop = Object.values(LOOPS).find(s => s.file === file)
			const loudest = Math.max(...[...Object.values(LOOPS), ...Object.values(SHOTS)].filter(s => s.file === file).map(s => s.volume))
			const gain = context.createGain()
			const now = context.currentTime
			sample = context.createBufferSource()
			sample.buffer = buffer
			gain.gain.setValueAtTime(loudest, now)
			if (loop) {
				gain.gain.setValueAtTime(loudest, now + 1.2)
				gain.gain.linearRampToValueAtTime(0, now + 1.6)
			}
			sample.connect(gain).connect(channels[group])
			sample.onended = () => gain.disconnect()
			sample.start(now, 0, loop ? 1.6 : buffer.duration)
		},
		// A shot or an explosion. Shooters out of sight have no from, and stay silent
		play(event) {
			if (event.type === 'shot' && event.from) {
				shoot(FIRES[event.by], ...event.from)
			} else if (event.type === 'boom') {
				shoot('blast', event.x, event.z, event.size)
			}
		},
		// Engines and machines, from the latest view
		update(view, factories) {
			const now = performance.now()
			const running = {car: [], tank: [], plane: [], factory: []}
			const over = view.winner !== null
			const alive = new Set()
			for (const u of over ? [] : view.units) {
				alive.add(u.id)
				const last = places.get(u.id) ?? {x: u.x, z: u.z, until: 0}
				// Updates can come unevenly, so an engine runs on for a moment
				const until = Math.hypot(u.x - last.x, u.z - last.z) > 0.05 ? now + 350 : last.until
				places.set(u.id, {x: u.x, z: u.z, until})
				if (until > now) {
					running[ENGINES[u.type]].push([u.x, 1, u.z])
				}
			}
			for (const id of [...places.keys()]) {
				if (!alive.has(id)) {
					places.delete(id)
				}
			}
			for (const {side, me} of over ? [] : factories) {
				// A generator alone is quiet, only machines that use power count
				if (me.machines.some(m => MACHINES[m.type].power && isWorking(me, m))) {
					running.factory.push([-facing(side) * FACTORY_VIEW.x, 1, 0])
				}
			}
			if (!over) {
				running.plane = view.flights.map(f => [f.x, 16, f.z])
			}
			for (const [name, sources] of Object.entries(running)) {
				mix(name, sources)
			}
		},
		// For checking what can be heard
		hearCombat,
		levels: () => ({state: context.state, voices, ...Object.fromEntries([...loops].map(([name, {level}]) => [name, Math.round(level * 1000) / 1000]))}),
		destroy() {
			removeEventListener('pointerdown', wake)
			removeEventListener('keydown', wake)
			context.close()
		}
	}
}
