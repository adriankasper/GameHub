// What one person is allowed to know. This is all that ever leaves the host, so nothing hidden may be added to a player's view.
// Spectators see everything
import {MAP} from '../data.js'
import {capacity} from './factory.js'
import {seesGround, viewers} from './vision.js'

// Explored terrain is sent a few rows at a time. 11 doesn't divide the 10 updates a second, so every row gets its turn
const PARTS = 11
const short = n => Math.round(n * 100) / 100

function unitView(unit, mine) {
	const {id, type, owner} = unit
	const seen = {id, type, owner, x: short(unit.x), z: short(unit.z), rot: short(unit.rot), aim: short(unit.aim), hp: Math.ceil(unit.hp)}
	return mine ? {...seen, silent: unit.silent, cargo: unit.cargo, order: unit.order && {type: unit.order.type, x: short(unit.order.x), z: short(unit.order.z)}} : seen
}

function siteView(state, site, player, reveal) {
	const base = {id: site.id, x: site.x, z: site.z, plan: state.players[player]?.plans[site.id] ?? 'turret'}
	if (!reveal && !site.seen[player]) {
		// It may have changed hands since it was last seen
		return {...base, side: 'unknown'}
	}
	const side = site.owner === null ? 'neutral' : site.owner === player ? 'mine' : 'enemy'
	return {
		...base, side, owner: site.owner, kind: site.kind, status: site.status, hp: Math.ceil(site.hp), aim: short(site.aim),
		...(side === 'mine' ? {delivered: site.delivered, progress: short(site.progress)} : {})
	}
}

function shellView(shell) {
	const k = shell.t / shell.time
	return {
		id: shell.id,
		x: short(shell.x + (shell.tx - shell.x) * k),
		z: short(shell.z + (shell.tz - shell.z) * k),
		y: short(2 + Math.sin(k * Math.PI) * shell.time * 6)
	}
}

function terrainRows(state, known) {
	const rows = {}
	for (let r = 0; r < MAP.rows; r++) {
		// Everything at once in the first seconds, so the match doesn't open on a half drawn map
		if (state.time < 1 || r % PARTS === state.step % PARTS) {
			rows[r] = known.slice(r * MAP.cols, (r + 1) * MAP.cols).join('')
		}
	}
	return rows
}

function factoryView(state, player) {
	const me = state.players[player]
	return {
		materials: Math.floor(me.materials),
		capacity: capacity(me),
		supply: me.supply,
		usage: me.usage,
		free: me.free,
		ready: me.ready,
		machines: me.machines.map(m => ({...m, built: short(m.built), work: short(m.work)})),
		army: state.units.filter(u => u.owner === player).length
	}
}

const flightView = (f, full) => ({
	id: f.id, owner: f.owner, x: short(f.x), z: short(f.z), rot: short(f.rot),
	...(full ? {tx: f.tx, tz: f.tz, over: f.phase === 'over'} : {})
})
const wreckView = ({id, type, x, z, rot}) => ({id, type, x: short(x), z: short(z), rot: short(rot)})

// Both sides at once: both armies and factories, and all land that either player has seen.
// Sites are described from the first player's side, so mine and enemy tell the two apart
function spectatorView(state, shared) {
	const [a, b] = state.players
	const known = state.terrain.map((type, i) => a.known[i] || b.known[i] ? type + 1 : 0)
	return {
		...shared,
		hqs: state.hqs.map(h => ({id: h.id, owner: h.owner, x: h.x, z: h.z, seen: true, hp: Math.max(0, Math.ceil(h.hp))})),
		units: state.units.map(u => unitView(u, true)),
		sites: state.sites.filter(s => s.found[0] || s.found[1]).map(s => ({...siteView(state, s, 0, true), delivered: s.delivered, progress: short(s.progress)})),
		shells: state.shells.map(s => ({...shellView(s), mine: s.owner === 0})),
		flights: state.flights.map(f => flightView(f, true)),
		wrecks: state.wrecks.map(wreckView),
		terrain: terrainRows(state, known),
		events: state.audience.events,
		factories: [factoryView(state, 0), factoryView(state, 1)]
	}
}

export function view(state, playerId) {
	const player = state.ids.indexOf(playerId)
	const over = state.winner !== null
	const shared = {
		side: player, ids: state.ids, round: state.round, time: short(state.time), winner: state.winner, reason: state.reason, votes: state.votes,
		practice: !state.ids[1]
	}
	if (player < 0) {
		return spectatorView(state, shared)
	}
	const eyes = viewers(state, player)
	const visible = (x, z) => over || seesGround(eyes, x, z)
	return {
		...shared,
		hqs: state.hqs.map(h => ({id: h.id, owner: h.owner, x: h.x, z: h.z, seen: over || h.seen[player], hp: over || h.seen[player] ? Math.max(0, Math.ceil(h.hp)) : null})),
		units: state.units.filter(u => over || u.seen[player]).map(u => unitView(u, u.owner === player)),
		sites: state.sites.filter(s => over || s.found[player]).map(s => siteView(state, s, player, over)),
		shells: state.shells.map(s => ({...shellView(s), mine: s.owner === player})).filter(s => s.mine || visible(s.x, s.z)),
		flights: state.flights.filter(f => f.owner === player || visible(f.x, f.z)).map(f => flightView(f, f.owner === player)),
		wrecks: state.wrecks.filter(w => visible(w.x, w.z)).map(wreckView),
		terrain: terrainRows(state, state.players[player].known),
		events: state.players[player].events,
		me: factoryView(state, player)
	}
}
