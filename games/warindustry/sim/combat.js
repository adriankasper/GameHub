// Aiming, firing, shells and damage
import {NEUTRAL, RULES, VEHICLES, HQ, STRUCTURES} from '../data.js'
import {FIELD, FOREST, angleTo, cellAt, clamp, eachCellNear} from './grid.js'
import {remember, seesGround, viewers} from './vision.js'
import {SPECTATORS, tell, warn} from './events.js'
import {leaveWreck} from './salvage.js'

export const count = (tally, key) => tally[key] = (tally[key] ?? 0) + 1
export const makeId = () => Math.random().toString(36).slice(2, 9)
export const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

export function definition(thing) {
	return thing.type ? VEHICLES[thing.type] : thing.kind ? STRUCTURES[thing.kind] : HQ
}

// Everything a side may shoot at, seen or not. The neutral turret is everyone's enemy
export function enemiesOf(state, side) {
	return [...state.units, ...state.sites, ...state.hqs].filter(t => t.owner !== null && t.owner !== side)
}

// Of a building on a forward position, at the start of a sentence
export const nameOf = site => site.owner === NEUTRAL && site.centre ? `The centre ${STRUCTURES[site.kind].name.toLowerCase()}` : `${site.owner === NEUTRAL ? 'A neutral' : 'The'} ${STRUCTURES[site.kind].name.toLowerCase()}`

// Only forward positions have shields
export const isSafe = (state, target) => target.shield > state.time

export const findEnemy = (state, player, id) => enemiesOf(state, player).find(t => t.id === id)

// Distance to the edge, so big buildings can be hit from their outline. Never below 0, or whoever stands on one couldn't hit it
export const reach = (from, target) => Math.max(0, gap(from, target) - definition(target).radius)

export function pickTarget(state, shooter, weapon, extra = 0) {
	let best = null
	let bestScore = Infinity
	for (const enemy of enemiesOf(state, shooter.owner)) {
		if (!enemy.seen[shooter.owner] || isSafe(state, enemy)) {
			continue
		}
		if (shooter.silent && !(shooter.hitBy === enemy.id && state.time - shooter.hitAt < RULES.silentMemory)) {
			continue
		}
		const d = reach(shooter, enemy)
		if (d > weapon.range + extra || d < (weapon.minRange ?? 0)) {
			continue
		}
		// Things that shoot back come first, and switching targets back and forth wastes shots
		const score = d + (definition(enemy).weapon ? 0 : 30) - (shooter.target === enemy.id ? 4 : 0)
		if (score < bestScore) {
			best = enemy
			bestScore = score
		}
	}
	return best
}

function blast(state, target) {
	for (const player of [0, 1, SPECTATORS]) {
		if (player === SPECTATORS || target.seen[player]) {
			tell(state, player, {type: 'boom', x: target.x, z: target.z, size: target.type ? 3 : 7})
		}
	}
}

// Also used by vehicles that blow themselves up. Those leave nothing worth collecting
export function explode(state, unit, byEnemy = false) {
	blast(state, unit)
	count(state.players[unit.owner].stats.lost, unit.type)
	state.units.splice(state.units.indexOf(unit), 1)
	leaveWreck(state, unit, byEnemy)
}

function destroy(state, target, by) {
	const stats = state.players[by]?.stats
	if (target.type) {
		if (stats) {
			stats.destroyed++
		}
		explode(state, target, true)
		tell(state, target.owner, {type: 'text', tone: 'bad', text: `${VEHICLES[target.type].name} lost`, x: target.x, z: target.z})
		return
	}
	blast(state, target)
	if (target.owner === NEUTRAL) {
		// Everyone who knew of it hears about it, so there is a race for the free place
		for (const player of [0, 1].filter(p => p === by || target.memory[p].owner === NEUTRAL)) {
			tell(state, player, {type: 'text', tone: 'good', text: `${nameOf(target)} was destroyed${player === by ? '' : ' by the enemy'}. The position is free`, x: target.x, z: target.z})
		}
		clearSite(target)
	} else if (target.kind) {
		const {name} = STRUCTURES[target.kind]
		if (stats) {
			stats.razed++
		}
		tell(state, target.owner, {type: 'text', tone: 'bad', text: `${name} destroyed`, x: target.x, z: target.z})
		// Artillery firing into the fog learns nothing about what it hit
		if (stats && target.seen[by]) {
			tell(state, by, {type: 'text', tone: 'good', text: `Enemy ${name.toLowerCase()} destroyed`, x: target.x, z: target.z})
		}
		clearSite(target)
	} else {
		state.winner = by
		state.reason = 'hq'
	}
}

