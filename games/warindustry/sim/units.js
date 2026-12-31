// Vehicles: orders, driving and keeping apart
import {NEUTRAL, RULES, STRUCTURES, TERRAIN_SPEED, VEHICLES} from '../data.js'
import {DEPTH, WIDTH, angleTo, cellAt, clamp} from './grid.js'
import {findPath} from './path.js'
import {engage, explode, findEnemy, gap, isSafe, makeId, pickTarget, reach} from './combat.js'
import {collect, unload} from './salvage.js'
import {deliver} from './sites.js'

// Searches are spread over steps, so ordering a big army doesn't cause a hitch
const PATHS_PER_STEP = 4
let searches = 0
// Not Infinity, which JSON can't hold
const FAR = 1e9

export function createUnit(type, owner, x, z) {
	const rot = owner ? -Math.PI / 2 : Math.PI / 2
	return {
		id: makeId(), type, owner, x, z, rot, aim: rot, hp: VEHICLES[type].hp, silent: false, order: null,
		queue: [], // orders to follow after the current one
		path: null, goal: null, stuck: 0, near: FAR, reload: 0, reveal: 0, target: null, hitBy: null, hitAt: -99,
		seen: [owner === 0, owner === 1], cargo: 0, repairing: false,
		scrap: 0, // wrecks collected so far
		fuse: null // seconds until it blows itself up
	}
}

const stop = unit => Object.assign(unit, {path: null, goal: null, stuck: 0, near: FAR})

function begin(unit, order) {
	unit.order = order
	stop(unit)
}

// later: after everything it was told before, instead of right away
export function giveOrder(unit, order, later = false) {
	if (!later) {
		unit.queue = []
		begin(unit, order)
	} else if (unit.queue.length < RULES.orderQueue) {
		unit.queue.push(order)
	}
}

// Orders without an end only end when more are waiting: a place is held until it's clear, and bombarded for a few shots
const isDone = (unit, posted, target) => posted && !target || unit.order?.type === 'bombard' && unit.order.fired >= RULES.bombardShots

// Nobody drives past a neutral turret by accident once their side knows about it. Those sent to fight only do so when they can harm it
function dangerZones(state, unit) {
	const fights = ['attack', 'focus', 'bombard', 'defend'].includes(unit.order?.type)
	return state.sites
		.filter(s => s.owner === NEUTRAL && s.memory[unit.owner].owner === NEUTRAL && STRUCTURES[s.kind].weapon && (!fights || isSafe(state, s)))
		.map(s => ({x: s.x, z: s.z, r: STRUCTURES[s.kind].weapon.range + 4}))
}

// Drives towards a point. True once there, or as near as it gets
function drive(state, unit, def, goal, dt) {
	if (gap(unit, goal) < 1) {
		stop(unit)
		return true
	}
	if (!unit.path || gap(unit.goal, goal) > 3) {
		if (searches >= PATHS_PER_STEP) {
			return false
		}
		searches++
		unit.path = findPath(state.terrain, state.blocked, unit.x, unit.z, goal.x, goal.z, dangerZones(state, unit)) ?? []
		unit.goal = {x: goal.x, z: goal.z}
		unit.stuck = 0
		unit.near = FAR
	}
	if (!unit.path.length) {
		stop(unit)
		return true
	}
	const [x, z] = unit.path[0]
	const d = Math.hypot(x - unit.x, z - unit.z)
	if (d < (unit.path.length > 1 ? 1.5 : 0.8)) {
		unit.path.shift()
		unit.near = FAR
		return false
	}
	if (d < unit.near - 0.1) {
		unit.near = d
		unit.stuck = 0
	} else if ((unit.stuck += dt) > 4) {
		// Others hold the spot: settle nearby. Otherwise look for another way
		const settled = gap(unit, goal) < 12
		stop(unit)
		return settled
	}
	const off = angleTo(unit.rot, Math.atan2(x - unit.x, z - unit.z))
	const turn = clamp(off, -def.turn * dt, def.turn * dt)
	unit.rot += turn
	unit.aim += turn
	const pace = def.speed * (TERRAIN_SPEED[state.terrain[cellAt(unit.x, unit.z)]] || 1) * Math.max(0, Math.cos(off))
	shift(state, unit, Math.sin(unit.rot) * Math.min(d, pace * dt), Math.cos(unit.rot) * Math.min(d, pace * dt))
	return false
}

function shift(state, unit, dx, dz) {
	const x = clamp(unit.x + dx, 1 - WIDTH / 2, WIDTH / 2 - 1)
	const z = clamp(unit.z + dz, 1 - DEPTH / 2, DEPTH / 2 - 1)
	const inside = state.blocked[cellAt(unit.x, unit.z)]
	// Slide along the edge of water and buildings
	if (inside || !state.blocked[cellAt(x, z)]) {
		unit.x = x
		unit.z = z
	} else if (!state.blocked[cellAt(x, unit.z)]) {
		unit.x = x
	} else if (!state.blocked[cellAt(unit.x, z)]) {
		unit.z = z
	}
}

