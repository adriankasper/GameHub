// Getting something back: jeeps collect the wrecks of their own side, and trucks bring supplies back to the base
import {RULES, VEHICLES} from '../data.js'
import {cellAt} from './grid.js'
import {knowsLand} from './vision.js'
import {gap, makeId, reach} from './combat.js'
import {tell} from './events.js'

const nearest = (list, to) => list.reduce((best, item) => !best || gap(item, to) < gap(best, to) ? item : best, null)

// useful: destroyed by the enemy, so its owner can collect it. Everything else is only there to look at
export function leaveWreck(state, {type, owner, x, z, rot}, useful) {
	// Planes also crash where no jeep can go
	const loot = useful && !state.blocked[cellAt(x, z)]
	state.wrecks.push({id: makeId(), type, owner, x, z, rot, loot, left: loot ? RULES.wreckTime : RULES.scrapTime})
}

export function stepWrecks(state, dt) {
	state.wrecks.forEach(w => w.left -= dt)
	state.wrecks = state.wrecks.filter(w => w.left > 0)
}

// What a player can collect. Nobody knows about wrecks on land they never saw
export const findWrecks = (state, player) =>
	state.wrecks.filter(w => w.loot && w.owner === player && knowsLand(state, player, cellAt(w.x, w.z)))

// Wrecks other jeeps are already driving to
const taken = (state, except) => state.units.filter(u => !except.includes(u) && u.order?.type === 'collect').map(u => u.order.wreck)

// Which jeeps go to which wreck. Only as many as can become trucks, or each would end up with half of what it needs
export function assignWrecks(state, player, units, target) {
	const jeeps = units.filter(u => VEHICLES[u.type].scrap)
	const all = findWrecks(state, player)
	const claimed = taken(state, jeeps)
	const chosen = all.find(w => w.id === target)
	let free = all.filter(w => w === chosen || !claimed.includes(w.id))
	let enough = free.length
	const missing = u => VEHICLES[u.type].scrap - u.scrap
	jeeps.sort((a, b) => missing(a) - missing(b) || (chosen ? gap(a, chosen) - gap(b, chosen) : 0))
	const jobs = []
	for (const unit of jeeps) {
		const wreck = !jobs.length && chosen || nearest(free, unit)
		if (!wreck || jobs.length && enough < missing(unit)) {
			break
		}
		enough -= missing(unit)
		free = free.filter(w => w !== wreck)
		jobs.push({unit, order: {type: 'collect', wreck: wreck.id, x: wreck.x, z: wreck.z}})
	}
	return jobs
}

function becomeTruck(state, unit) {
	const share = unit.hp / VEHICLES[unit.type].hp
	const {hp, cargo} = VEHICLES.truck
	// The same vehicle, so it stays selected and follows the orders it still has
	Object.assign(unit, {type: 'truck', hp: hp * share, cargo, scrap: 0, silent: false, target: null, aim: unit.rot, order: null})
	tell(state, unit.owner, {type: 'text', tone: 'good', text: 'A scout became a supply truck', x: unit.x, z: unit.z})
}

// Returns where to drive, or null
export function collect(state, unit) {
	const {order, owner} = unit
	const all = findWrecks(state, owner)
	let wreck = all.find(w => w.id === order.wreck)
	if (!wreck) {
		// Collected, or gone before anyone got there. On to the next
		const others = [...taken(state, [unit]), ...order.skip ?? []]
		wreck = nearest(all.filter(w => !others.includes(w.id)), unit)
		if (!wreck) {
			unit.order = null
			tell(state, owner, {type: 'text', tone: 'bad', text: 'No more wrecks to collect', x: unit.x, z: unit.z})
			return null
		}
		Object.assign(order, {wreck: wreck.id, x: wreck.x, z: wreck.z})
	}
	if (gap(unit, wreck) > RULES.collectRange) {
		return order
	}
	state.wrecks = state.wrecks.filter(w => w !== wreck)
	unit.scrap++
	order.wreck = null
	if (unit.scrap >= VEHICLES[unit.type].scrap) {
		becomeTruck(state, unit)
	}
	return null
}

// Where vehicles are repaired, and where supplies can be brought back to
export const workshops = (state, player) =>
	[state.hqs[player], ...state.sites.filter(s => s.owner === player && s.kind === 'depot' && s.status === 'active')]

export function unloadOrder(state, unit, target) {
	const places = workshops(state, unit.owner)
	const chosen = places.find(p => p.id === target)
	const {x, z} = chosen ?? nearest(places, unit)
	return {type: 'unload', place: chosen?.id ?? null, x, z}
}

// Returns where to drive, or null
export function unload(state, unit) {
	const {order, owner} = unit
	const places = workshops(state, owner)
	let place = unit.cargo ? places.find(p => p.id === order.place) : null
	if (unit.cargo && !place) {
		place = nearest(places, unit)
		Object.assign(order, {place: place.id, x: place.x, z: place.z})
	}
	if (!place) {
		unit.order = null
		return null
	}
	if (reach(unit, place) > RULES.unloadRange) {
		return order
	}
	// On purpose more than the storage holds
	state.players[owner].materials += unit.cargo
	unit.used = true
	unit.order = null
	tell(state, owner, {type: 'text', tone: 'good', text: `${unit.cargo} materials returned`, x: unit.x, z: unit.z})
	return null
}
