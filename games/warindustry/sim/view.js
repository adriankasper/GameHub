// What one player is allowed to know. This is all that ever leaves the host, so nothing hidden may be added here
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

export function view(state, playerId) {
	const player = state.ids.indexOf(playerId)
	const over = state.winner !== null
	const shared = {
		side: player, ids: state.ids, round: state.round, time: short(state.time), winner: state.winner, reason: state.reason, votes: state.votes,
		practice: !state.ids[1]
	}
	if (player < 0) {
		// Spectators could tell a player what they see, so they only get the score
		return {...shared, hqs: state.hqs.map(h => ({owner: h.owner, hp: Math.ceil(h.hp)}))}
	}
	const me = state.players[player]
	const eyes = viewers(state, player)
	const visible = (x, z) => over || seesGround(eyes, x, z)
	return {
		...shared,
		hqs: state.hqs.map(h => ({id: h.id, owner: h.owner, x: h.x, z: h.z, seen: over || h.seen[player], hp: over || h.seen[player] ? Math.max(0, Math.ceil(h.hp)) : null})),
		units: state.units.filter(u => over || u.seen[player]).map(u => unitView(u, u.owner === player)),
		sites: state.sites.filter(s => over || s.found[player]).map(s => siteView(state, s, player, over)),
		shells: state.shells.map(s => ({...shellView(s), mine: s.owner === player})).filter(s => s.mine || visible(s.x, s.z)),
		flights: state.flights.filter(f => f.owner === player || visible(f.x, f.z)).map(f => ({
			id: f.id, owner: f.owner, x: short(f.x), z: short(f.z), rot: short(f.rot),
			...(f.owner === player ? {tx: f.tx, tz: f.tz, over: f.phase === 'over'} : {})
		})),
		wrecks: state.wrecks.filter(w => visible(w.x, w.z)).map(({id, type, x, z, rot}) => ({id, type, x: short(x), z: short(z), rot: short(rot)})),
		terrain: terrainRows(state, me.known),
		events: me.events,
		me: {
			materials: Math.floor(me.materials),
			capacity: capacity(me),
			supply: me.supply,
			usage: me.usage,
			ready: me.ready,
			machines: me.machines.map(m => ({...m, built: short(m.built), work: short(m.work)})),
			army: state.units.filter(u => u.owner === player).length
		}
	}
}
