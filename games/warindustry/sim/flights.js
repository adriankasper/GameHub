// Planes: recon planes circle above their area, bombers fly one big loop through theirs
import {RULES, VEHICLES} from '../data.js'
import {angleTo, clamp, inside} from './grid.js'
import {count, gap, makeId} from './combat.js'
import {SPECTATORS, tell} from './events.js'
import {leaveWreck} from './salvage.js'
import {seesGround, viewers} from './vision.js'

// How long a plane that was hit takes to reach the ground
const FALL = 1.4
// Recon planes circle above their area
const CIRCLE = {radius: 10, turn: 1.6}

export const height = f => RULES.altitude * (1 - ((f.fall ?? 0) / FALL) ** 2)

// The loop is an ellipse that touches the HQ and the target. Angles run down from "start" at the HQ,
// through "tip" at the target, to a whole turn later. Both ends curve with the plane's turning circle,
// so short trips become a plain circle, and its middle moves aside (lift) to still touch both places
function loop(from, to) {
	const {turn} = VEHICLES.bomber.flight
	const half = gap(from, to) / 2
	const long = Math.max(half, turn)
	const lift = Math.sqrt(long ** 2 - half ** 2)
	const tip = -Math.asin(lift / long)
	return {
		x: (from.x + to.x) / 2, z: (from.z + to.z) / 2, rot: Math.atan2(to.x - from.x, to.z - from.z),
		long, wide: Math.sqrt(turn * long), lift, tip, start: Math.PI - tip
	}
}

// Metres flown per radian at this angle
const pace = ({long, wide}, angle) => Math.hypot(long * Math.sin(angle), wide * Math.cos(angle))

// Where a bomber is on its loop. side: which way round it goes
function spotOn({x, z, rot, long, wide, lift}, side, angle) {
	const along = long * Math.cos(angle)
	const aside = side * (lift + wide * Math.sin(angle))
	return {x: x + Math.sin(rot) * along + Math.cos(rot) * aside, z: z + Math.cos(rot) * along - Math.sin(rot) * aside}
}

// Which way round it goes: out over the half of the map the target is in, and back through the middle.
// Always the same for a target, so the player can see the path beforehand
function pickSide(owner, path, z) {
	const half = Math.sign(z) || (owner ? -1 : 1)
	return Math.sign(-Math.sin(path.rot) * half) || 1
}

// Where a plane will fly, for the screen and for the computer. toTarget: only the way there
export function flightPath(type, owner, hq, target, toTarget = false) {
	const from = {x: hq.x, z: hq.z}
	const to = inside(target.x, target.z)
	if (type !== 'bomber') {
		return [from, to]
	}
	const path = loop(from, to)
	const side = pickSide(owner, path, to.z)
	const turn = toTarget ? path.start - path.tip : Math.PI * 2
	const parts = Math.ceil(turn * 24)
	return Array.from({length: parts + 1}, (_, i) => spotOn(path, side, path.start - i / parts * turn))
}

// How far a bomber flies until it is above its target
function approach(from, to) {
	const path = loop(from, to)
	const parts = 60
	const part = (path.start - path.tip) / parts
	let length = 0
	for (let i = 0; i < parts; i++) {
		length += pace(path, path.tip + (i + 0.5) * part) * part
	}
	return length
}

export const bomberTime = (from, to) => approach(from, to) / VEHICLES.bomber.flight.speed

export function launch(state, owner, type, x, z) {
	const {x: hx, z: hz} = state.hqs[owner]
	const {x: tx, z: tz} = inside(x, z)
	const flight = {id: makeId(), type, owner, x: hx, z: hz, rot: 0, tx, tz, fall: null, spotted: false}
	if (type === 'bomber') {
		const from = {x: hx, z: hz}
		const to = {x: tx, z: tz}
		const path = loop(from, to)
		Object.assign(flight, {side: pickSide(owner, path, tz), angle: path.start, flown: 0, run: approach(from, to), dropped: 0, look: 0})
	} else {
		Object.assign(flight, {phase: 'out', t: 0})
	}
	state.flights.push(flight)
}

