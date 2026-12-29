// What the E key can do right now, depending on where the player stands
import {GATES, COMPUTER, SCANNER_SPOT, SEARCH} from './layout.js'
import {TROLLEY_SIZE, progress} from './sim.js'

export function interactions(state, me, poses, bagPositions) {
	const list = []
	const add = (at, range, label, run, hold = 0) => {
		const d = Math.hypot(me.x - at.x, me.z - at.z)
		if (d < range) {
			list.push({d: d / range, label, run, hold})
		}
	}
	const {truck, trolley} = poses
	const driving = state.truck.driver === me.id
	const towing = state.trolley.driver === me.id
	const held = state.bags.find(b => b.status === 'carried' && b.holder === me.id)
	const stowed = state.bags.filter(b => b.status === 'trolley')

	if (driving) {
		return [{label: 'Leave the fuel truck', run: {type: 'release'}}]
	}

	add(COMPUTER, 3, 'Use operations computer', {ui: 'computer'})
	add(SCANNER_SPOT, 2, 'Operate X-ray scanner', {ui: 'xray'})

	const flagged = state.bags.find(b => b.status === 'flagged')
	if (flagged) {
		add(SEARCH, 3, 'Hold E: search flagged bag', {type: 'search', bag: flagged.id}, 1.5)
	}

	for (const f of state.flights) {
		if (f.status !== 'parked') {
			continue
		}
		const gate = GATES[f.gate]
		const p = progress(state, f)

		if (held?.flight === f.id) {
			add(gate.hold, 3.5, `Load bag onto ${f.code}`, {type: 'loadHeld', flight: f.id})
		}
		const own = stowed.filter(b => b.flight === f.id).length
		if (own && !held && Math.hypot(trolley.x - gate.hold.x, trolley.z - gate.hold.z) < 7) {
			add(gate.hold, 3.5, `Unload ${own} bags into ${f.code}`, {type: 'unload', flight: f.id})
		}
		if (f.fuel === 'needed' && !state.truck.driver && Math.hypot(truck.x - gate.fuel.x, truck.z - gate.fuel.z) < 8) {
			add(gate.fuel, 3, 'Connect fuel hose', {type: 'connect', flight: f.id})
		}
		if (f.fuel === 'connected') {
			add(truck, 4, 'Start refuelling', {type: 'pump', flight: f.id})
		}
		if (f.fuel === 'full') {
			add(gate.fuel, 3, 'Disconnect fuel hose', {type: 'disconnect', flight: f.id})
		}
		if (!f.stairs) {
			add(gate.stairs, 3.5, 'Position boarding stairs', {type: 'stairs', flight: f.id})
		}
		if (f.boardStart === null) {
			const why = !f.stairs ? 'position the stairs first' : f.spawned < f.pax ? 'passengers still checking in' : ''
			add(gate.desk, 2.5, why ? `Boarding ${f.code}: ${why}` : `Start boarding ${f.code}`, why ? null : {type: 'board', flight: f.id})
		} else if (p.loaded < f.bagCount) {
			add(gate.desk, 2.5, `Boarding ${f.code}: ${f.boarded}/${f.pax}`, null)
		}
	}

	if (towing) {
		add(trolley, 8, 'Let go of the trolley', {type: 'release'})
		// Anything at the destination wins over letting go
		list.forEach(i => i.run?.type === 'release' && (i.d += 1))
	} else {
		if (held && stowed.length < TROLLEY_SIZE) {
			add(trolley, 3, `Put bag on trolley (${stowed.length}/${TROLLEY_SIZE})`, {type: 'stow'})
		}
		if (!held && !state.trolley.driver) {
			add(trolley, 2.5, `Tow trolley (${stowed.length}/${TROLLEY_SIZE} bags)`, {type: 'tow'})
		}
		if (!held) {
			for (const bag of state.bags) {
				if (bag.status === 'cleared' && bagPositions.has(bag.id)) {
					add(bagPositions.get(bag.id), 2, 'Pick up bag', {type: 'pickup', bag: bag.id})
				}
			}
			if (!state.truck.driver) {
				add(truck, 3.5, 'Drive the fuel truck', {type: 'drive'})
			}
		}
	}

	return list.sort((a, b) => a.d - b.d)
}