export function clearSite(site) {
	const {owner} = site
	Object.assign(site, {owner: null, kind: null, status: 'empty', delivered: 0, progress: 0, hp: 0, shield: 0, reload: 0, target: null})
	// The owner knows about the loss, even with nobody left to see the place
	for (const player of [0, 1]) {
		if (player === owner || owner === NEUTRAL && site.memory[player].owner === NEUTRAL || site.seen[player]) {
			remember(site, player)
		}
	}
}

export function damage(state, target, amount, shooterId, by) {
	if (state.winner !== null || target.hp <= 0 || isSafe(state, target)) {
		return
	}
	const dealt = state.players[target.owner]?.mods.immortal ? 0 : amount
	if (by !== NEUTRAL) {
		state.players[by].stats.damage += Math.min(dealt, target.hp)
	}
	target.hp -= dealt
	target.hitBy = shooterId
	target.hitAt = state.time
	if (target.hp <= 0) {
		destroy(state, target, by)
	} else if (target.owner === NEUTRAL) {
		return
	} else if (!target.type) {
		warn(state, target.owner, target.id, `${definition(target).name} is under attack`, target)
	} else {
		warn(state, target.owner, 'units', 'Units are under attack', target)
	}
}

function fire(state, shooter, weapon, point, target) {
	shooter.reload = weapon.reload
	shooter.reveal = RULES.revealTime
	if (shooter.order?.type === 'bombard') {
		shooter.order.fired = (shooter.order.fired ?? 0) + 1
	}
	if (weapon.shell) {
		const angle = Math.random() * Math.PI * 2
		const miss = Math.sqrt(Math.random()) * weapon.shell.scatter
		const tx = point.x + Math.cos(angle) * miss
		const tz = point.z + Math.sin(angle) * miss
		const time = Math.hypot(tx - shooter.x, tz - shooter.z) / weapon.shell.speed
		state.shells.push({id: makeId(), type: 'artillery', owner: shooter.owner, by: shooter.id, x: shooter.x, z: shooter.z, tx, tz, t: 0, time})
	} else {
		const factor = !target.type ? weapon.vsBuilding : definition(target).armored ? weapon.vsArmor : 1
		damage(state, target, weapon.damage * (factor ?? 1), shooter.id, shooter.owner)
	}
	for (const player of [0, 1, SPECTATORS]) {
		// Someone hit from out of sight sees the impact, but not where it came from
		const sees = thing => player === SPECTATORS || thing.seen[player]
		const from = sees(shooter) ? [shooter.x, shooter.z] : null
		const to = target && !weapon.shell && sees(target) ? [target.x, target.z] : null
		if (from || to) {
			// What fired is only told to those who see it
			const by = from ? shooter.type ?? shooter.kind ?? 'hq' : null
			tell(state, player, {type: 'shot', from, to, by, heavy: weapon.damage > 20})
		}
	}
}

// Turns the gun towards a point and fires once it lines up
export function engage(state, shooter, weapon, point, target, dt) {
	const wanted = Math.atan2(point.x - shooter.x, point.z - shooter.z)
	const part = weapon.fixed ? 'rot' : 'aim'
	const off = angleTo(shooter[part], wanted)
	shooter[part] += clamp(off, -weapon.aim * dt, weapon.aim * dt)
	if (Math.abs(off) < 0.08 && shooter.reload <= 0) {
		fire(state, shooter, weapon, point, target)
	}
}

// Artillery shells and bombs explode the same way
const BLASTS = {
	artillery: {damage: VEHICLES.artillery.weapon.damage, ...VEHICLES.artillery.weapon.shell},
	bomber: VEHICLES.bomber.bomb
}

export function stepShells(state, dt) {
	for (const shell of state.shells) {
		shell.t += dt
		if (shell.t < shell.time) {
			continue
		}
		const {damage: power, splash, clears, vsBuilding = 1} = BLASTS[shell.type]
		const at = {x: shell.tx, z: shell.tz}
		for (const player of [0, 1, SPECTATORS]) {
			const sees = player === SPECTATORS || seesGround(viewers(state, player), at.x, at.z)
			if (sees || player === shell.owner) {
				// The owner always notices, even in the fog. It tells nothing about what was hit
				tell(state, player, {type: 'boom', ...at, size: 5})
			}
		}
		eachCellNear(at.x, at.z, clears, i => {
			if (state.terrain[i] === FOREST) {
				state.terrain[i] = FIELD
			}
		})
		for (const enemy of enemiesOf(state, shell.owner)) {
			const d = Math.max(0, reach(at, enemy))
			if (d < splash) {
				damage(state, enemy, power * (enemy.type ? 1 : vsBuilding) * (1 - 0.7 * d / splash), shell.by, shell.owner)
			}
		}
	}
	state.shells = state.shells.filter(s => s.t < s.time)
}