// Decides where to go and what to shoot. Every order type is handled here
function plan(state, unit, weapon) {
	const {order} = unit
	const pick = extra => weapon ? pickTarget(state, unit, weapon, extra) : null
	const inRange = target => reach(unit, target) <= weapon.range
	switch (order?.type) {
		case 'move':
			return {goal: order, target: pick()}
		case 'attack': {
			const target = pick(RULES.engageExtra)
			return {goal: !target ? order : inRange(target) ? null : target, target}
		}
		case 'defend': {
			const target = pick(RULES.defendLeash)
			const chase = target && !inRange(target) && gap(target, order) < weapon.range + RULES.defendLeash
			return {goal: target && inRange(target) ? null : chase ? target : order, target}
		}
		case 'focus': {
			const target = findEnemy(state, unit.owner, order.target)
			if (!target || !weapon) {
				unit.order = null
				return {}
			}
			if (!target.seen[unit.owner]) {
				// Go and look where it was last seen
				return {goal: order}
			}
			order.x = target.x
			order.z = target.z
			return {goal: inRange(target) ? null : target, target}
		}
		case 'bombard':
			return {goal: gap(unit, order) <= weapon.range ? null : order, point: order}
		case 'retreat':
			return {goal: order}
		case 'collect': {
			const goal = collect(state, unit)
			return goal ? {goal, target: pick()} : {}
		}
		case 'unload':
			return {goal: unload(state, unit)}
		case 'supply':
			if (!unit.cargo) {
				// Meant for after it became a truck, which didn't happen
				unit.order = null
				return {}
			}
			if (gap(unit, order) <= RULES.deliverRange) {
				deliver(state, unit)
				return {}
			}
			return {goal: order}
		default:
			return {target: pick()}
	}
}

function arrive(unit) {
	const {order} = unit
	if (order?.type === 'collect') {
		// As near as it gets, but not near enough: leave that one out
		order.skip = [...order.skip ?? [], order.wreck]
		order.wreck = null
	} else if (unit.queue.length) {
		unit.order = null
	} else if (order?.type === 'attack') {
		// Hold what was taken
		unit.order = {type: 'defend', x: unit.x, z: unit.z}
	} else if (order && order.type !== 'defend') {
		unit.order = null
	}
}

function act(state, unit, dt) {
	const def = VEHICLES[unit.type]
	const {weapon} = def
	unit.reload = Math.max(0, unit.reload - dt)
	unit.reveal = Math.max(0, unit.reveal - dt)
	if (!unit.order && unit.queue.length) {
		begin(unit, unit.queue.shift())
	}
	const {goal, target, point} = plan(state, unit, weapon)
	unit.target = target?.id ?? null
	const posted = unit.order?.type === 'defend' && goal === unit.order && gap(unit, goal) < 3
	const moving = !!goal && !posted
	if (unit.queue.length && isDone(unit, posted, target)) {
		unit.order = null
		return
	}
	if (!moving) {
		stop(unit)
	} else if (drive(state, unit, def, goal, dt)) {
		// Reaching a spot next to a target is not the end of the order
		if (goal !== target) {
			arrive(unit)
		}
	}
	const ready = weapon && !(weapon.fixed && moving)
	const d = target ? reach(unit, target) : 0
	if (ready && point && gap(unit, point) >= weapon.minRange) {
		engage(state, unit, weapon, point, null, dt)
	} else if (ready && target && d <= weapon.range && d >= (weapon.minRange ?? 0)) {
		engage(state, unit, weapon, target, target, dt)
	} else if (weapon) {
		unit.aim += clamp(angleTo(unit.aim, unit.rot), -weapon.aim * dt, weapon.aim * dt)
	}
	if (weapon?.fixed) {
		unit.aim = unit.rot
	}
}

function separate(state) {
	const {units} = state
	for (let i = 0; i < units.length; i++) {
		for (let j = i + 1; j < units.length; j++) {
			const a = units[i]
			const b = units[j]
			const room = VEHICLES[a.type].radius + VEHICLES[b.type].radius
			let dx = b.x - a.x
			let dz = b.z - a.z
			const d = Math.hypot(dx, dz)
			if (d >= room) {
				continue
			}
			if (d < 0.01) {
				dx = Math.random() - 0.5
				dz = Math.random() - 0.5
			}
			// Pushing slightly sideways lets two vehicles meeting head-on pass each other
			const push = (room - d) * 0.25 / Math.max(d, 0.1)
			const px = (dx - dz * 0.5) * push
			const pz = (dz + dx * 0.5) * push
			shift(state, a, -px, -pz)
			shift(state, b, px, pz)
		}
	}
}

export function stepUnits(state, dt) {
	searches = 0
	// A copy, because units can be destroyed on the way
	for (const unit of [...state.units]) {
		if (unit.hp > 0) {
			act(state, unit, dt)
		}
		if (unit.fuse !== null && unit.hp > 0 && !unit.used && (unit.fuse -= dt) <= 0) {
			unit.hp = 0
			explode(state, unit)
		}
	}
	state.units = state.units.filter(u => !u.used)
	separate(state)
}

// One after another, because a whole army going up at once would be a single bang
export function selfDestruct(units) {
	units.forEach((unit, i) => unit.fuse ??= 0.3 + i * Math.min(0.15, 2 / units.length))
}

// Places for a group around a point, nearest first
export function formation(count) {
	const spots = []
	for (let r = -5; r <= 5; r++) {
		for (let c = -5; c <= 5; c++) {
			spots.push({x: (c + (r % 2 ? 0.5 : 0)) * 4.8, z: r * 4.4})
		}
	}
	return spots.sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, count)
}
