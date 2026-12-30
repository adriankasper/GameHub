// The computer opponent for a lone player. It sends the same actions as a person and only uses what its side has seen.
// What makes the difficulties different is in data.js
import {AI, FACTORY, HQ, HQ_X, MACHINES, STRUCTURES, VEHICLES} from '../data.js'
import {cellAt} from './grid.js'
import {gap} from './combat.js'
import {bomberTime} from './flights.js'
import {capacity, fits, price} from './factory.js'

// How near an enemy has to come before the army answers
const HOME = 75
const GUARDED = 45
// Orders are only repeated when the goal moved further than a formation is wide
const SAME_PLACE = 30
const GATHERED = 38
// Below this share of its health a position gets a repair truck
const DAMAGED = 0.6
// Vehicles below the first share rest near a workshop until they reach the second
const REST = [0.5, 0.95]
// A place is given up after this many tries, or an ambush could eat scouts forever
const TRIES = 2

// Where positions can be found, for a base on the left. From near to far
const LOOKOUTS = [
	[-136, -30], [-136, 30], [-136, -89], [-136, 89], [-65, -66], [-65, 66], [0, 0],
	[65, -66], [65, 66], [136, -89], [136, 89], [136, -30], [136, 30]
]

// JSON only, because it is part of the state
export const createAI = level => ({
	level,
	next: 0,
	heavies: 0, // how many were ordered, to go through the list
	spotted: {}, // where visible enemies were at the last look, to see where they are heading
	enemySites: [], // last known, like a person would remember them
	tries: LOOKOUTS.map(() => 0),
	scouts: [],
	squad: [], // units on the offensive, the others hold the front
	strength: 0, // of the squad when it left
	waves: 0
})

const count = (list, test) => list.filter(test).length
const worth = units => units.reduce((sum, u) => sum + VEHICLES[u.type].cost * u.hp / VEHICLES[u.type].hp, 0)
const health = u => u.hp / VEHICLES[u.type].hp
const due = (list, time) => list.filter(([from]) => from <= time).map(([, what]) => what)
const nearest = (list, to) => list.reduce((best, item) => !best || gap(item, to) < gap(best, to) ? item : best, null)
const middle = units => ({
	x: units.reduce((sum, u) => sum + u.x, 0) / units.length,
	z: units.reduce((sum, u) => sum + u.z, 0) / units.length
})

function findSpot(me, type) {
	for (let x = 0; x < FACTORY.cols; x++) {
		for (let y = 0; y < FACTORY.rows; y++) {
			for (const turned of [false, true]) {
				if (fits(me.machines, {type, x, y, turned})) {
					return {x, y, turned}
				}
			}
		}
	}
	return null
}

// The machine to buy next, or null
function wantedMachine(me, plan) {
	const needed = {}
	for (const type of plan) {
		needed[type] = (needed[type] ?? 0) + 1
		// The free ones come on top of the plan
		if (count(me.machines, m => m.type === type && m.cost) >= needed[type]) {
			continue
		}
		const power = me.machines.reduce((sum, m) => sum + (MACHINES[m.type].supply ?? 0) - (MACHINES[m.type].power ?? 0), 0)
		const next = power < (MACHINES[type].power ?? 0) ? 'generator' : type
		const affordable = price(me, next) <= capacity(me) ? next : 'storage'
		if (findSpot(me, affordable)) {
			return affordable
		}
	}
	return null
}

// The position to supply next, and what to build there
function wantedSite(state, player, ai, plan, enemies) {
	const mine = state.sites.filter(s => s.owner === player)
	const started = mine.find(s => s.status === 'delivering')
	if (started) {
		return {site: started, kind: started.kind}
	}
	const calm = s => enemies.every(e => gap(e, s) > GUARDED)
	const damaged = mine.find(s => s.status === 'active' && s.hp < STRUCTURES[s.kind].hp * DAMAGED && calm(s))
	if (damaged) {
		return {site: damaged, kind: damaged.kind}
	}
	const kind = plan[mine.length]
	const free = state.sites.filter(s => s.found[player] && s.owner !== player && !ai.enemySites.includes(s.id) && calm(s))
	const site = nearest(free, state.hqs[player])
	return kind && site ? {site, kind} : null
}

