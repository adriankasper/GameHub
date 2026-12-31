// Forward positions: deliveries, construction and turrets
import {CENTRE, HQ, NEUTRAL, RULES, STRUCTURES, UNFINISHED, VEHICLES} from '../data.js'
import {engage, nameOf, pickTarget, reach} from './combat.js'
import {tell} from './events.js'
import {progress} from './factory.js'
import {shootPlanes} from './flights.js'

export function createSite(spot, index) {
	const centre = !spot.x && !spot.z
	const start = centre ? {owner: NEUTRAL, kind: CENTRE.kind, status: 'active', hp: CENTRE.hp, aim: 0, shield: CENTRE.truce} : {owner: null, kind: null, status: 'empty', hp: 0, aim: 0, shield: 0}
	// shield: nothing can damage it before that moment
	return {
		id: `s${index}`, x: spot.x, z: spot.z, centre, ...start, delivered: 0, progress: 0,
		// Everyone knows from the start who holds the middle
		reload: 0, target: null, seen: [false, false], found: [centre, centre], memory: [start, {...start}]
	}
}

// What a player's supplies would be used for, or undefined while that isn't decided
export const plannedKind = (state, player, site) => site.owner === player ? site.kind : state.players[player].plans[site.id]

// Unfinished positions can only be repaired up to what they have so far
export const fullHealth = site => site.status !== 'active' ? UNFINISHED.hp : site.owner === NEUTRAL && site.kind === CENTRE.kind ? CENTRE.hp : STRUCTURES[site.kind].hp

// What is left of a shield, in words
export const isEndless = seconds => seconds > 1e6
export const countdown = seconds => isEndless(seconds) ? '∞' : `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

// Tells everyone concerned when a shield runs out
export function stepShields(state, before) {
	for (const site of state.sites.filter(s => s.shield > before && s.shield <= state.time)) {
		for (const player of [0, 1]) {
			if (site.owner === player) {
				tell(state, player, {type: 'text', tone: 'bad', text: `${nameOf(site)} has lost its shield`, x: site.x, z: site.z})
			} else if (site.owner === NEUTRAL && site.memory[player].owner === NEUTRAL) {
				tell(state, player, {type: 'text', tone: 'good', text: `${nameOf(site)} can now be destroyed`, x: site.x, z: site.z})
			}
		}
	}
}

// A truck reached its position. The first load claims it, later ones finish or repair it
export function deliver(state, truck) {
	const site = state.sites.find(s => s.id === truck.order.site)
	const {owner} = truck
	truck.order = null
	if (site.owner === owner && site.status !== 'delivering' && site.hp < fullHealth(site)) {
		site.hp = fullHealth(site)
		truck.used = true
		tell(state, owner, {type: 'text', tone: 'good', text: `${STRUCTURES[site.kind].name} repaired`, x: site.x, z: site.z})
		return
	}
	if (site.owner === null) {
		const kind = plannedKind(state, owner, site)
		if (!kind) {
			// It was destroyed while the truck was on its way
			tell(state, owner, {type: 'text', tone: 'bad', text: 'Choose what to build there first', x: site.x, z: site.z})
			return
		}
		// The next time something is built here has to be decided again
		delete state.players[owner].plans[site.id]
		Object.assign(site, {owner, kind, status: 'delivering', hp: UNFINISHED.hp, aim: truck.rot})
	} else if (site.owner !== owner || site.status !== 'delivering') {
		const text = site.owner === owner ? 'That position needs no more supplies' : site.owner === NEUTRAL ? 'The neutral building there has to be destroyed first' : 'The enemy holds that position'
		tell(state, owner, {type: 'text', tone: 'bad', text, x: site.x, z: site.z})
		return
	}
	site.delivered += truck.cargo
	truck.used = true
	const {name, cost} = STRUCTURES[site.kind]
	const done = site.delivered >= cost
	if (done) {
		site.status = 'building'
	}
	tell(state, owner, {type: 'text', tone: 'good', text: done ? `${name}: construction started` : `${name}: ${site.delivered}/${cost} delivered`, x: site.x, z: site.z})
}

// Buildings shoot at whatever comes into range
function guard(state, building, weapon, dt) {
	building.reload = Math.max(0, building.reload - dt)
	const target = pickTarget(state, building, weapon)
	building.target = target?.id ?? null
	if (target) {
		engage(state, building, weapon, target, target, dt)
	}
}

export function stepBuildings(state, dt) {
	for (const hq of state.hqs) {
		if (HQ.weapon && !shootPlanes(state, hq, HQ.weapon, dt)) {
			guard(state, hq, HQ.weapon, dt)
		}
	}
	for (const site of state.sites) {
		const def = STRUCTURES[site.kind]
		if (site.status === 'building') {
			site.progress += progress(state.players[site.owner], dt, def.time)
			if (site.progress >= 1) {
				site.status = 'active'
				state.players[site.owner].stats.positions++
				site.hp += def.hp - UNFINISHED.hp
				tell(state, site.owner, {type: 'text', tone: 'good', text: `${def.name} is operational`, x: site.x, z: site.z})
			}
		} else if (site.status === 'active' && def.weapon && !shootPlanes(state, site, def.weapon, dt)) {
			guard(state, site, def.weapon, dt)
		}
	}
}

// Vehicles waiting near the HQ or a depot are repaired
export function stepRepairs(state, dt) {
	const {range, share, delay} = RULES.repair
	const workshops = [...state.hqs, ...state.sites.filter(s => s.kind === 'depot' && s.status === 'active')]
	for (const unit of state.units) {
		const {hp} = VEHICLES[unit.type]
		unit.repairing = unit.hp < hp && state.time - unit.hitAt > delay && workshops.some(w => w.owner === unit.owner && reach(unit, w) <= range)
		if (unit.repairing) {
			unit.hp = Math.min(hp, unit.hp + hp * share * dt)
		}
	}
}
