import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateMap, isPlayable} from './sim/map.js'
import {CELLS, ROAD, cellAt} from './sim/grid.js'
import {HQ_X} from './data.js'
import {search} from './sim/path.js'

test('maps are identical for both sides and never closed off', () => {
	for (let seed = 0; seed < 60; seed++) {
		const map = generateMap(seed * 977)
		assert.ok(isPlayable(map))
		assert.equal(map.sites.length, 13)
		for (let i = 0; i < CELLS; i++) {
			assert.equal(map.terrain[i], map.terrain[CELLS - 1 - i])
			assert.equal(map.blocked[i], map.blocked[CELLS - 1 - i])
		}
	}
})

test('through roads pass positions at a distance, side roads lead to them', () => {
	for (let seed = 0; seed < 40; seed++) {
		const {terrain, sites} = generateMap(seed * 31)
		const road = i => terrain[i] === ROAD ? 1 : Infinity
		const start = cellAt(-HQ_X, 0)
		// With every pad closed, the road network must still join the bases
		const pads = i => sites.some(s => cellAt(s.x, s.z) === i) ? Infinity : road(i)
		assert.ok(search(pads, start, CELLS - 1 - start, 1))
		for (const s of sites) {
			let beside = 0
			for (let a = 0; a < 24; a++) {
				beside += terrain[cellAt(s.x + Math.cos(a * Math.PI / 12) * 7, s.z + Math.sin(a * Math.PI / 12) * 7)] === ROAD ? 1 : 0
			}
			// One narrow way in, not a road running past on both sides
			assert.ok(beside >= 1 && beside <= 8, `seed ${seed}: ${beside}`)
		}
	}
})
