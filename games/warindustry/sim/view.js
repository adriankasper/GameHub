// What one person is allowed to know. This is all that ever leaves the host, so nothing hidden may be added to a player's view.
// Spectators see everything
import {NEUTRAL, RULES} from '../data.js'
import {truce} from './combat.js'
import {armyLimit, capacity, income} from './factory.js'
import {height} from './flights.js'
import {chooser} from './index.js'
import {cellAt} from './grid.js'
import {countRows, packRows, pickRoads, pickRows} from './land.js'
import {knowsLand, knowsSite, planeSight, seemsHidden, seesGround, viewers} from './vision.js'

// How many views each person got per match, and how much land they knew in the last one. Not part of the match itself, so it's kept outside the state.
// Counting views instead of using the clock means uneven browser timers can't skip the same rows forever
const sent = new WeakMap()

function viewerOf(state, playerId) {
	if (sent.get(state)?.round !== state.round) {
		sent.set(state, {round: state.round, views: new Map()})
	}
	const {views} = sent.get(state)
	if (!views.has(playerId)) {
		views.set(playerId, {n: 0, counts: null, graphs: false})
	}
	return views.get(playerId)
}

// known: the terrain of each explored cell + 1, or 0
function landView(state, known, person) {
	const counts = countRows(known)
	const terrain = packRows(state.terrain, known, pickRows(counts, person.counts, person.n++))
	person.counts = counts
	return {terrain, roads: pickRoads(state.roads, terrain)}
}

const short = n => Math.round(n * 100) / 100

const orderView = ({type, x, z}) => ({type, x: short(x), z: short(z)})

// foes: what the other side sees with, for those who may know the details
function unitView(state, unit, foes) {
	const {id, type, owner} = unit
	const seen = {id, type, owner, x: short(unit.x), z: short(unit.z), rot: short(unit.rot), aim: short(unit.aim), hp: Math.ceil(unit.hp)}
	return foes ? {...seen, hidden: seemsHidden(state, foes, unit), silent: unit.silent, cargo: unit.cargo, scrap: unit.scrap, repairing: unit.repairing, order: unit.order && orderView(unit.order), queue: unit.queue.map(orderView)} : seen
}

function siteView(state, site, player, reveal) {
	const base = {id: site.id, x: site.x, z: site.z, centre: site.centre, plan: state.players[player]?.plans[site.id] ?? null}
	const seen = reveal || site.seen[player]
	// Out of sight it stays as it was, whatever has happened there since
	const {owner, kind, status, hp, aim} = seen ? site : site.memory[player]
	const side = owner === null ? 'neutral' : owner === NEUTRAL ? 'guard' : owner === player ? 'mine' : 'enemy'
	return {
		...base, seen, side, owner, kind, status, hp: Math.ceil(hp), aim: short(aim),
		// How long the turret in the centre is still safe
		...(side === 'guard' ? {safe: Math.ceil(truce(state))} : {}),
		...(reveal || side === 'mine' ? {delivered: site.delivered, progress: short(site.progress)} : {})
	}
}

// Everyone knows where the HQs are, but not how they are doing or where their gun points
const hqView = ({id, owner, x, z, hp, aim}, seen) =>
	({id, owner, x, z, seen, hp: seen ? Math.max(0, Math.ceil(hp)) : null, aim: seen ? short(aim) : null})

function shellView(shell) {
	const k = shell.t / shell.time
	return {
		id: shell.id,
		x: short(shell.x + (shell.tx - shell.x) * k),
		z: short(shell.z + (shell.tz - shell.z) * k),
		// Bombs fall from the plane, shells fly in an arc
		y: short(shell.type === 'bomber' ? RULES.altitude * (1 - k * k) : 2 + Math.sin(k * Math.PI) * shell.time * 6)
	}
}

function factoryView(state, player) {
	const me = state.players[player]
	return {
		materials: Math.floor(me.materials),
		income: income(state, player),
		mods: me.mods,
		capacity: capacity(me),
		supply: me.supply,
		usage: me.usage,
		free: me.free,
		ready: me.ready,
		machines: me.machines.map(m => ({...m, built: short(m.built), work: short(m.work)})),
		army: state.units.filter(u => u.owner === player).length,
		armyLimit: armyLimit(me)
	}
}

