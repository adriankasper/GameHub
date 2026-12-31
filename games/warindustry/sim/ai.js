// The computer opponent for a lone player. It sends the same actions as a person and only uses what its side has seen.
// What makes the difficulties different is in data.js
import {AI, FACTORY, HQ, HQ_X, MACHINES, NEUTRAL, SETTINGS, STRUCTURES, VEHICLES} from '../data.js'
import {cellAt} from './grid.js'
import {knowsLand, knowsSite} from './vision.js'
import {gap} from './combat.js'
import {bomberTime, flightPath} from './flights.js'
import {findWrecks, workshops} from './salvage.js'
import {armyLimit, canRally, capacity, fits, isLimited, price, siteIncome} from './factory.js'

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
// Planes stay this far from turrets. A recon plane still sees them from there
const KEEP_OFF = 38
// From here artillery fires at a building instead of driving up to it
const SHELLING = 100
// So many scouts tear down a construction site before it's finished
const RAIDERS = 4
// Trucks from the start of the match wait this long for the scouts to find a position, before their supplies go back
const PATIENCE = 120

// Where positions can be found, for a base on the left. From near to far
const LOOKOUTS = [
	[-136, -30], [-136, 30], [-136, -89], [-136, 89], [-65, -66], [-65, 66], [0, 0],
	[65, -66], [65, 66], [136, -89], [136, 89], [136, -30], [136, 30]
]

// JSON only, because it is part of the state
export const createAI = level => ({
	level,
	off: false, // switched off in testing mode
	next: 0,
	heavies: 0, // how many were ordered, to go through the list
	spotted: {}, // where visible enemies were at the last look, to see where they are heading
	enemySites: [], // last known, like a person would remember them
	turrets: [], // those of them that shoot planes down
	tries: LOOKOUTS.map(() => 0),
	scouts: [],
	squad: [], // units on the offensive, the others hold the front
	strength: 0, // of the squad when it left
	siege: null, // the neutral building the squad is on its way to
	waves: 0,
	contact: null, // where enemies were last seen, for recon planes
	nextFlight: 0
})