function stepBomber(state, f, dt) {
	const {flight, bomb} = VEHICLES.bomber
	const {speed, radius, bombs, look} = flight
	const path = loop(state.hqs[f.owner], {x: f.tx, z: f.tz})
	const {long, wide, start} = path
	f.angle -= speed * dt / pace(path, f.angle)
	f.flown += speed * dt
	Object.assign(f, spotOn(path, f.side, f.angle))
	f.rot = path.rot + Math.atan2(-f.side * wide * Math.cos(f.angle), long * Math.sin(f.angle))

	// Spreads the bombs over the area while crossing it
	const position = f.flown - f.run
	if (position >= -radius && f.dropped < bombs) {
		f.look = look.time
	} else {
		f.look = Math.max(0, f.look - dt)
	}
	while (f.dropped < bombs) {
		const ahead = ((f.dropped + 0.5) / bombs * 2 - 1) * radius
		if (position < ahead) {
			break
		}
		const across = (Math.random() * 2 - 1) * Math.sqrt(radius ** 2 - ahead ** 2)
		const spot = inside(f.tx + Math.sin(f.rot) * ahead + Math.cos(f.rot) * across, f.tz + Math.cos(f.rot) * ahead - Math.sin(f.rot) * across)
		state.shells.push({id: makeId(), type: 'bomber', owner: f.owner, by: f.id, x: f.x, z: f.z, tx: spot.x, tz: spot.z, t: 0, time: bomb.fall})
		f.dropped++
	}
	if (f.angle > start - Math.PI * 2) {
		return true
	}
	// Back at the HQ. After a very short trip it goes round again, until the player had their look
	f.angle += Math.PI * 2
	return f.look > 0
}

function stepRecon(state, f, dt) {
	const {speed, time} = VEHICLES.recon.flight
	if (f.phase === 'over') {
		f.t += dt
		f.rot += dt * CIRCLE.turn
		f.x = f.tx - Math.cos(f.rot) * CIRCLE.radius
		f.z = f.tz + Math.sin(f.rot) * CIRCLE.radius
		if (f.t >= time) {
			f.phase = 'back'
		}
		return true
	}
	const goal = f.phase === 'out' ? {x: f.tx, z: f.tz} : state.hqs[f.owner]
	f.rot = Math.atan2(goal.x - f.x, goal.z - f.z)
	if (gap(goal, f) < 10) {
		if (f.phase === 'back') {
			return false
		}
		f.phase = 'over'
		return true
	}
	f.x += Math.sin(f.rot) * speed * dt
	f.z += Math.cos(f.rot) * speed * dt
	return true
}

// A plane that was hit glides on, down to the ground
function stepFall(state, f, dt) {
	f.fall += dt
	const {speed} = VEHICLES[f.type].flight
	const pace = (f.phase === 'over' ? CIRCLE.radius * CIRCLE.turn : speed) * (1 - 0.6 * f.fall / FALL)
	f.x += Math.sin(f.rot) * pace * dt
	f.z += Math.cos(f.rot) * pace * dt
	f.look = Math.max(0, (f.look ?? 0) - dt)
	if (f.fall < FALL) {
		return true
	}
	const at = inside(f.x, f.z)
	leaveWreck(state, {...f, ...at}, true)
	for (const player of [0, 1, SPECTATORS]) {
		if (sees(state, player, f)) {
			tell(state, player, {type: 'boom', ...at, size: 5})
		}
	}
	return false
}

const sees = (state, player, f) => player === SPECTATORS || player === f.owner || seesGround(viewers(state, player), f.x, f.z)

export function stepFlights(state, dt) {
	state.flights = state.flights.filter(f => (f.fall !== null ? stepFall : f.type === 'bomber' ? stepBomber : stepRecon)(state, f, dt))
}

function shootDown(state, turret, f) {
	f.fall = 0
	const {name} = VEHICLES[f.type]
	const mine = state.players[turret.owner]
	if (mine) {
		mine.stats.destroyed++
		tell(state, turret.owner, {type: 'text', tone: 'good', text: `Enemy ${name.toLowerCase()} shot down`, x: f.x, z: f.z})
	}
	count(state.players[f.owner].stats.lost, f.type)
	tell(state, f.owner, {type: 'text', tone: 'bad', text: `${name} shot down`, x: f.x, z: f.z})
	for (const player of [0, 1, SPECTATORS]) {
		const from = player === SPECTATORS || turret.seen[player] ? [turret.x, turret.z] : null
		const to = sees(state, player, f) ? [f.x, f.z] : null
		if (from || to) {
			tell(state, player, {type: 'shot', from, to, by: from ? turret.kind ?? 'hq' : null, heavy: true, high: RULES.altitude})
		}
	}
}

// Planes come before everything else, and a turret needs a single shot for each. Returns whether there is one to shoot at
export function shootPlanes(state, turret, weapon, dt) {
	const planes = weapon.antiAir ? state.flights.filter(f => f.owner !== turret.owner && f.fall === null && !state.players[f.owner].mods.immortal && gap(f, turret) <= weapon.range) : []
	if (!planes.length) {
		return false
	}
	const plane = planes.reduce((a, b) => gap(a, turret) <= gap(b, turret) ? a : b)
	const off = angleTo(turret.aim, Math.atan2(plane.x - turret.x, plane.z - turret.z))
	const turn = weapon.antiAir * dt
	turret.aim += clamp(off, -turn, turn)
	if (Math.abs(off) <= turn) {
		shootDown(state, turret, plane)
	}
	return true
}