// Factory, supplies and production. Returns the position being supplied
function manage(state, player, ai, level, enemies, danger, act) {
	const me = state.players[player]
	for (const machine of [...me.free]) {
		act({type: 'build', machine, ...findSpot(me, machine)})
	}
	const units = state.units.filter(u => u.owner === player)
	const idle = type => me.machines.find(m => m.type === type && m.built >= 1 && !m.queue.length)
	// Vehicles are only ordered when they can start at once, so the money is never promised twice
	let budget = me.materials
	const order = (machine, vehicle) => {
		if (budget < VEHICLES[vehicle].cost) {
			return false
		}
		act({type: 'queue', id: machine.id, vehicle})
		budget -= VEHICLES[vehicle].cost
		return true
	}

	// Expanding without an army only feeds the enemy, so tanks come first while there are too few.
	// After the first attack a limit applies, or a lost army would stop the economy for good
	const armed = units.filter(u => VEHICLES[u.type].weapon)
	const guard = Math.min(level.guard * state.time / 60, ai.waves ? level.guardLimit : Infinity)
	const weak = me.machines.some(m => m.type === 'heavy' && m.built >= 1) && worth(armed) < guard
	const machine = danger || weak ? null : wantedMachine(me, due(level.machines, state.time))
	if (machine) {
		const cost = price(me, machine)
		if (budget >= cost) {
			act({type: 'build', machine, ...findSpot(me, machine)})
		}
		// Saving up for it
		budget -= cost
	}

	const supply = wantedSite(state, player, ai, due(level.sites, state.time), enemies)
	if (supply && !danger && !weak) {
		const {site, kind} = supply
		if (site.owner === null) {
			act({type: 'plan', site: site.id, kind})
		}
		const trucks = units.filter(u => u.cargo)
		const lost = trucks.filter(u => u.order?.site !== site.id)
		if (lost.length) {
			act({type: 'order', ids: lost.map(u => u.id), order: 'supply', site: site.id})
		}
		// One load repairs any damage
		const missing = site.status === 'active' ? 1 : Math.ceil((STRUCTURES[kind].cost - site.delivered) / VEHICLES.truck.cargo)
		let loads = missing - trucks.length
		for (const truck of me.ready.filter(r => r.type === 'truck').slice(0, Math.max(0, loads))) {
			if (budget >= VEHICLES.truck.cargo) {
				act({type: 'deploy', id: truck.id, point: 'base', site: site.id})
			}
			budget -= VEHICLES.truck.cargo
			loads--
		}
		loads -= me.machines.reduce((sum, m) => sum + count(m.queue, q => q.type === 'truck'), 0)
		const light = idle('light')
		if (loads > 0 && light) {
			order(light, 'truck')
		}
	}

	const hangar = idle('aircraft')
	if (hangar && !weak && count(me.ready, r => r.type === 'bomber') < level.bombers) {
		order(hangar, 'bomber')
	}
	if (armed.length < level.army) {
		for (const heavy of me.machines.filter(m => m.type === 'heavy' && m.built >= 1 && !m.queue.length)) {
			if (order(heavy, level.heavies[ai.heavies % level.heavies.length])) {
				ai.heavies++
			} else {
				// Jeeps have to wait for it
				budget = 0
			}
		}
		const light = idle('light')
		if (light && !light.queue.length && count(units, u => u.type === 'jeep') < level.jeeps) {
			order(light, 'jeep')
		}
	}

	const depot = nearest(state.sites.filter(s => s.owner === player && s.kind === 'depot' && s.status === 'active'), state.hqs[1 - player])
	for (const {id} of me.ready.filter(r => VEHICLES[r.type].weapon)) {
		// A depot under fire is no place to arrive one by one
		act({type: 'deploy', id, point: depot && !danger ? depot.id : 'base'})
	}
	return supply?.site
}

// Jeeps look for positions. Returns the ones that are busy with it
function scout(state, player, ai, level, act) {
	const {known} = state.players[player]
	const side = player ? -1 : 1
	const spots = LOOKOUTS.slice(0, level.lookouts).map(([x, z], i) => ({i, x: x * side, z: z * side}))
	const open = spots.filter(s => !known[cellAt(s.x, s.z)])
	const jeeps = state.units.filter(u => u.owner === player && u.type === 'jeep')
	ai.scouts = ai.scouts.filter(s => jeeps.some(u => u.id === s.id && u.order) && open.some(o => o.i === s.spot))
	for (const jeep of jeeps) {
		if (ai.scouts.length >= level.scouts) {
			break
		}
		if (ai.scouts.some(s => s.id === jeep.id) || ai.squad.includes(jeep.id)) {
			continue
		}
		// The nearer half is worth more, so the list is followed in order
		const spot = open.find(o => ai.tries[o.i] < TRIES && !ai.scouts.some(s => s.spot === o.i))
		if (!spot) {
			break
		}
		ai.tries[spot.i]++
		ai.scouts.push({id: jeep.id, spot: spot.i})
		act({type: 'order', ids: [jeep.id], order: 'move', x: spot.x, z: spot.z})
	}
	return ai.scouts.map(s => s.id)
}