const count = (list, test) => list.filter(test).length
const worth = units => units.reduce((sum, u) => sum + VEHICLES[u.type].cost * u.hp / VEHICLES[u.type].hp, 0)
// Neutral buildings, as far as this player knows. Without testing mode that's only the turret in the centre
const isNeutral = (s, player) => s.memory[player].owner === NEUTRAL
const isGuard = (s, player) => isNeutral(s, player) && !!STRUCTURES[s.memory[player].kind].weapon
const isShielded = (state, s, player) => s.memory?.[player].shield > state.time
const isHeavy = u => VEHICLES[u.type].armored || u.type === 'artillery'
const health = u => u.hp / VEHICLES[u.type].hp
const due = (list, time) => list.filter(([from]) => from <= time).map(([, what]) => what)
const nearest = (list, to) => list.reduce((best, item) => !best || gap(item, to) < gap(best, to) ? item : best, null)
// From a point to a line between two others
function aside(p, a, b) {
	const [dx, dz] = [b.x - a.x, b.z - a.z]
	const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
	return Math.hypot(a.x + dx * t - p.x, a.z + dz * t - p.z)
}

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
function wantedSite(state, player, ai, level, enemies) {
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
	const free = state.sites.filter(s => knowsSite(s, player) && !isNeutral(s, player) && s.owner !== player && !ai.enemySites.includes(s.id) && calm(s))
	// The centre earns more, so it's worth a longer way
	const far = s => gap(s, state.hqs[player]) - (s.centre ? level.centre : 0)
	const site = free.reduce((best, s) => !best || far(s) < far(best) ? s : best, null)
	// With a loaded truck at hand there is nothing to wait for
	const loaded = state.units.some(u => u.owner === player && u.cargo)
	const kind = due(level.sites, loaded ? Infinity : state.time)[mine.length] ?? (site?.centre ? 'turret' : null)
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
	const short = share => me.machines.some(m => m.type === 'heavy' && m.built >= 1) && worth(armed) < guard * share
	const weak = short(1)
	// Motor pools make room for more
	const most = level.army + armyLimit(me) - SETTINGS.army.start
	const crowded = armed.length >= most - 2
	const expand = crowded && count(me.machines, m => m.type === 'pool') < level.pools && !isLimited(me, 'pool') && findSpot(me, 'pool')
	const supply = wantedSite(state, player, ai, level, enemies)
	// Positions pay back sooner than machines and hold the ground, so they need less of an army. The centre is a race
	const exposed = short(level.siteGuard) && !supply?.site.centre
	// Whatever earns its price back first, trucks included, so further extractors wait until the near positions are taken
	const outpost = supply && !exposed && supply.site.status !== 'active' && STRUCTURES[supply.kind].cost * (1 + VEHICLES.truck.cost / VEHICLES.truck.cargo) / siteIncome(supply.site.centre)
	const later = type => type === 'extractor' && outpost && price(me, type) / MACHINES[type].income > outpost
	// Half a building earns nothing, so what was started is finished first
	const started = outpost && supply.site.owner === player
	const machine = danger || weak || started ? null : expand ? 'pool' : wantedMachine(me, due(level.machines, state.time).filter(type => !later(type)))
	if (machine) {
		const cost = price(me, machine)
		if (budget >= cost) {
			act({type: 'build', machine, ...findSpot(me, machine)})
		}
		// Saving up for it
		budget -= cost
	}

	const spare = units.filter(u => u.cargo && !u.order)
	if (spare.length && !danger && (exposed || !supply && state.time > PATIENCE)) {
		act({type: 'order', ids: spare.map(u => u.id), order: 'unload'})
	}
	if (supply && !danger && !exposed) {
		const {site, kind} = supply
		if (site.owner === null) {
			act({type: 'plan', site: site.id, kind})
		}
		const trucks = units.filter(u => u.cargo)
		const going = trucks.filter(u => u.order?.site === site.id)
		// One load repairs any damage
		const missing = site.status === 'active' ? 1 : Math.ceil((STRUCTURES[kind].cost - site.delivered) / VEHICLES.truck.cargo)
		// The others stay for the next position
		const lost = trucks.filter(u => !going.includes(u)).sort((a, b) => gap(a, site) - gap(b, site)).slice(0, Math.max(0, missing - going.length))
		if (lost.length) {
			act({type: 'order', ids: lost.map(u => u.id), order: 'supply', site: site.id})
		}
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
	} else if (ai.siege && !danger && count(me.ready, r => r.type === 'truck') < 2 && idle('light')) {
		// Ready to go the moment the centre is free
		order(idle('light'), 'truck')
	}

	const hangar = idle('aircraft')
	const plane = [['recon', level.recons], ['bomber', level.bombers]].find(([type, wanted]) => count(me.ready, r => r.type === type) < wanted)
	if (hangar && !weak && plane) {
		order(hangar, plane[0])
	}
	// Late in a match jeeps make room for tanks
	const jeeps = units.filter(u => u.type === 'jeep' && u.fuse === null)
	if (level.renews && !expand && armed.length >= most && jeeps.length && budget >= VEHICLES.tank.cost && me.machines.some(m => m.type === 'heavy' && m.built >= 1)) {
		act({type: 'destruct', ids: [jeeps[0].id]})
	}
	if (armed.length < most) {
		for (const heavy of me.machines.filter(m => m.type === 'heavy' && m.built >= 1 && !m.queue.length)) {
			if (order(heavy, level.heavies[ai.heavies % level.heavies.length])) {
				ai.heavies++
			} else {
				// Jeeps have to wait for it
				budget = 0
			}
		}
		const light = idle('light')
		if (light && !light.queue.length && !(level.renews && crowded) && jeeps.length < level.jeeps) {
			order(light, 'jeep')
		}
	}

	// Finished vehicles gather at the front, or at the HQ while that is under attack
	const post = danger ? {x: state.hqs[player].x * 0.85, z: 0} : front(state, player, supply?.site)
	for (const {id, rally} of me.machines.filter(m => canRally(m.type))) {
		if (!rally || gap(rally, post) > SAME_PLACE) {
			act({type: 'rally', id, ...post})
		}
	}
	return supply?.site
}

// Jeeps look for positions. Returns the ones that are busy with it
function scout(state, player, ai, level, act) {
	const side = player ? -1 : 1
	const spots = LOOKOUTS.slice(0, level.lookouts).map(([x, z], i) => ({i, x: x * side, z: z * side}))
	const guards = state.sites.filter(s => isGuard(s, player))
	const open = spots.filter(s => guards.every(g => gap(s, g) >= GUARDED) && !knowsLand(state, player, cellAt(s.x, s.z)))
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
	const busy = ai.scouts.map(s => s.id)
	// Scouts hold their fire, which would give them away in a forest
	for (const silent of [true, false]) {
		const ids = jeeps.filter(u => busy.includes(u.id) === silent && u.silent !== silent).map(u => u.id)
		if (ids.length) {
			act({type: 'mode', ids, silent})
		}
	}
	return busy
}