const flightView = (f, full) => ({
	id: f.id, type: f.type, owner: f.owner, x: short(f.x), z: short(f.z), y: short(height(f)), rot: short(f.rot), falling: f.fall !== null,
	...(full ? {tx: f.tx, tz: f.tz, sight: planeSight(f)} : {})
})
// full: for those who may know what can still be collected, and how long
const wreckView = ({id, type, owner, x, z, rot, loot, left}, full) =>
	({id, type, owner, x: short(x), z: short(z), rot: short(rot), ...(full && loot ? {left: short(left / RULES.wreckTime)} : {})})

// Both sides at once: both armies and factories, and all land that either player has seen.
// Sites are described from the first player's side, so mine and enemy tell the two apart
function spectatorView(state, shared, person) {
	const eyes = [viewers(state, 0), viewers(state, 1)]
	const known = state.terrain.map((type, i) => state.winner !== null || knowsLand(state, 0, i) || knowsLand(state, 1, i) ? type + 1 : 0)
	return {
		...shared,
		hqs: state.hqs.map(h => hqView(h, true)),
		units: state.units.map(u => unitView(state, u, eyes[1 - u.owner])),
		sites: state.sites.filter(s => knowsSite(s, 0) || knowsSite(s, 1)).map(s => siteView(state, s, 0, true)),
		shells: state.shells.map(s => ({...shellView(s), mine: s.owner === 0})),
		flights: state.flights.map(f => flightView(f, true)),
		wrecks: state.wrecks.map(w => wreckView(w, true)),
		...landView(state, known, person),
		events: state.audience.events,
		factories: [factoryView(state, 0), factoryView(state, 1)]
	}
}

export function view(state, playerId) {
	const player = state.ids.indexOf(playerId)
	const person = viewerOf(state, playerId)
	const over = state.winner !== null
	const shared = {
		side: player, ids: state.ids, round: state.round, time: short(state.time), winner: state.winner, reason: state.reason, votes: state.votes,
		// Who sets up the match, as long as it waits for that
		choosing: state.choosing, chooser: chooser(state), settings: state.settings, ai: state.ai?.level ?? null,
		// The menu of the testing mode shows and changes both sides
		testing: state.settings?.testing ? {pace: state.pace, computer: !!state.ai && !state.ai.off, players: state.players.map(({mods, income, speed, known}) => ({mods, income, speed, explored: known.every(Boolean)}))} : null,
		// Once it's over there is nothing left to hide
		stats: over ? state.players.map(p => p.stats) : null,
		// It no longer changes and is big, so not in every view
		history: over && (!person.graphs || person.n % 20 === 0) ? state.history.rows : null
	}
	person.graphs = over
	if (player < 0) {
		return spectatorView(state, shared, person)
	}
	const eyes = viewers(state, player)
	const foes = viewers(state, 1 - player)
	const visible = (x, z) => over || seesGround(eyes, x, z)
	return {
		...shared,
		hqs: state.hqs.map(h => hqView(h, over || h.seen[player])),
		units: state.units.filter(u => over || u.seen[player]).map(u => unitView(state, u, u.owner === player ? foes : over ? eyes : null)),
		sites: state.sites.filter(s => over || knowsSite(s, player)).map(s => siteView(state, s, player, over)),
		shells: state.shells.map(s => ({...shellView(s), mine: s.owner === player})).filter(s => s.mine || visible(s.x, s.z)),
		flights: state.flights.filter(f => f.owner === player || visible(f.x, f.z)).map(f => flightView(f, f.owner === player)),
		// Known wherever the land is explored, even with nobody there to look
		wrecks: state.wrecks.filter(w => over || knowsLand(state, player, cellAt(w.x, w.z))).map(w => wreckView(w, over || w.owner === player)),
		...landView(state, over || state.players[player].mods.sight ? state.terrain.map(type => type + 1) : state.players[player].known, person),
		events: state.players[player].events,
		me: factoryView(state, player),
		...(over ? {factories: [factoryView(state, 0), factoryView(state, 1)]} : {})
	}
}