// Bombs the most valuable group in sight, aiming ahead of it if it moves
function bomb(state, player, ai, level, enemies, act) {
	const plane = state.players[player].ready.find(r => r.type === 'bomber')
	const {radius} = VEHICLES.bomber.flight
	// Any position the enemy holds may have a turret, and those shoot planes down
	const guarded = at => state.sites.some(s => ai.enemySites.includes(s.id) && gap(s, at) < STRUCTURES.turret.weapon.range + radius)
	const armour = enemies.filter(e => VEHICLES[e.type].armored || e.type === 'artillery')
	let best = null
	for (const e of plane ? armour : []) {
		const group = armour.filter(o => gap(o, e) < radius)
		if (worth(group) >= level.bombWorth && !guarded(middle(group)) && (!best || worth(group) > worth(best))) {
			best = group
		}
	}
	if (best) {
		const at = middle(best)
		const before = best.map(e => ai.spotted[e.id]).filter(Boolean)
		const time = bomberTime(state.hqs[player], at) / level.think
		const old = before.length === best.length ? middle(before) : at
		act({type: 'deploy', id: plane.id, x: at.x + (at.x - old.x) * time, z: at.z + (at.z - old.z) * time})
	}
	ai.spotted = Object.fromEntries(enemies.map(e => [e.id, {x: e.x, z: e.z}]))
}

function send(units, order, {x, z}, act) {
	const late = units.filter(u => !u.order || gap(u.order, {x, z}) > SAME_PLACE)
	if (late.length) {
		act({type: 'order', ids: late.map(u => u.id), order, x, z})
	}
}

// Between the outermost position and the enemy
function front(state, player, supplied) {
	const ahead = player ? -1 : 1
	const held = state.sites.filter(s => s.owner === player || s === supplied)
	const post = nearest(held, state.hqs[1 - player])
	return post ? {x: post.x + ahead * 14, z: post.z} : {x: ahead * (30 - HQ_X), z: 0}
}

function command(state, player, ai, level, supplied, threat, busy, act) {
	const enemyHq = state.hqs[1 - player]
	const army = state.units.filter(u => u.owner === player && VEHICLES[u.type].weapon && !busy.includes(u.id))
	let squad = army.filter(u => ai.squad.includes(u.id))
	if (squad.length && worth(squad) < ai.strength * level.giveUp) {
		squad = []
	}
	const waiting = army.filter(u => !squad.includes(u))
	const workshops = [state.hqs[player], ...state.sites.filter(s => s.owner === player && s.kind === 'depot' && s.status === 'active')]
	const resting = level.repairs && !threat ? waiting.filter(u => health(u) < REST[u.repairing ? 1 : 0]) : []
	for (const unit of resting.filter(u => !u.repairing)) {
		const shop = nearest(workshops, unit)
		send([unit], 'move', {x: shop.x + (player ? -1 : 1) * (HQ.radius + 5), z: shop.z}, act)
	}
	const reserve = waiting.filter(u => !resting.includes(u))
	const post = front(state, player, supplied)

	if (threat) {
		// An attack that has only just left turns around as well
		const near = squad.length && gap(middle(squad), threat) < gap(middle(squad), enemyHq)
		send(near ? army : reserve, 'attack', threat, act)
		ai.squad = near ? [] : squad.map(u => u.id)
		if (near) {
			return
		}
	} else {
		const ready = reserve.filter(u => gap(u, post) < GATHERED)
		const needed = Math.min(level.wave + level.waveGrowth * ai.waves, level.waveLimit)
		if (state.time >= level.firstAttack && worth(ready) >= needed * (squad.length ? 0.6 : 1)) {
			ai.waves += squad.length ? 0 : 1
			squad = [...squad, ...ready]
			ai.strength = worth(squad)
		}
		ai.squad = squad.map(u => u.id)
		send(reserve.filter(u => !squad.includes(u)), 'move', post, act)
	}
	if (squad.length) {
		// Positions on the way first, they would shoot at every reinforcement
		const targets = [enemyHq, ...state.sites.filter(s => ai.enemySites.includes(s.id))]
		send(squad, 'attack', nearest(targets, middle(squad)), act)
	}
}

export function think(state, player, ai, act) {
	if (state.time < ai.next) {
		return
	}
	const level = AI[ai.level]
	ai.next = state.time + level.think
	const enemies = state.units.filter(u => u.owner === 1 - player && u.seen[player])
	for (const site of state.sites.filter(s => s.seen[player])) {
		ai.enemySites = ai.enemySites.filter(id => id !== site.id)
		if (site.owner === 1 - player) {
			ai.enemySites.push(site.id)
		}
	}
	const home = state.hqs[player]
	const mine = state.sites.filter(s => s.owner === player)
	const intruders = enemies.filter(e => gap(e, home) < HOME || mine.some(s => gap(e, s) < GUARDED))
	const danger = intruders.some(e => gap(e, home) < HOME && VEHICLES[e.type].weapon)
	bomb(state, player, ai, level, enemies, act)
	const supplied = manage(state, player, ai, level, enemies, danger, act)
	const busy = scout(state, player, ai, level, act)
	command(state, player, ai, level, supplied, nearest(intruders, home), busy, act)
}