// Jeeps turn wrecks into supply trucks where no enemy is near. Returns the ones that are busy with it
function salvage(state, player, ai, level, enemies, busy, act) {
	const armed = enemies.filter(e => VEHICLES[e.type].weapon)
	const places = [...state.sites.filter(s => ai.enemySites.includes(s.id) || isGuard(s, player)), state.hqs[1 - player]]
	const calm = w => armed.every(e => gap(e, w) > GUARDED) && places.every(p => gap(p, w) > GUARDED)
	const jeeps = state.units.filter(u => u.owner === player && u.type === 'jeep' && !busy.includes(u.id) && !ai.squad.includes(u.id))
	const working = jeeps.filter(u => u.order?.type === 'collect')
	const fleeing = working.filter(u => !calm(u) || !calm(u.order))
	if (fleeing.length) {
		act({type: 'order', ids: fleeing.map(u => u.id), order: 'stop'})
	}
	const going = working.filter(u => !fleeing.includes(u))
	const wrecks = findWrecks(state, player).filter(w => calm(w) && !going.some(u => u.order.wreck === w.id))
	const missing = u => VEHICLES.jeep.scrap - u.scrap
	const jeep = jeeps.filter(u => !working.includes(u) && wrecks.length >= missing(u)).sort((a, b) => missing(a) - missing(b))[0]
	if (jeep && going.length < level.collectors) {
		act({type: 'order', ids: [jeep.id], order: 'collect', target: nearest(wrecks, jeep).id})
		going.push(jeep)
	}
	return going.map(u => u.id)
}

// Sends a recon plane where it helps most: ahead of an attack, to land the scouts couldn't reach, or to find targets
function survey(state, player, ai, level, enemies, act) {
	const armed = enemies.filter(e => VEHICLES[e.type].weapon)
	const home = state.hqs[player]
	if (armed.length) {
		const {x, z} = nearest(armed, home)
		ai.contact = {x, z}
	}
	const {ready} = state.players[player]
	const plane = ready.find(r => r.type === 'recon')
	if (!plane || state.time < ai.nextFlight) {
		return
	}
	const side = player ? -1 : 1
	const held = state.sites.filter(s => ai.enemySites.includes(s.id))
	// The HQ shoots at planes as well
	const turrets = [...state.sites.filter(s => ai.turrets.includes(s.id) || isGuard(s, player)), state.hqs[1 - player]]
	const squad = state.units.filter(u => ai.squad.includes(u.id))
	const missed = LOOKOUTS.map(([x, z], i) => ({i, x: x * side, z: z * side})).filter(s => ai.tries[s.i] >= TRIES && !knowsLand(state, player, cellAt(s.x, s.z)))
	const goals = [squad.length && nearest([...held, state.hqs[1 - player]], middle(squad)), missed[0], ai.contact, nearest(held, home), state.hqs[1 - player]]
	for (const goal of goals.filter(Boolean)) {
		// As near as it gets without crossing a turret on the way
		for (let back = 0; back <= 60; back += 6) {
			const k = back / gap(goal, home)
			const at = {x: goal.x + (home.x - goal.x) * k, z: goal.z + (home.z - goal.z) * k}
			if (turrets.every(s => aside(s, home, at) > KEEP_OFF)) {
				act({type: 'deploy', id: plane.id, ...at})
				ai.nextFlight = state.time + level.reconPause
				ai.contact = null
				return
			}
		}
	}
}

