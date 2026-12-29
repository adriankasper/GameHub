import {test} from 'node:test'
import assert from 'node:assert/strict'
import {generateMap, isPlayable} from './sim/map.js'
import {CELLS} from './sim/grid.js'

test('maps are identical for both sides and never closed off', () => {
	for (let seed = 0; seed < 150; seed++) {
		const map = generateMap(seed * 977)
		assert.ok(isPlayable(map))
		assert.equal(map.sites.length, 9)
		for (let i = 0; i < CELLS; i++) {
			assert.equal(map.terrain[i], map.terrain[CELLS - 1 - i])
			assert.equal(map.blocked[i], map.blocked[CELLS - 1 - i])
		}
	}
})