// Bombs the most valuable group in sight, aiming ahead of it if it moves
function bomb(state, player, ai, level, enemies, act) {
	const plane = state.players[player].ready.find(r => r.type === 'bomber')
	const {radius} = VEHICLES.bomber.flight
	const guns = [
		...state.sites.filter(s => ai.turrets.includes(s.id) || isGuard(s, player)).map(s => ({x: s.x, z: s.z, r: STRUCTURES.turret.weapon.range + 4})),
		{...state.hqs[1 - player], r: HQ.weapon.range + 4}
	]
	const guarded = at => flightPath('bomber', player, state.hqs[player], at, true).some(p => guns.some(g => gap(g, p) < g.r))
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

// Unfinished positions are weak and pay off if nobody stops them, so whoever is near goes there. Returns who does
function raid(state, player, level, enemies, units, act) {
	const works = state.sites.filter(s => s.owner === 1 - player && s.seen[player] && s.status !== 'active' && !isShielded(state, s, player))
	const armed = enemies.filter(e => VEHICLES[e.type].weapon)
	const sent = []
	for (const site of works) {
		const near = units.filter(u => !sent.includes(u) && gap(u, site) < level.raid)
		const scouts = near.filter(u => u.type === 'jeep')
		const group = near.some(u => u.type === 'tank') || scouts.length >= RAIDERS ? near : []
		if (group.length && worth(group) > worth(armed.filter(e => gap(e, site) < GUARDED))) {
			send(group, 'attack', site, act)
			sent.push(...group)
		}
	}
	return sent
}

function command(state, player, ai, level, enemies, supplied, threat, busy, act) {
	const enemyHq = state.hqs[1 - player]
	const open = state.sites.filter(s => isNeutral(s, player) && !isShielded(state, s, player))
	const army = state.units.filter(u => u.owner === player && VEHICLES[u.type].weapon && !busy.includes(u.id))
	let squad = army.filter(u => ai.squad.includes(u.id))
	if (squad.length && worth(squad) < ai.strength * level.giveUp) {
		squad = []
	}
	if (!open.some(s => s.id === ai.siege)) {
		// Those left hold the place together with the reserve, until there is a building
		squad = ai.siege ? [] : squad
		ai.siege = null
	}
	ai.siege = squad.length ? ai.siege : null
	const waiting = army.filter(u => !squad.includes(u))
	const resting = level.repairs && !threat ? waiting.filter(u => health(u) < REST[u.repairing ? 1 : 0]) : []
	for (const unit of resting.filter(u => !u.repairing)) {
		const shop = nearest(workshops(state, player), unit)
		send([unit], 'move', {x: shop.x + (player ? -1 : 1) * (HQ.radius + 5), z: shop.z}, act)
	}
	const fit = waiting.filter(u => !resting.includes(u))
	const raiders = threat ? [] : raid(state, player, level, enemies, fit, act)
	const reserve = fit.filter(u => !raiders.includes(u))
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
		// Whoever has more positions wins in the end, so waiting makes it worse when the enemy has them
		const behind = ai.enemySites.length > count(state.sites, s => s.owner === player)
		const needed = Math.min(level.wave + level.waveGrowth * ai.waves, level.waveLimit) * (behind ? level.behind : 1)
		if (open.length && !squad.length && count(ready, isHeavy) >= level.siege) {
			// Scouts would arrive first and only die
			squad = ready.filter(isHeavy)
			ai.strength = worth(squad)
			ai.siege = nearest(open, middle(squad)).id
		} else if (state.time >= level.firstAttack && worth(ready) >= needed * (squad.length ? 0.6 : 1)) {
			ai.waves += squad.length ? 0 : 1
			squad = [...squad, ...ready]
			ai.strength = worth(squad)
		}
		ai.squad = squad.map(u => u.id)
		send(reserve.filter(u => !squad.includes(u)), 'move', post, act)
	}
	if (squad.length) {
		// Positions on the way first, they would shoot at every reinforcement
		const targets = [enemyHq, ...state.sites.filter(s => ai.enemySites.includes(s.id) && !isShielded(state, s, player))]
		const target = ai.siege ? open.find(s => s.id === ai.siege) : nearest(targets, middle(squad))
		const guns = squad.filter(u => u.type === 'artillery' && gap(u, target) < SHELLING)
		send(squad.filter(u => !guns.includes(u)), 'attack', target, act)
		const idle = guns.filter(u => u.order?.type !== 'bombard' || gap(u.order, target) > 5)
		if (idle.length) {
			act({type: 'order', ids: idle.map(u => u.id), order: 'bombard', x: target.x, z: target.z})
		}
	}
}

export function think(state, player, ai, act) {
	if (ai.off || state.time < ai.next) {
		return
	}
	const level = AI[ai.level]
	ai.next = state.time + level.think
	const enemies = state.units.filter(u => u.owner === 1 - player && u.seen[player])
	for (const site of state.sites.filter(s => s.seen[player])) {
		ai.enemySites = ai.enemySites.filter(id => id !== site.id)
		ai.turrets = ai.turrets.filter(id => id !== site.id)
		if (site.owner === 1 - player) {
			ai.enemySites.push(site.id)
			if (site.kind === 'turret') {
				ai.turrets.push(site.id)
			}
		}
	}
	const home = state.hqs[player]
	const mine = state.sites.filter(s => s.owner === player)
	const intruders = enemies.filter(e => gap(e, home) < HOME || mine.some(s => gap(e, s) < GUARDED))
	const danger = intruders.some(e => gap(e, home) < HOME && VEHICLES[e.type].weapon)
	bomb(state, player, ai, level, enemies, act)
	survey(state, player, ai, level, enemies, act)
	const supplied = manage(state, player, ai, level, enemies, danger, act)
	const scouts = scout(state, player, ai, level, act)
	const busy = [...scouts, ...salvage(state, player, ai, level, enemies, scouts, act)]
	command(state, player, ai, level, enemies, supplied, nearest(intruders, home), busy, act)
}
